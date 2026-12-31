import { checkTutorials, legacy, editions } from './tutorial-assets.mjs'
// Independently inspect the public core updater NSIS and embedded application.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

checkTutorials()
const require = createRequire(import.meta.url)
const asar = require('@electron/asar')
const { getCurrentFuseWire } = require('@electron/fuses')
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const artifact = `Kaleb3DWork-Update-${pkg.version}-x64.exe`
const setup = path.resolve('release/core', artifact)
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-core-check-'))
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
const fileHash = (file) => {
  const fd = fs.openSync(file, 'r')
  const hash = createHash('sha256')
  const block = Buffer.allocUnsafe(4 * 1024 * 1024)
  try {
    let bytes = 0
    while ((bytes = fs.readSync(fd, block)) > 0) hash.update(block.subarray(0, bytes))
    return hash.digest('hex')
  } finally {
    fs.closeSync(fd)
  }
}

function walkFiles(folder, prefix = '') {
  const found = []
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name)
    const absolute = path.join(folder, entry.name)
    if (entry.isDirectory()) found.push(...walkFiles(absolute, relative))
    else if (entry.isFile()) found.push(relative)
  }
  return found
}

function windowsSevenZip() {
  if (process.env.SEVENZIP) return process.env.SEVENZIP
  const cache = path.join(os.homedir(), 'Library/Caches/electron-builder')
  if (fs.existsSync(cache)) {
    const matches = fs
      .readdirSync(cache, { recursive: true })
      .filter((file) => String(file).endsWith('/bin/7zz'))
    if (matches.length) return path.join(cache, matches[0])
  }
  return '7z'
}

try {
  assert(fs.statSync(setup).size <= 256 * 1024 * 1024, 'Updater exceeds client limit')
  assert(fs.existsSync(setup), `Core updater is missing: ${setup}`)
  assert(
    !fs.existsSync(path.resolve('release/core/builder-debug.yml')),
    'Local builder diagnostics should not remain in the public core output folder',
  )
  const sourceFiles = walkFiles('dist')
  const expected = sourceFiles
    .map((file) => `dist/${file}`)
    .filter((file) => !legacy.includes(file))
    .concat('package.json')
    .sort()
  const seven = windowsSevenZip()
  const run = (...args) => execFileSync(seven, args, { cwd: temp, encoding: 'utf8', timeout: 360_000 })
  const nsisListing = run('l', setup)
  assert(nsisListing.includes('Type = Nsis'), 'Artifact is not an NSIS installer')
  assert(nsisListing.includes('Uninstall Kaleb3DWork.exe'), 'Standard Kaleb3DWork uninstaller is missing')
  run('e', setup, '$PLUGINSDIR/app-64.7z', '-y')
  run('t', 'app-64.7z')
  const payloadListing = run('l', 'app-64.7z')
  assert(payloadListing.includes('resources/app.asar'), 'NSIS payload lacks app.asar')
  assert(payloadListing.includes('resources/THIRD-PARTY-NOTICES.txt'), 'Third-party notices are missing')
  assert(
    !/picture-engine|\.webm/i.test(payloadListing),
    'Core payload includes picture-engine files or tutorial videos',
  )
  const detailedListing = run('l', '-slt', 'app-64.7z')
  const resourcePaths = [...detailedListing.matchAll(/^Path = (.+)$/gm)]
    .map((match) => match[1].replaceAll('\\', '/'))
    .filter((entry) => entry.startsWith('resources/'))
    .sort()
  // These two helper resources come from the pinned Electron Windows ZIP and NSIS toolchain.
  const toolchain = {
    'resources/default_app.asar': 'eac55d6cfcf4eab7e31a45356567f549ef7eb669e3699226b48a8492ad34f510',
    'resources/elevate.exe': '9b1fbf0c11c520ae714af8aa9af12cfd48503eedecd7398d8992ee94d1b4dc37',
  }
  assert.deepEqual(resourcePaths, [
    'resources/THIRD-PARTY-NOTICES.txt',
    'resources/app.asar',
    ...Object.keys(toolchain),
  ])
  run('x', 'app-64.7z', ...Object.keys(toolchain), '-y')
  for (const [entry, sha] of Object.entries(toolchain))
    assert.equal(fileHash(path.join(temp, entry)), sha, entry)
  run('x', 'app-64.7z', 'resources/app.asar', 'Kaleb3DWork.exe', 'resources/THIRD-PARTY-NOTICES.txt', '-y')

  const appPath = path.join(temp, 'resources/app.asar')
  const exePath = path.join(temp, 'Kaleb3DWork.exe')
  const noticesPath = path.join(temp, 'resources/THIRD-PARTY-NOTICES.txt')
  const entries = asar.listPackage(appPath).map((file) => file.replaceAll('\\', '/').replace(/^\//, ''))
  const appFiles = entries
    .filter((file) => {
      const absolute = path.join(process.cwd(), file)
      return !fs.existsSync(absolute) || !fs.statSync(absolute).isDirectory()
    })
    .sort()
  assert.deepEqual(appFiles, expected, 'ASAR file set differs from dist allowlist')
  assert(!entries.some((file) => file.toLowerCase().includes('picture-engine')))
  assert.deepEqual(entries.filter((f) => f.endsWith('.webm')).sort(), [...editions].sort())

  const contentHashes = {}
  for (const file of appFiles) {
    assert(/^dist\//.test(file) || file === 'package.json', `Unexpected ASAR file ${file}`)
    const actualHash = sha256(asar.extractFile(appPath, file))
    if (file !== 'package.json')
      assert.equal(actualHash, fileHash(file), `ASAR content differs from current dist: ${file}`)
    contentHashes[file] = actualHash
    assert(!/\.env|[.]local|secret|[.]map$/i.test(file), `Unexpected private/build file ${file}`)
  }

  const packaged = JSON.parse(asar.extractFile(appPath, 'package.json'))
  assert.equal(packaged.version, pkg.version)
  assert.equal(packaged.main, pkg.main)
  assert.equal(packaged.productName, pkg.productName)
  assert(!('build' in packaged), 'Builder configuration must not be embedded in the app package')
  const executable = fs.readFileSync(exePath)
  const peOffset = executable.readUInt32LE(60)
  assert.equal(executable.readUInt16LE(peOffset + 4), 0x8664, 'Installer executable is not Windows x64')
  assert(
    executable.includes(Buffer.from(pkg.productName, 'utf16le')),
    'Windows executable branding is missing',
  )
  const fuses = await getCurrentFuseWire(exePath)
  for (const id of [0, 2, 3, 7]) assert.equal(fuses[id], 48, `Expected fuse ${id} off`)
  for (const id of [4, 5]) assert.equal(fuses[id], 49, `Expected fuse ${id} on`)
  assert.equal(fileHash(noticesPath), fileHash('build/THIRD-PARTY-NOTICES.txt'))

  const expectedOptional = process.env.FULL_ASAR || process.argv.slice(2).find((arg) => arg.endsWith('.asar'))
  let fullComparison = 'not supplied'
  if (expectedOptional) {
    const fullPath = path.resolve(expectedOptional)
    assert(fs.existsSync(fullPath), `Optional full ASAR not found: ${fullPath}`)
    const fullEntries = asar
      .listPackage(fullPath)
      .map((file) => file.replaceAll('\\', '/').replace(/^\//, ''))
    const fullFiles = fullEntries
      .filter((file) => {
        const source = path.resolve(file)
        return !fs.existsSync(source) || !fs.statSync(source).isDirectory()
      })
      .filter((file) => !legacy.includes(file))
      .sort()
    assert.deepEqual(appFiles, fullFiles, 'Core ASAR differs from full ASAR beyond removed webm videos')
    for (const file of appFiles) {
      if (file !== 'package.json')
        assert.equal(sha256(asar.extractFile(appPath, file)), sha256(asar.extractFile(fullPath, file)), file)
    }
    const fullPackage = JSON.parse(asar.extractFile(fullPath, 'package.json'))
    assert.equal(fullPackage.version, packaged.version)
    assert.equal(fullPackage.main, packaged.main)
    fullComparison = fullPath
  }

  const result = {
    timestamp: new Date().toISOString(),
    artifact,
    version: pkg.version,
    sha256: fileHash(setup),
    bytes: fs.statSync(setup).size,
    appSha256: fileHash(appPath),
    executableSha256: fileHash(exePath),
    appId: pkg.build.appId,
    architecture: 'Windows x64',
    fuses,
    asarFiles: contentHashes,
    nsisIncludes: {
      core: fileHash('build/core.nsh'),
      shared: fileHash('build/shared.nsh'),
    },
    omitted: {
      videos: legacy,
      pictureEngine: true,
    },
    fullAsarComparison: fullComparison,
    installer:
      'NSIS x64 upgrade package; core.nsh handles existing-install checks for current-user and all-user updates.',
    tested:
      'NSIS archive and inner 7z; exact dist allowlist/content hashes, eight music editions, no retained originals or picture engine, x64 PE, app metadata, third-party notices, Electron fuses. Windows execution pending.',
  }
  fs.mkdirSync('output/verification', { recursive: true })
  fs.writeFileSync('output/verification/core.json', JSON.stringify(result, null, 2))
  console.log(`Core updater verified: ${result.sha256} (${result.bytes} bytes)`)
} catch (error) {
  fs.mkdirSync('output/verification', { recursive: true })
  fs.writeFileSync(
    'output/verification/core.json',
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        artifact,
        version: pkg.version,
        status: 'failed',
        failure: String(error),
      },
      null,
      2,
    ),
  )
  throw error
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}

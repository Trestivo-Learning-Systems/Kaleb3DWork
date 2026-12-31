import { checkTutorials, legacy, editions } from './tutorial-assets.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
checkTutorials()
const req = createRequire(import.meta.url)
const asar = req('@electron/asar')
const { getCurrentFuseWire } = req('@electron/fuses')
const cfg = req('../package.json')
const artifact = 'Kaleb3DWork-Setup-' + cfg.version + '-x64.exe'
const setup = path.resolve('release', artifact)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const digest = (file) => {
  const fd = fs.openSync(file, 'r')
  const h = createHash('sha256'),
    chunk = Buffer.allocUnsafe(4 * 1024 * 1024)
  try {
    let n = 0
    while ((n = fs.readSync(fd, chunk)) > 0) h.update(chunk.subarray(0, n))
    return h.digest('hex')
  } finally {
    fs.closeSync(fd)
  }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-verify-'))
try {
  const cache = path.join(os.homedir(), 'Library/Caches/electron-builder')
  const tools = fs.existsSync(cache)
    ? fs.readdirSync(cache, { recursive: true }).filter((f) => f.endsWith('/bin/7zz'))
    : []
  const seven = process.env.SEVENZIP || (tools.length ? path.join(cache, tools[0]) : '7z')
  const run = (...args) => execFileSync(seven, args, { cwd: temp, encoding: 'utf8', timeout: 360000 })
  const list = run('l', setup)
  assert(list.includes('Type = Nsis') && list.includes('Uninstall Kaleb3DWork.exe'))
  run('e', setup, '$PLUGINSDIR/app-64.7z', '-y')
  run('t', 'app-64.7z')
  run(
    'x',
    'app-64.7z',
    'resources/app.asar',
    'Kaleb3DWork.exe',
    'resources/THIRD-PARTY-NOTICES.txt',
    'resources/picture-engine/*',
    '-y',
  )
  const app = path.join(temp, 'resources/app.asar'),
    exe = path.join(temp, 'Kaleb3DWork.exe')
  for (const file of [app, exe])
    assert.equal(digest(file), digest(path.join('release/win-unpacked', path.relative(temp, file))))
  const binary = fs.readFileSync(exe)
  assert.equal(binary.readUInt16LE(binary.readUInt32LE(60) + 4), 0x8664)
  assert(binary.includes(Buffer.from(cfg.productName, 'utf16le')), 'Windows executable branding is missing')
  const packaged = JSON.parse(asar.extractFile(app, 'package.json'))
  assert.equal(packaged.version, cfg.version)
  assert.equal(packaged.main, cfg.main)
  assert.equal(packaged.productName, cfg.productName)
  const files = asar.listPackage(app).map((p) => p.replaceAll('\\', '/').slice(1))
  const manifest = {}
  for (const file of files) {
    assert(/^dist(\/|$)/.test(file) || file === 'package.json', file)
    if (file === 'package.json' || fs.statSync(file).isDirectory()) continue
    const payload = asar.extractFile(app, file)
    manifest[file] = hash(payload)
    assert.equal(manifest[file], digest(file), file)
    assert(!/\.env|[.]local|secret|[.]map$/.test(file), file)
    if (/\.(html|js|css|cjs)$/.test(file)) assert(!payload.toString().includes('/Users/djame/'))
  }
  assert.deepEqual(files.filter((f) => f.endsWith('.webm')).sort(), [...legacy, ...editions].sort())
  assert(files.some((f) => f.endsWith('.wasm')))
  const fuses = await getCurrentFuseWire(exe)
  for (const k of [0, 2, 3, 7]) assert.equal(fuses[k], 48)
  for (const k of [4, 5]) assert.equal(fuses[k], 49)
  const pin = req('../desktop/engine.json')
  const dir = path.join(temp, 'resources/picture-engine')
  const expected = pin.windows
    .map((f) => f.name)
    .concat(['photo.gguf', 'LICENSE.md', 'model.json', 'Notice.txt'])
    .sort()
  assert.deepEqual(fs.readdirSync(dir).sort(), expected)
  const packagedEngine = {}
  for (const item of [
    ...pin.windows,
    { name: 'photo.gguf', sha256: pin.model.sha256, size: pin.model.bytes },
  ]) {
    const file = path.join(dir, item.name)
    assert.equal(fs.statSync(file).size, item.size)
    assert.equal(digest(file), item.sha256, item.name)
    packagedEngine[item.name] = item.sha256
    if (/\.(dll|exe)$/i.test(item.name)) {
      const binary = fs.readFileSync(file)
      assert.equal(binary.readUInt16LE(binary.readUInt32LE(60) + 4), 0x8664)
    }
  }
  assert.equal(digest(path.join(dir, 'LICENSE.md')), pin.model.license)
  assert.equal(digest(path.join(dir, 'Notice.txt')), digest('build/Notice.txt'))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'model.json'))), pin.model)
  // Run the renderer's Windows preflight on the extracted bytes, even on a
  // Mac build host. Changing a notice must prevent launch even after a warm check.
  const { tsImport } = await import('tsx/esm/api')
  const { PhotoEngine } = await tsImport('../desktop/render.ts', import.meta.url)
  const renderer = new PhotoEngine(dir, false)
  await renderer.verifyInstallation()
  const notice = path.join(dir, 'Notice.txt')
  const original = fs.readFileSync(notice)
  const changed = Buffer.from(original)
  changed[0] ^= 1
  fs.writeFileSync(notice, changed)
  await assert.rejects(() => renderer.verifyInstallation(), /mismatch/)
  fs.writeFileSync(notice, original)
  await renderer.verifyInstallation()
  const notices = fs.readFileSync(path.join(temp, 'resources/THIRD-PARTY-NOTICES.txt'), 'utf8')
  assert(notices.includes('@lokesh.dhakar/quantize'))
  const result = {
    rendererPreflight: { windowsLibrary: true, rejectedDamagedNotice: true },
    packagedEngine,
    timestamp: new Date().toISOString(),
    artifact,
    version: cfg.version,
    sha256: digest(setup),
    bytes: fs.statSync(setup).size,
    appSha256: digest(app),
    executableSha256: digest(exe),
    fuses,
    files: manifest,
    platform: process.platform,
    architecture: 'Windows x64',
    tested:
      'NSIS contents and inner 7z archive, PE machine, bundled files, Electron fuses, CPU executable, native libraries and complete model against pinned hashes. Windows execution pending.',
  }
  fs.mkdirSync('output/verification', { recursive: true })
  fs.writeFileSync('output/verification/windows.json', JSON.stringify(result, null, 2))
  fs.writeFileSync('release/' + artifact + '.sha256', result.sha256 + '  ' + artifact + '\n')
  console.log('NSIS package checked', result.sha256)
} finally {
  fs.rmSync(temp, { force: true, recursive: true })
}

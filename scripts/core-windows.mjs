import { checkTutorials, legacy } from './tutorial-assets.mjs'
import { execFileSync } from 'node:child_process'
// Build the compact public Windows updater from the existing dist tree.
// Staging outside the repository isolates this build from package.json's full
// extraResources, so no picture-engine files can leak into the updater.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'

checkTutorials()
execFileSync(process.execPath, ['scripts/sample-assets.mjs', 'dist'], { stdio: 'inherit' })
const require = createRequire(import.meta.url)
const project = process.cwd()
const metadata = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8'))
const sourceBuild = metadata.build
const output = path.join(project, 'release/core')
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-core-windows-'))
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

try {
  for (const file of [
    'dist/ui/index.html',
    'dist/desktop/main.cjs',
    'dist/desktop/preload.cjs',
    'build/icon.ico',
    'build/THIRD-PARTY-NOTICES.txt',
    'build/core.nsh',
    'build/shared.nsh',
  ]) {
    if (!fs.existsSync(path.join(project, file))) throw new Error(`Core build input is missing: ${file}`)
  }

  fs.cpSync(path.join(project, 'dist'), path.join(stage, 'dist'), { recursive: true })
  fs.mkdirSync(path.join(stage, 'build'), { recursive: true })
  for (const name of ['icon.ico', 'THIRD-PARTY-NOTICES.txt', 'core.nsh', 'shared.nsh'])
    fs.copyFileSync(path.join(project, 'build', name), path.join(stage, 'build', name))

  // Copy app metadata without its full-release builder configuration. This
  // makes the explicit resource allowlist below authoritative.
  delete metadata.build
  fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(metadata, null, 2))

  const coreNshHash = sha256(path.join(stage, 'build/core.nsh'))
  const sharedNshHash = sha256(path.join(stage, 'build/shared.nsh'))
  const artifactName = 'Kaleb3DWork-Update-${version}-x64.exe'
  const config = {
    appId: sourceBuild.appId,
    executableName: sourceBuild.executableName,
    productName: metadata.productName,
    directories: {
      buildResources: 'build',
      output,
    },
    files: ['dist/**/*', ...legacy.map((file) => '!' + file), 'package.json'],
    extraResources: [{ from: 'build/THIRD-PARTY-NOTICES.txt', to: 'THIRD-PARTY-NOTICES.txt' }],
    asar: true,
    npmRebuild: false,
    win: {
      target: ['nsis'],
      icon: 'build/icon.ico',
      signExecutable: false,
      artifactName,
    },
    nsis: {
      oneClick: sourceBuild.nsis.oneClick,
      perMachine: sourceBuild.nsis.perMachine,
      allowElevation: sourceBuild.nsis.allowElevation,
      createDesktopShortcut: sourceBuild.nsis.createDesktopShortcut,
      shortcutName: sourceBuild.nsis.shortcutName,
      deleteAppDataOnUninstall: sourceBuild.nsis.deleteAppDataOnUninstall,
      artifactName,
      include: 'build/core.nsh',
    },
    electronFuses: sourceBuild.electronFuses,
  }

  const { build, Platform, Arch } = require('electron-builder')
  const electronVersion = require('electron/package.json').version
  const electronZipName = `electron-v${electronVersion}-win32-x64.zip`
  const electronZip = path.join(project, '.local', electronZipName)
  if (fs.existsSync(electronZip)) {
    const expected = require('electron/checksums.json')[electronZipName]
    if (!expected || sha256(electronZip) !== expected)
      throw new Error('Unverified cached Windows Electron distribution.')
    config.electronDist = electronZip
  }

  fs.mkdirSync(output, { recursive: true })
  console.log(`Building ${metadata.productName} updater ${metadata.version} from staged dist.`)
  console.log(
    `Excluding the five retained originals. Including eight current editions. NSIS include is build/core.nsh (${coreNshHash}).`,
  )
  await build({
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
    projectDir: stage,
    config,
    publish: 'never',
  })
  const effective = path.join(output, 'builder-debug.yml')
  if (fs.existsSync(effective)) {
    const debug = fs.readFileSync(effective, 'utf8')
    if (!/build[\\/]core\.nsh/.test(debug) || /build[\\/]family\.nsh/.test(debug))
      throw new Error(
        'Core NSIS include validation failed. The full family include must never enter this updater.',
      )
    // This builder diagnostic embeds temporary and local absolute paths. Keep
    // it out of the public release folder after confirming the intended include.
    fs.rmSync(effective)
  }
  console.log(`Core updater build completed in ${output}. Shared NSIS include sha256 ${sharedNshHash}.`)
} finally {
  fs.rmSync(stage, { recursive: true, force: true })
}

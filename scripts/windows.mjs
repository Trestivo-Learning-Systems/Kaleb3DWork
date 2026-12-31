import { checkTutorials } from './tutorial-assets.mjs'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
checkTutorials()
execFileSync(process.execPath, ['scripts/sample-assets.mjs', 'dist'], { stdio: 'inherit' })
const require = createRequire(import.meta.url)
const version = require('electron/package.json').version
const file = 'electron-v' + version + '-win32-x64.zip'
const zip = path.resolve('.local', file)
const args = [require.resolve('electron-builder/cli.js'), '--win', '--x64', '--publish', 'never']
if (fs.existsSync(zip)) {
  const hash = createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
  if (hash !== require('electron/checksums.json')[file]) throw Error('Unverified Electron distribution')
  args.push('--config.electronDist=' + zip)
}
const r = spawnSync(process.execPath, args, { stdio: 'inherit' })
if (r.error) throw r.error
process.exitCode = r.status ?? 1

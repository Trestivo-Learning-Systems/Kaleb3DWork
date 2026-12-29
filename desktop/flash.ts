import { app, dialog } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import type { FlashInfo } from '../src/contracts'

const acceptedNames = new Set([
  'flashstudio.exe',
  'flash studio.exe',
  'flash studio desktop.exe',
  'orca-flashforge.exe',
])
function knownInstallPaths() {
  const roots = [
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  ].filter((s): s is string => !!s && path.isAbsolute(s))
  const folders = [
    'Flash Studio',
    'Flash Studio Desktop',
    'FlashStudio',
    'Orca-Flashforge',
    'FlashForge/Flash Studio',
    'Flashforge/Flash Studio Desktop',
  ]
  return roots.flatMap((root) =>
    folders.flatMap((folder) => [...acceptedNames].map((exe) => path.join(root, folder, exe))),
  )
}

function isKnownExecutable(candidate: string): boolean {
  return acceptedNames.has(path.basename(candidate).toLowerCase())
}

function isUsableFile(candidate: string): boolean {
  try {
    return isKnownExecutable(candidate) && statSync(candidate).isFile()
  } catch {
    return false
  }
}

export function detectFlash(savedPath?: string): FlashInfo {
  if (process.platform !== 'win32') return { installed: false }
  if (savedPath && isUsableFile(savedPath)) return { installed: true, path: path.resolve(savedPath) }
  const found = knownInstallPaths().find((candidate) => existsSync(candidate) && isUsableFile(candidate))
  return found ? { installed: true, path: path.resolve(found) } : { installed: false }
}

export async function browseFlash(): Promise<FlashInfo> {
  const result = await dialog.showOpenDialog({
    title: 'Choose Flash Studio',
    properties: ['openFile'],
    filters: [{ name: 'Flash Studio application', extensions: ['exe'] }],
  })
  if (result.canceled || !result.filePaths[0]) return { installed: false }
  const selected = result.filePaths[0]
  if (process.platform !== 'win32' || !isUsableFile(selected)) return { installed: false }
  return { installed: true, path: path.resolve(selected) }
}

export async function launchFlash(executable: string, modelPath: string): Promise<void> {
  if (process.platform !== 'win32') throw new Error('Flash Studio launching is supported on Windows.')
  const appPath = path.resolve(executable)
  const projectPath = path.resolve(modelPath)
  if (!isUsableFile(appPath)) throw new Error('Choose the installed Flash Studio application.')
  if (
    !existsSync(projectPath) ||
    !statSync(projectPath).isFile() ||
    path.extname(projectPath).toLowerCase() !== '.3mf'
  ) {
    throw new Error('The exported model must be an existing 3MF file.')
  }
  await app.whenReady()
  await new Promise<void>((resolve, reject) => {
    const child = spawn(appPath, [projectPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      shell: false,
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

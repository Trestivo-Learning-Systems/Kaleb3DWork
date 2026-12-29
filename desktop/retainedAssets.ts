import engine from './engine.json'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, statSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { lstat, mkdir, mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import path from 'node:path'

export const assetSet = 'family-v1'

export type AssetFile = { name: string; size: number; sha256: string }
export type RetainedSpec = { engine: AssetFile[]; videos: AssetFile[] }

const notice: AssetFile = {
  name: 'Notice.txt',
  size: 706,
  sha256: '9419eac1d3c48824ba8b0d632612eb90b220bf5da846b26079c8b29292435d29',
}
const modelManifest: AssetFile = {
  name: 'model.json',
  size: 565,
  sha256: '77579c8a137d7d2adeed10a1e6a8cf270058f30cd15c5330deb4c9f9c36112bf',
}
export const retainedSpec: RetainedSpec = {
  engine: [
    ...engine.windows,
    { name: 'photo.gguf', size: engine.model.bytes, sha256: engine.model.sha256 },
    { name: 'LICENSE.md', size: 11852, sha256: engine.model.license },
    notice,
    modelManifest,
  ],
  videos: [
    {
      name: 'buddy.webm',
      size: 6408604,
      sha256: '3e88fd4d7bc6910eee0d504af31c1dc4fee992c736bc4bad8c89f2b789143500',
    },
    {
      name: 'print.webm',
      size: 7337347,
      sha256: '9dfb4baa826a7c83db43de0ed4ea468fdbd39bd257e5d2719c7bf4d7a567303f',
    },
    {
      name: 'spin.webm',
      size: 7000485,
      sha256: '78c014de748b65a517fd173e8dd464001c8dcbce1c3a2975f3fd96c4d952245a',
    },
    {
      name: 'subq.webm',
      size: 39666470,
      sha256: 'f43f5f5e6b953b63c41d3b247cbc026bca7842aeb1eddee4606c45b5d086b304',
    },
    {
      name: 'tag.webm',
      size: 5532546,
      sha256: '6dadb1218f486e97eae63b4ca4329c45a74a9242daf5687588833bc622f5d27b',
    },
  ],
}

type Paths = {
  resourcesPath: string
  userDataPath: string
  programFiles?: string
  platform?: NodeJS.Platform
}

function sharedRoot(programFiles?: string) {
  if (!programFiles) throw Error('Shared assets folder is unavailable.')
  return path.join(programFiles, 'Trestivo', 'Kaleb3DWork Assets', assetSet)
}

export function sharedAssetRoot(programFiles?: string) {
  return sharedRoot(programFiles)
}

export function retainedEngineRoot(userDataPath: string) {
  return path.join(userDataPath, 'retained', assetSet, 'picture-engine')
}

export function retainedVideoRoot(userDataPath: string) {
  return path.join(userDataPath, 'retained', assetSet, 'videos')
}

export function isRetainedVideoName(name: string) {
  return retainedSpec.videos.some((file) => file.name === name)
}

async function digestFile(file: string) {
  const digest = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(file)) {
    size += chunk.length
    digest.update(chunk)
  }
  return { size, sha256: digest.digest('hex') }
}

class RetainedMismatch extends Error {}

function repairable(error: unknown) {
  return error instanceof RetainedMismatch || (error as NodeJS.ErrnoException).code === 'ENOENT'
}

async function verifyFile(dir: string, expected: AssetFile) {
  if (!/^[\w.-]+$/.test(expected.name)) throw Error('Invalid retained asset manifest.')
  const file = path.join(dir, expected.name)
  const stat = await lstat(file)
  if (!stat.isFile()) throw new RetainedMismatch('Retained asset mismatch.')
  const actual = await digestFile(file)
  if (actual.size !== expected.size || actual.sha256 !== expected.sha256)
    throw new RetainedMismatch('Retained asset mismatch.')
}

async function verifyDirectoryShape(dir: string, files: AssetFile[]) {
  const dirStat = await lstat(dir)
  if (!dirStat.isDirectory()) throw new RetainedMismatch('Retained asset folder mismatch.')
  const names = (await readdir(dir)).sort()
  const expected = files.map((file) => file.name).sort()
  if (names.length !== expected.length || names.some((name, i) => name !== expected[i]))
    throw new RetainedMismatch('Retained asset folder mismatch.')
}

async function verifyDirectory(dir: string, files: AssetFile[]) {
  await verifyDirectoryShape(dir, files)
  for (const file of files) await verifyFile(dir, file)
}

async function verifyTree(root: string, spec: RetainedSpec) {
  const rootStat = await lstat(root)
  if (!rootStat.isDirectory()) throw new RetainedMismatch('Retained asset folder mismatch.')
  const dirs = (await readdir(root)).sort()
  if (dirs.length !== 2 || dirs[0] !== 'picture-engine' || dirs[1] !== 'videos')
    throw new RetainedMismatch('Retained asset folder mismatch.')
  await verifyDirectory(path.join(root, 'picture-engine'), spec.engine)
  await verifyDirectory(path.join(root, 'videos'), spec.videos)
}

async function copyVerified(source: string, destination: string, expected: AssetFile) {
  await verifyFile(path.dirname(source), expected)
  // Stream rather than copyFile so Electron's ASAR-aware read stream handles
  // the bundled tutorial assets, and the large model never lives in memory.
  await pipeline(createReadStream(source), createWriteStream(destination, { flags: 'wx' }))
  await verifyFile(path.dirname(destination), expected)
}

async function copyTree(resourcesPath: string, assetsPath: string, stageRoot: string, spec: RetainedSpec) {
  const engineSource = path.join(resourcesPath, 'picture-engine')
  await verifyDirectoryShape(engineSource, spec.engine)
  const videosSource = assetsPath
  const engineDest = path.join(stageRoot, 'picture-engine')
  const videosDest = path.join(stageRoot, 'videos')
  await mkdir(engineDest)
  await mkdir(videosDest)
  for (const file of spec.engine)
    await copyVerified(path.join(engineSource, file.name), path.join(engineDest, file.name), file)
  for (const file of spec.videos)
    await copyVerified(path.join(videosSource, file.name), path.join(videosDest, file.name), file)
}

async function electronPaths(): Promise<Paths> {
  const electron = await import('electron')
  const processWithResources = process as NodeJS.Process & { resourcesPath?: string }
  if (!processWithResources.resourcesPath) throw Error('Application resources are unavailable.')
  return {
    resourcesPath: processWithResources.resourcesPath,
    userDataPath: electron.app.getPath('userData'),
    programFiles: process.env.ProgramW6432 || process.env.ProgramFiles,
    platform: process.platform,
  }
}

export async function preserveAssets(paths?: Paths, spec: RetainedSpec = retainedSpec): Promise<void> {
  const resolved = paths ?? (await electronPaths())
  const platform = resolved.platform ?? process.platform
  if (platform !== 'win32') return

  const marker = path.join(resolved.resourcesPath, 'all-users.flag')
  let sharedInstall = false
  try {
    const markerStat = await lstat(marker)
    if (!markerStat.isFile()) throw Error('Invalid shared-install marker.')
    sharedInstall = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  if (sharedInstall) {
    // A broken shared tree is a hard failure. Falling back to a per-user copy
    // would hide an incomplete machine-wide install and split its state.
    await verifyTree(sharedRoot(resolved.programFiles), spec)
    return
  }

  const parent = path.join(resolved.userDataPath, 'retained')
  const target = path.join(parent, assetSet)
  await mkdir(parent, { recursive: true })
  if (!(await lstat(parent)).isDirectory()) throw Error('Retained asset folder mismatch.')
  try {
    await verifyTree(target, spec)
    return
  } catch (error) {
    if (!repairable(error)) throw error
  }

  const stage = await mkdtemp(path.join(parent, `.stage-${assetSet}-`))
  try {
    const assetPaths = [
      path.join(resolved.resourcesPath, 'app.asar', 'dist', 'ui', 'assets'),
      path.join(resolved.resourcesPath, 'app.asar.unpacked', 'dist', 'ui', 'assets'),
    ]
    let assetsPath: string | undefined
    for (const candidate of assetPaths) {
      try {
        for (const video of spec.videos) await verifyFile(candidate, video)
        assetsPath = candidate
        break
      } catch {
        // Packaged ASAR resources can be read from app.asar or unpacked assets.
      }
    }
    if (!assetsPath) throw Error('Tutorial assets are missing or damaged.')
    await copyTree(resolved.resourcesPath, assetsPath, stage, spec)
    await verifyTree(stage, spec)
    await publishRetainedTree(parent, stage, target, spec)
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function publishRetainedTree(parent: string, stage: string, target: string, spec: RetainedSpec) {
  // Another attempt may have finished while this one checked the bundled source.
  try {
    await verifyTree(target, spec)
    return
  } catch (error) {
    if (!repairable(error)) throw error
  }
  const targetStat = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return undefined
  })
  let backup: string | undefined
  if (targetStat) {
    // Preserve everything, including unexpected files and links. Rename does
    // not follow those links. Windows cannot rename over a nonempty directory.
    const backupDir = await mkdtemp(path.join(parent, `.backup-${assetSet}-`))
    backup = path.join(backupDir, assetSet)
    await rename(target, backup)
  }
  try {
    await rename(stage, target)
  } catch (error) {
    try {
      await verifyTree(target, spec)
    } catch {
      if (backup) await rename(backup, target).catch(() => {})
      throw error
    }
  }
}

export async function readRetainedVideo(userDataPath: string, basename: string): Promise<Buffer> {
  if (path.basename(basename) !== basename || !isRetainedVideoName(basename))
    throw Error('Video is unavailable.')
  const dir = retainedVideoRoot(userDataPath)
  const expected = retainedSpec.videos.find((file) => file.name === basename)!
  const file = path.join(dir, basename)
  const stat = await lstat(file)
  if (!stat.isFile()) throw Error('Video is unavailable.')
  const { readFile } = await import('node:fs/promises')
  const contents = await readFile(file)
  if (
    contents.length !== expected.size ||
    createHash('sha256').update(contents).digest('hex') !== expected.sha256
  )
    throw Error('Retained asset mismatch.')
  return contents
}

export async function readSharedVideo(programFiles: string | undefined, basename: string): Promise<Buffer> {
  if (path.basename(basename) !== basename || !isRetainedVideoName(basename))
    throw Error('Video is unavailable.')
  const dir = path.join(sharedRoot(programFiles), 'videos')
  const expected = retainedSpec.videos.find((file) => file.name === basename)!
  const { readFile } = await import('node:fs/promises')
  const file = path.join(dir, basename)
  const stat = await lstat(file)
  if (!stat.isFile()) throw Error('Video is unavailable.')
  const contents = await readFile(file)
  if (
    contents.length !== expected.size ||
    createHash('sha256').update(contents).digest('hex') !== expected.sha256
  )
    throw Error('Retained asset mismatch.')
  return contents
}

export function resolveEngineRoot(args: {
  platform: NodeJS.Platform
  isPackaged: boolean
  resourcesPath: string
  userDataPath: string
  programFiles?: string
  hasAllUsersMarker: boolean
  bundledUsable: boolean
}) {
  const bundled = path.join(args.resourcesPath, 'picture-engine')
  if (args.platform !== 'win32' || !args.isPackaged || args.bundledUsable) return bundled
  if (args.hasAllUsersMarker) return path.join(sharedRoot(args.programFiles), 'picture-engine')
  return retainedEngineRoot(args.userDataPath)
}

export function hasEngineFiles(dir: string) {
  // Presence selects a candidate only. PhotoEngine performs the full pinned
  // SHA-256 checks before running any executable or reading the model.
  try {
    return ['sd-cli.exe', engine.model.model].every((name) => statSync(path.join(dir, name)).isFile())
  } catch {
    return false
  }
}

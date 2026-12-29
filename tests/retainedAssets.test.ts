import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  assetSet,
  isRetainedVideoName,
  preserveAssets,
  readRetainedVideo,
  resolveEngineRoot,
  retainedSpec,
  retainedEngineRoot,
  retainedVideoRoot,
  sharedAssetRoot,
  type RetainedSpec,
} from '../desktop/retainedAssets'

const roots: string[] = []
async function tempRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'retained-assets-test-'))
  roots.push(root)
  return root
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

function fixtureSpec(): RetainedSpec {
  const entry = (name: string, contents: string) => ({
    name,
    size: Buffer.byteLength(contents),
    sha256: createHash('sha256').update(contents).digest('hex'),
  })
  return {
    engine: [
      entry('sd-cli.exe', 'safe runtime'),
      entry('photo.gguf', 'model weights'),
      entry('LICENSE.md', 'license'),
    ],
    videos: [entry('tag.webm', 'lesson video')],
  }
}

async function sourceFiles(resources: string, spec: RetainedSpec) {
  await mkdir(path.join(resources, 'picture-engine'), { recursive: true })
  const assets = path.join(resources, 'app.asar', 'dist', 'ui', 'assets')
  await mkdir(assets, { recursive: true })
  for (const file of spec.engine) {
    const contents =
      file.name === 'sd-cli.exe' ? 'safe runtime' : file.name === 'photo.gguf' ? 'model weights' : 'license'
    await writeFile(path.join(resources, 'picture-engine', file.name), contents)
  }
  for (const file of spec.videos) await writeFile(path.join(assets, file.name), 'lesson video')
}

describe('retained assets', () => {
  it('pins the published asset set and accepts only exact video basenames', () => {
    expect(assetSet).toBe('family-v1')
    expect(isRetainedVideoName('tag.webm')).toBe(true)
    for (const name of ['../tag.webm', 'folder/tag.webm', '/tag.webm', 'tag.WEBM', 'other.webm'])
      expect(isRetainedVideoName(name)).toBe(false)
  })

  it('uses concrete byte lengths for every file the Windows image engine verifies', () => {
    expect(retainedSpec.engine.every((f) => Number.isSafeInteger(f.size) && f.size > 0)).toBe(true)
    const sizes = Object.fromEntries(retainedSpec.engine.map((f) => [f.name, f.size]))
    expect(sizes).toMatchObject({ 'LICENSE.md': 11852, 'Notice.txt': 706, 'model.json': 565 })
  })

  it('copies verified files atomically to the per-user versioned cache and is idempotent', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const spec = fixtureSpec()
    await sourceFiles(resourcesPath, spec)
    const paths = { resourcesPath, userDataPath, platform: 'win32' as NodeJS.Platform }
    await preserveAssets(paths, spec)
    await preserveAssets(paths, spec)
    expect(await readFile(path.join(retainedEngineRoot(userDataPath), 'sd-cli.exe'), 'utf8')).toBe(
      'safe runtime',
    )
    expect(await readFile(path.join(retainedVideoRoot(userDataPath), 'tag.webm'), 'utf8')).toBe(
      'lesson video',
    )
  })

  it('fails closed on damaged source files and removes partial staging', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const spec = fixtureSpec()
    await sourceFiles(resourcesPath, spec)
    await writeFile(path.join(resourcesPath, 'picture-engine', 'photo.gguf'), 'tampered weights')
    await expect(preserveAssets({ resourcesPath, userDataPath, platform: 'win32' }, spec)).rejects.toThrow(
      'Retained asset mismatch.',
    )
    expect(
      await readFile(path.join(userDataPath, 'retained', assetSet, 'photo.gguf')).catch(() => undefined),
    ).toBeUndefined()
  })

  it('fails closed when a required source asset is missing', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const spec = fixtureSpec()
    await sourceFiles(resourcesPath, spec)
    await rm(path.join(resourcesPath, 'app.asar', 'dist', 'ui', 'assets', 'tag.webm'))
    await expect(preserveAssets({ resourcesPath, userDataPath, platform: 'win32' }, spec)).rejects.toThrow(
      'Tutorial assets are missing or damaged.',
    )
  })

  it('repairs from matching full assets and preserves damaged files and links in a backup', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const retained = path.join(userDataPath, 'retained')
    const outside = path.join(userDataPath, 'studio-settings.json')
    const spec = fixtureSpec()
    const paths = { resourcesPath, userDataPath, platform: 'win32' as const }
    await sourceFiles(resourcesPath, spec)
    await preserveAssets(paths, spec)
    await writeFile(outside, 'existing profile')
    await writeFile(path.join(retainedEngineRoot(userDataPath), 'sd-cli.exe'), 'damaged engine')
    await writeFile(path.join(retainedVideoRoot(userDataPath), 'extra.webm'), 'keep this extra')
    await symlink(outside, path.join(retainedVideoRoot(userDataPath), 'profile-link'))
    await preserveAssets(paths, spec)
    await preserveAssets(paths, spec)

    const entries = await readdir(retained)
    const backups = entries.filter((name) => name.startsWith(`.backup-${assetSet}-`))
    expect(entries.sort()).toEqual([backups[0], assetSet])
    expect(backups).toHaveLength(1)
    const backup = path.join(retained, backups[0], assetSet)
    expect(await readFile(path.join(backup, 'picture-engine', 'sd-cli.exe'), 'utf8')).toBe('damaged engine')
    expect(await readFile(path.join(backup, 'videos', 'extra.webm'), 'utf8')).toBe('keep this extra')
    expect(await readlink(path.join(backup, 'videos', 'profile-link'))).toBe(outside)
    expect(await readFile(outside, 'utf8')).toBe('existing profile')
    expect(await readFile(path.join(retainedEngineRoot(userDataPath), 'sd-cli.exe'), 'utf8')).toBe(
      'safe runtime',
    )
  })

  it('leaves a damaged retained tree in place when the full source does not match', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const spec = fixtureSpec()
    const paths = { resourcesPath, userDataPath, platform: 'win32' as const }
    await sourceFiles(resourcesPath, spec)
    await preserveAssets(paths, spec)
    const damaged = path.join(retainedVideoRoot(userDataPath), 'tag.webm')
    await writeFile(damaged, 'damaged lesson')
    const source = path.join(resourcesPath, 'picture-engine', 'photo.gguf')
    await writeFile(source, 'wrong bundled weights')
    await expect(preserveAssets(paths, spec)).rejects.toThrow('Retained asset mismatch.')
    expect(await readdir(path.join(userDataPath, 'retained'))).toEqual([assetSet])
    expect(await readFile(damaged, 'utf8')).toBe('damaged lesson')
  })

  it('declines to repair through a symlinked retained parent', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const outside = path.join(root, 'other-data')
    const spec = fixtureSpec()
    await sourceFiles(resourcesPath, spec)
    await mkdir(userDataPath)
    await mkdir(outside)
    await symlink(outside, path.join(userDataPath, 'retained'), 'junction')
    await expect(preserveAssets({ resourcesPath, userDataPath, platform: 'win32' }, spec)).rejects.toThrow(
      'Retained asset folder mismatch.',
    )
    expect(await readdir(outside)).toEqual([])
  })

  it('verifies the shared all-users tree and does not create a per-user copy', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const programFiles = path.join(root, 'Program Files')
    const userDataPath = path.join(root, 'user-data')
    const spec = fixtureSpec()
    await mkdir(resourcesPath, { recursive: true })
    await writeFile(path.join(resourcesPath, 'all-users.flag'), 'family-v1')
    const shared = sharedAssetRoot(programFiles)
    await mkdir(path.join(shared, 'picture-engine'), { recursive: true })
    await mkdir(path.join(shared, 'videos'), { recursive: true })
    for (const file of spec.engine) {
      const contents =
        file.name === 'sd-cli.exe' ? 'safe runtime' : file.name === 'photo.gguf' ? 'model weights' : 'license'
      await writeFile(path.join(shared, 'picture-engine', file.name), contents)
    }
    await writeFile(path.join(shared, 'videos', 'tag.webm'), 'lesson video')
    await preserveAssets({ resourcesPath, userDataPath, programFiles, platform: 'win32' }, spec)
    expect(await readFile(path.join(shared, 'videos', 'tag.webm'), 'utf8')).toBe('lesson video')
    expect(
      await readFile(path.join(userDataPath, 'retained', assetSet, 'videos', 'tag.webm')).catch(
        () => undefined,
      ),
    ).toBeUndefined()
  })

  it('does not fall back to per-user assets when a marked shared tree is incomplete', async () => {
    const root = await tempRoot()
    const resourcesPath = path.join(root, 'resources')
    const userDataPath = path.join(root, 'user-data')
    const programFiles = path.join(root, 'Program Files')
    const spec = fixtureSpec()
    await mkdir(resourcesPath, { recursive: true })
    await writeFile(path.join(resourcesPath, 'all-users.flag'), 'family-v1')
    await sourceFiles(resourcesPath, spec)
    const shared = sharedAssetRoot(programFiles)
    await mkdir(path.join(shared, 'picture-engine'), { recursive: true })
    await expect(
      preserveAssets({ resourcesPath, userDataPath, programFiles, platform: 'win32' }, spec),
    ).rejects.toThrow()
    expect(
      await readFile(path.join(userDataPath, 'retained', assetSet, 'videos', 'tag.webm')).catch(
        () => undefined,
      ),
    ).toBeUndefined()
  })

  it('rejects traversal and detects missing or modified cached tutorials', async () => {
    const root = await tempRoot()
    const userDataPath = path.join(root, 'user-data')
    await expect(readRetainedVideo(userDataPath, '../tag.webm')).rejects.toThrow('Video is unavailable.')
    await expect(readRetainedVideo(userDataPath, 'tag.webm')).rejects.toThrow()
    await mkdir(retainedVideoRoot(userDataPath), { recursive: true })
    await writeFile(path.join(retainedVideoRoot(userDataPath), 'tag.webm'), 'tampered')
    await expect(readRetainedVideo(userDataPath, 'tag.webm')).rejects.toThrow('Retained asset mismatch.')
  })

  it('prefers a bundled engine then chooses only the compatible retained Windows location', () => {
    const common = {
      platform: 'win32' as NodeJS.Platform,
      isPackaged: true,
      resourcesPath: '/install/resources',
      userDataPath: '/profile/data',
      programFiles: 'C:/Program Files',
      hasAllUsersMarker: false,
    }
    expect(resolveEngineRoot({ ...common, bundledUsable: true })).toBe('/install/resources/picture-engine')
    expect(resolveEngineRoot({ ...common, bundledUsable: false })).toBe(
      '/profile/data/retained/family-v1/picture-engine',
    )
    expect(resolveEngineRoot({ ...common, hasAllUsersMarker: true, bundledUsable: false })).toBe(
      'C:/Program Files/Trestivo/Kaleb3DWork Assets/family-v1/picture-engine',
    )
    expect(resolveEngineRoot({ ...common, platform: 'darwin', bundledUsable: false })).toBe(
      '/install/resources/picture-engine',
    )
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createModelFileService, maxModelBytes, writeModelExport } from '../desktop/modelFiles'
import type { OpenModelDialog } from '../desktop/modelFiles'

const temp: string[] = []
afterEach(() => { for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })
const makeRoot = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'model-files-'))
  temp.push(root)
  return root
}
const fileOps = (data = new Uint8Array([1, 2, 3]), size = data.byteLength) => ({
  exists: (file: string) => file.endsWith('Downloads') || file.endsWith('Archives'),
  isDirectory: (file: string) => file.endsWith('Downloads') || file.endsWith('Archives'),
  stat: vi.fn(async () => ({ isFile: () => true, size })),
  read: vi.fn(async () => data),
})
const parent = {} as never

describe('safe model file picker IPC service', () => {
  it('shows only opaque folder IDs and existing common archive locations', () => {
    const root = makeRoot()
    const files = fileOps()
    const dialog = { showOpenDialog: vi.fn() } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: path.join(root, 'Downloads'), documents: root }, parent, dialog, files)
    const folders = service.modelFolders()
    expect(folders[0]).toEqual({ id: 'browse', label: 'Browse any folder…' })
    expect(folders).toContainEqual({ id: 'downloads', label: 'Downloads' })
    expect(folders).toContainEqual({ id: 'downloads-archives', label: 'Downloads Archives' })
    expect(folders).toContainEqual({ id: 'documents-archives', label: 'Documents Archives' })
    expect(folders).toContainEqual({ id: 'flashstudio-archives', label: 'Flash Studio Archives' })
    expect(folders.some((folder) => JSON.stringify(folder).includes(root))).toBe(false)
    expect(folders.map((folder) => folder.id)).toEqual(expect.arrayContaining(['browse', 'downloads']))
  })

  it('opens Browse with the allowed extensions and returns only the selected basename and bytes', async () => {
    const root = makeRoot()
    const bytes = new Uint8Array([3, 1, 4, 1, 5])
    const files = fileOps(bytes)
    const dialog = { showOpenDialog: vi.fn(async (_parent, options) => {
      expect(options.properties).toEqual(['openFile'])
      expect(options.defaultPath).toBeUndefined()
      expect(options.filters[0].extensions).toEqual(['3mf', 'stl', 'obj', 'zip'])
      return { canceled: false, filePaths: [path.join(root, 'private', 'creature.3MF')] }
    }) } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: root, documents: root }, parent, dialog, files)
    const result = await service.pickModel('browse')
    expect(result?.name).toBe('creature.3MF')
    expect([...result!.data]).toEqual([3, 1, 4, 1, 5])
    expect(JSON.stringify(result)).not.toContain(root)
    expect(files.read).toHaveBeenCalledOnce()
  })

  it('opens an existing Flash Studio archive folder as the dialog start location', async () => {
    const root = makeRoot()
    let chosen: string | undefined
    const dialog = { showOpenDialog: vi.fn(async (_parent, options) => {
      chosen = options.defaultPath
      return { canceled: true, filePaths: [] }
    }) } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: path.join(root, 'Downloads'), documents: root }, parent, dialog, fileOps())
    await expect(service.pickModel('flashstudio-archives')).resolves.toBeNull()
    expect(chosen).toBe(path.join(root, 'Flash Studio', 'Archives'))
  })

  it('does not read any model bytes when the user cancels the native picker', async () => {
    const root = makeRoot()
    const files = fileOps()
    const dialog = { showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })) } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: root, documents: root }, parent, dialog, files)
    await expect(service.pickModel('browse')).resolves.toBeNull()
    expect(files.stat).not.toHaveBeenCalled()
    expect(files.read).not.toHaveBeenCalled()
  })

  it('rejects unknown folder IDs, unsupported extensions, non-files and oversized files before reading', async () => {
    const root = makeRoot()
    const files = fileOps()
    const dialog = { showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: [path.join(root, 'x.exe')] })) } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: root, documents: root }, parent, dialog, files)
    await expect(service.pickModel('../Downloads')).rejects.toThrow(/folder from the list/)
    await expect(service.pickModel('browse')).rejects.toThrow(/3MF, STL, OBJ, or ZIP/)
    expect(files.read).not.toHaveBeenCalled()

    const largeFiles = { ...fileOps(), stat: vi.fn(async () => ({ isFile: () => true, size: maxModelBytes + 1 })) }
    const largeService = createModelFileService({ downloads: root, documents: root }, parent, dialog, largeFiles)
    const zipDialog = { showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: [path.join(root, 'big.zip')] })) } as unknown as OpenModelDialog
    const serviceForLarge = createModelFileService({ downloads: root, documents: root }, parent, zipDialog, largeFiles)
    await expect(serviceForLarge.pickModel('browse')).rejects.toThrow(/under 64 MiB/)
    expect(largeFiles.read).not.toHaveBeenCalled()
  })

  it('rechecks the actual byte length after selection to guard file-growth races', async () => {
    const root = makeRoot()
    const oversized = new Uint8Array(maxModelBytes + 1)
    const files = { ...fileOps(oversized, 16), read: vi.fn(async () => oversized) }
    const dialog = { showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: [path.join(root, 'grown.stl')] })) } as unknown as OpenModelDialog
    const service = createModelFileService({ downloads: root, documents: root }, parent, dialog, files)
    await expect(service.pickModel('browse')).rejects.toThrow(/under 64 MiB/)
  })

  it('uses exclusive creation for copy-only exports across sessions', async () => {
    const root = makeRoot()
    const destination = path.join(root, 'original.3mf')
    await fsp.writeFile(destination, Buffer.from('original'), { flag: 'wx' })
    await expect(writeModelExport(destination, new Uint8Array([9]), true)).rejects.toMatchObject({ code: 'EEXIST' })
    expect(await fsp.readFile(destination, 'utf8')).toBe('original')
    const copy = path.join(root, 'new-copy.3mf')
    await writeModelExport(copy, new Uint8Array([7, 8]), true)
    expect([...await fsp.readFile(copy)]).toEqual([7, 8])
  })
})

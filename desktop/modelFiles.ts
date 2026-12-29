import { existsSync, statSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { BrowserWindow, OpenDialogOptions } from 'electron'

export const modelExtensions = ['3mf', 'stl', 'obj', 'zip'] as const
export const maxModelBytes = 64 * 1024 * 1024

export type ModelFolder = { id: string; label: string }
export type PickedModel = { name: string; data: Uint8Array }
export type OpenModelDialog = {
  showOpenDialog: (
    parent: BrowserWindow,
    options: OpenDialogOptions,
  ) => Promise<{ canceled: boolean; filePaths: string[] }>
}
export type ModelFileLocations = { downloads: string; documents: string }
type FileOperations = {
  exists: (file: string) => boolean
  isDirectory: (file: string) => boolean
  stat: (file: string) => Promise<{ isFile(): boolean; size: number }>
  read: (file: string) => Promise<Uint8Array>
}

const nativeFiles: FileOperations = {
  exists: existsSync,
  isDirectory: (file) => {
    try { return statSync(file).isDirectory() } catch { return false }
  },
  stat,
  read: async (file) => new Uint8Array(await readFile(file)),
}

function knownLocations(locations: ModelFileLocations): Array<{ id: string; label: string; directory: string }> {
  const docs = path.resolve(locations.documents)
  const downloads = path.resolve(locations.downloads)
  return [
    { id: 'downloads', label: 'Downloads', directory: downloads },
    { id: 'downloads-archives', label: 'Downloads Archives', directory: path.join(downloads, 'Archives') },
    { id: 'documents-archives', label: 'Documents Archives', directory: path.join(docs, 'Archives') },
    { id: 'flashstudio-downloads', label: 'Flash Studio Downloads', directory: path.join(downloads, 'Flash Studio') },
    { id: 'flashstudio-archives', label: 'Flash Studio Archives', directory: path.join(docs, 'Flash Studio', 'Archives') },
    { id: 'flashstudio-models', label: 'Flash Studio Models', directory: path.join(docs, 'Flash Studio', 'Models') },
    { id: 'flashmaker-downloads', label: 'FlashMaker Downloads', directory: path.join(downloads, 'FlashMaker') },
    { id: 'flashmaker-archives', label: 'FlashMaker Archives', directory: path.join(docs, 'FlashMaker', 'Archives') },
    { id: 'flashforge-archives', label: 'Flashforge Archives', directory: path.join(docs, 'Flashforge', 'Archives') },
    { id: 'orca-archives', label: 'Orca-Flashforge Archives', directory: path.join(docs, 'Orca-Flashforge', 'Archives') },
  ]
}

export function createModelFileService(
  locations: ModelFileLocations,
  parent: BrowserWindow,
  dialog: OpenModelDialog,
  files: FileOperations = nativeFiles,
) {
  const known = knownLocations(locations)
  const available = () => known.filter((folder) => files.exists(folder.directory) && files.isDirectory(folder.directory))

  return {
    modelFolders(): ModelFolder[] {
      return [
        { id: 'browse', label: 'Browse any folder…' },
        ...available().map(({ id, label }) => ({ id, label })),
      ]
    },

    async pickModel(folderId: string): Promise<PickedModel | null> {
      if (typeof folderId !== 'string') throw new Error('Choose a model folder.')
      let defaultPath: string | undefined
      if (folderId === 'browse') {
        defaultPath = undefined
      } else {
        const selected = available().find((folder) => folder.id === folderId)
        if (!selected) throw new Error('Choose a model folder from the list.')
        defaultPath = selected.directory
      }
      const options: OpenDialogOptions = {
        title: 'Choose a model file to import',
        properties: ['openFile'],
        filters: [{ name: '3D model files', extensions: [...modelExtensions] }],
        ...(defaultPath ? { defaultPath } : {}),
      }
      const result = await dialog.showOpenDialog(parent, options)
      if (result.canceled || !result.filePaths[0]) return null
      const selectedPath = result.filePaths[0]
      const extension = path.extname(selectedPath).slice(1).toLowerCase()
      if (!modelExtensions.includes(extension as (typeof modelExtensions)[number]))
        throw new Error('Choose a 3MF, STL, OBJ, or ZIP file.')
      let info: { isFile(): boolean; size: number }
      try { info = await files.stat(selectedPath) } catch { throw new Error('The selected model file could not be opened.') }
      if (!info.isFile()) throw new Error('Choose a model file, not a folder.')
      if (!Number.isFinite(info.size) || info.size <= 0 || info.size > maxModelBytes)
        throw new Error('Choose a model file under 64 MiB.')
      let data: Uint8Array
      try { data = await files.read(selectedPath) } catch { throw new Error('The selected model file could not be read.') }
      if (data.byteLength <= 0 || data.byteLength > maxModelBytes)
        throw new Error('Choose a model file under 64 MiB.')
      return { name: path.basename(selectedPath), data: Uint8Array.from(data) }
    },
  }
}

/** Write a remix/export copy without clobbering an existing file when requested. */
export async function writeModelExport(
  filePath: string,
  data: Uint8Array,
  copyOnly = false,
  writer: typeof writeFile = writeFile,
): Promise<void> {
  if (copyOnly !== true && copyOnly !== false) throw new Error('Invalid copy-only setting.')
  await writer(filePath, data, { flag: copyOnly ? 'wx' : 'w' })
}

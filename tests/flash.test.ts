import { EventEmitter } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMocks = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  whenReady: vi.fn().mockResolvedValue(undefined),
}))
const spawnMock = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({
  app: { whenReady: electronMocks.whenReady },
  dialog: { showOpenDialog: electronMocks.showOpenDialog },
}))
vi.mock('node:child_process', () => ({ spawn: spawnMock }))

import { browseFlash, detectFlash, launchFlash } from '../desktop/flash'

const originalPlatform = process.platform
let tempDir = ''
beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })
  tempDir = mkdtempSync(path.join(os.tmpdir(), 'ad5x-flash-'))
  electronMocks.showOpenDialog.mockReset()
  electronMocks.whenReady.mockClear()
  spawnMock.mockReset()
})
afterEach(() => {
  Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true })
  rmSync(tempDir, { recursive: true, force: true })
})
const file = (name: string) => {
  const result = path.join(tempDir, name)
  writeFileSync(result, 'test')
  return result
}

describe('Flash Studio discovery', () => {
  it('accepts a known saved Flash Studio path', () => {
    const executable = file('Flash Studio.exe')
    expect(detectFlash(executable)).toEqual({ installed: true, path: path.resolve(executable) })
  })
  it('rejects an arbitrary executable even when it exists', () => {
    expect(detectFlash(file('anything.exe'))).toEqual({ installed: false })
  })
  it('requires Windows', () => {
    Object.defineProperty(process, 'platform', { value: 'darwin', configurable: true })
    expect(detectFlash(file('FlashStudio.exe'))).toEqual({ installed: false })
  })
  it('returns a selected known application, and rejects an unknown executable', async () => {
    const executable = file('Orca-Flashforge.exe')
    electronMocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [executable] })
    expect(await browseFlash()).toEqual({ installed: true, path: path.resolve(executable) })
    electronMocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [file('other.exe')] })
    expect(await browseFlash()).toEqual({ installed: false })
  })
  it('treats cancel as no selection', async () => {
    electronMocks.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
    expect(await browseFlash()).toEqual({ installed: false })
  })
})

describe('Flash Studio launch', () => {
  it('passes only the exported 3MF as an argument with shell disabled', async () => {
    const executable = file('FlashStudio.exe')
    const project = file('model.3mf')
    const child = new EventEmitter() as EventEmitter & { unref: () => void }
    child.unref = vi.fn()
    spawnMock.mockImplementation(() => {
      queueMicrotask(() => child.emit('spawn'))
      return child
    })
    await expect(launchFlash(executable, project)).resolves.toBeUndefined()
    expect(electronMocks.whenReady).toHaveBeenCalledOnce()
    expect(spawnMock).toHaveBeenCalledWith(
      path.resolve(executable),
      [path.resolve(project)],
      expect.objectContaining({ shell: false, detached: true }),
    )
    expect(child.unref).toHaveBeenCalledOnce()
  })
  it('rejects an unknown app and a non-3MF project without spawning', async () => {
    const executable = file('FlashStudio.exe')
    await expect(launchFlash(file('cmd.exe'), file('model.3mf'))).rejects.toThrow(
      'Choose the installed Flash Studio application',
    )
    await expect(launchFlash(executable, file('model.obj'))).rejects.toThrow('existing 3MF file')
    expect(spawnMock).not.toHaveBeenCalled()
  })
  it('reports launch errors', async () => {
    const executable = file('FlashStudio.exe')
    const child = new EventEmitter()
    spawnMock.mockImplementation(() => {
      queueMicrotask(() => child.emit('error', new Error('denied')))
      return child
    })
    await expect(launchFlash(executable, file('model.3mf'))).rejects.toThrow('denied')
  })
})

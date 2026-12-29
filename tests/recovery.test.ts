import { describe, it, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { Vault } from '../desktop/vault'
import { models } from '../desktop/ai/models'
import { usableProject, lastProject, usableSave } from '../src/recovery'
import { starter } from '../src/concept'
import { buildScan } from '../src/sculpt/scan'
import dino from '../src/sculpt/examples/dino3.json'
const roots: string[] = []
const setup = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-recovery-vault-'))
  roots.push(root)
  const store = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: vi.fn(async (): Promise<Buffer> => Buffer.from('test-only-opaque-blob')),
    decryptStringAsync: vi.fn(async () => ({ result: 'test-only', shouldReEncrypt: true })),
  }
  const save = { provider: 'subq' as const, model: models.subq[0], offline: false }
  return { root, store, save, file: path.join(root, 'studio-settings.json') }
}
afterEach(() => {
  for (const r of roots.splice(0)) fs.rmSync(r, { recursive: true, force: true })
})
describe('Damaged data and revoked access', () => {
  it('starts offline without rewriting broken settings and preserves a backup on replacement', async () => {
    const { file, root, store, save } = setup()
    fs.writeFileSync(file, '{"keys":')
    const vault = new Vault(root, store)
    expect(vault.preferences()).toMatchObject({ offline: true, recovered: true, connected: [] })
    expect(await vault.credential('subq')).toBeUndefined()
    expect(fs.readFileSync(file, 'utf8')).toBe('{"keys":')
    expect(store.decryptStringAsync).not.toHaveBeenCalled()
    await vault.update({ ...save, offline: true })
    expect(
      fs.readFileSync(
        path.join(
          root,
          fs.readdirSync(root).find((f) => f.includes('damaged-'))!,
        ),
        'utf8',
      ),
    ).toBe('{"keys":')
    expect(new Vault(root, store).preferences()).toMatchObject({ offline: true })
  })
  it.each(['pause', 'remove'])('blocks a pending credential refresh after %s', async (mode) => {
    const { root, store, save } = setup()
    const vault = new Vault(root, store)
    await vault.update({ ...save, key: 'test-only-placeholder' })
    let signal!: () => void, deliver!: (b: Buffer) => void
    const started = new Promise<void>((ok) => (signal = ok))
    store.encryptStringAsync.mockImplementationOnce(async () => {
      signal()
      return new Promise<Buffer>((ok) => (deliver = ok))
    })
    const pending = vault.credential('subq')
    await started
    await vault.update({ ...save, offline: mode === 'pause', remove: mode === 'remove' })
    deliver(Buffer.from('test-rotated'))
    expect(await pending).toBeUndefined()
    expect(await vault.credential('subq')).toBeUndefined()
  })
  it('uses the last valid checkpoint, keeping healthy photos and rejecting incomplete recipes', () => {
    const d = starter('rocket'),
      backup = { id: 'working', project: { design: d }, date: 1 }
    for (const text of ['null', '{', '{}', '{"design":{"kind":"none"}}']) {
      expect(lastProject([backup], text)).toEqual({ draft: backup.project, damaged: true })
    }
    expect(usableSave(backup)).toBe(true)
    expect(usableProject({ design: dino })).toBe(true)
    expect(usableProject({ design: { ...dino, sculpt: { ...dino.sculpt, forms: [{}] } } })).toBe(false)
    expect(usableProject({ design: d, photo: 'https://invalid.test' })).toBe(false)
    expect(usableProject({ design: d, scan: { photos: [] } })).toBe(false)
  })
  it('recovers both standalone illustrations and photo edits while checking each background', () => {
    const base = { design: starter('robot'), photo: 'data:image/jpeg;base64,/9j/AAAA' }
    const ink = { background: '#ffefaa', layers: [['oval', '#cc3311', 500, 500, 80, 70, 12]] }
    const edit = { background: 'photo', layers: [['mirror']] }
    expect(usableProject({ ...base, drawing: ink })).toBe(true)
    expect(usableProject({ ...base, drawing: edit })).toBe(true)
    expect(usableProject({ ...base, drawing: { ...edit, background: '#ffffff' } })).toBe(false)
  })
  it('rejects identical photo files before decoding and fitting', async () => {
    await expect(
      buildScan(starter('rocket'), {
        photos: Array(8).fill('data:image/jpeg;base64,/9j/AAAA'),
        elevation: 10,
        distance: 6,
        reverse: false,
        sensitivity: 50,
      }),
    ).rejects.toThrow(/duplicate/)
  })
})

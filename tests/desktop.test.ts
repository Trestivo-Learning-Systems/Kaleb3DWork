import { it, describe, expect, vi, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { Vault } from '../desktop/vault'
import { models } from '../desktop/ai/models'
import { fileStem, sourceURL, validateQuestion, verifyExport } from '../desktop/boundaries'
import { makePhoto, validPicture, inspect } from '../desktop/vision'
import { ad5xProject } from '../src/ad5x'
import { starter } from '../src/concept'
import { buildModel, exportStl } from '../src/geometry'
import { strFromU8, unzipSync } from 'fflate'
import { safeDesign } from '../desktop/ai'
import examples from '../src/demo.json'
const temp: string[] = []
afterEach(() => {
  for (const dir of temp.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
  vi.unstubAllGlobals()
})
function fakeVault() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-vault-'))
  temp.push(dir)
  // A stub verifies data flow while exercising no personal keychain.
  const values = new Map<string, string>()
  const store = {
    isAsyncEncryptionAvailable: vi.fn(async () => true),
    encryptStringAsync: vi.fn(async (key: string) => {
      const id = String(values.size + 1)
      values.set(id, key)
      return Buffer.from(id)
    }),
    decryptStringAsync: vi.fn(async (v: Buffer) => ({
      result: values.get(v.toString())!,
      shouldReEncrypt: false,
    })),
  }
  const vault = new Vault(dir, store)
  const save = { provider: 'subq' as const, model: models.subq[0], offline: false }
  return { dir, store, vault, save }
}
describe('isolated credentials', () => {
  it('encrypts temporary keys in memory and forgets them across process launches', async () => {
    const { dir, store, vault, save } = fakeVault()
    await vault.update({ ...save, key: 'once-only', sessionOnly: true })
    expect(store.encryptStringAsync).toHaveBeenCalledOnce()
    expect(vault.preferences().temporary).toEqual(['subq'])
    expect(await vault.credential('subq')).toBe('once-only')
    vault.flashPath = 'test'
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'studio-settings.json'), 'utf8')).keys).toEqual({})
    expect(new Vault(dir, store).preferences().connected).toEqual([])
    await vault.update({ ...save, offline: true })
    expect(await vault.credential('subq')).toBeUndefined()
    await vault.update({ ...save, remove: true })
    expect(await vault.credential('subq')).toBeUndefined()
  })
  it('never revives an old key on replacing a saved key for one session', async () => {
    const { dir, store, vault, save } = fakeVault()
    await vault.update({ ...save, key: 'persistent' })
    await vault.update({ ...save, key: 'temporary', sessionOnly: true })
    expect(await vault.credential('subq')).toBe('temporary')
    expect(await new Vault(dir, store).credential('subq')).toBeUndefined()
    await vault.update({ ...save, key: 'replacement', sessionOnly: false })
    expect(vault.preferences().temporary).toEqual([])
    expect(await new Vault(dir, store).credential('subq')).toBe('replacement')
    await expect(vault.update({ ...save, sessionOnly: true })).rejects.toThrow()
  })
  it('keeps only an OS-encrypted blob, with no secret in preferences and no revealed suffix', async () => {
    const { dir, store, vault, save } = fakeVault()
    await vault.update({ ...save, key: 'synthetic-first-0009' })
    const text = fs.readFileSync(path.join(dir, 'studio-settings.json'), 'utf8')
    expect(text).not.toContain('synthetic')
    expect(JSON.stringify(vault.preferences())).not.toContain('0009')
    expect(vault.preferences().connected).toEqual(['subq'])
    expect(store.decryptStringAsync).not.toHaveBeenCalled()
    const fresh = new Vault(dir, store)
    expect(await fresh.credential('subq')).toBe('synthetic-first-0009')
    await fresh.update({ ...save, key: 'synthetic-second-0007' })
    expect(await fresh.credential('subq')).toBe('synthetic-second-0007')
    await fresh.update({ ...save, offline: true })
    expect(await fresh.credential('subq')).toBeUndefined()
    await fresh.update({ ...save, remove: true })
    expect(await fresh.credential('subq')).toBeUndefined()
    expect(fresh.preferences().connected).toEqual([])
  })
  it('fails closed when encryption is unavailable and keeps an existing key on failure', async () => {
    const { vault, store, save } = fakeVault()
    await vault.update({ ...save, key: 'synthetic-original' })
    store.isAsyncEncryptionAvailable.mockResolvedValue(false)
    await expect(vault.update({ ...save, key: 'synthetic-update' })).rejects.toThrow()
    expect(await vault.credential('subq')).toBe('synthetic-original')
    await expect(vault.update({ ...save, model: 'https://example.test' })).rejects.toThrow()
    await expect(vault.update({ ...save, key: 'no spaces' })).rejects.toThrow()
  })
})
describe('desktop boundaries', () => {
  it('allows only Wikipedia articles and cleans local output names', () => {
    expect(sourceURL('https://en.wikipedia.org/wiki/Rocket')).toBe('https://en.wikipedia.org/wiki/Rocket')
    for (const url of [
      'https://en.wikipedia.org@host.test/wiki/Hello',
      'file:///readme',
      'https://en.wikipedia.org/not-an-article',
      'http://en.wikipedia.org/wiki/Foo',
    ])
      expect(() => sourceURL(url)).toThrow()
    expect(fileStem('../../../CON')).toEqual('My design')
    expect(fileStem('a:/b?c')).toBe('abc')
  })
  it('bounds untrusted requests and rejects wrong file formats', () => {
    expect(() =>
      validateQuestion({ mode: 'design', prompt: 'a'.repeat(1500), design: starter('robot') }),
    ).toThrow()
    expect(() => verifyExport('flash', new Uint8Array(300))).toThrow()
    expect(() => verifyExport('exe', new Uint8Array(300))).toThrow()
  })
  it('sends an explicitly requested image to its intended provider only', async () => {
    const data = 'data:image/jpeg;base64,/9j/AAAA'
    expect(validPicture('https://example.invalid/remote')).toBe(false)
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string, opts: RequestInit) => {
      urls.push(url)
      expect(opts.redirect).toBe('error')
      const result =
        urls.length === 1
          ? { data: [{ b64_json: '/9j/AAAA' }] }
          : { choices: [{ message: { content: 'Widen the stem.' } }] }
      return new Response(JSON.stringify(result))
    })
    expect(await makePhoto('fake-test', 'A toy')).toBe(data)
    expect(await inspect('fake-test', models.subq[0], data, 'Toy', 'model')).toContain('Widen')
    expect(urls).toEqual([
      'https://api.openai.com/v1/images/generations',
      'https://api.subq.ai/v1/chat/completions',
    ])
  })
})
describe('Flash Studio adapter', () => {
  it('preserves support, brim and tower selections when Flash Studio reloads its printer preset', async () => {
    for (const kind of ['rocket', 'robot', 'tag'] as const) {
      const model = await buildModel(starter(kind))
      for (const single of [false, true]) {
        const file = unzipSync(ad5xProject(model, single))
        const profile = JSON.parse(strFromU8(file['Metadata/project_settings.config']))
        const [processKeys, ...other] = profile.different_settings_to_system
        expect(other).toEqual(Array(profile.filament_colour.length + 1).fill(''))
        const changes = Object.fromEntries(processKeys.split(';').map((key: string) => [key, profile[key]]))
        expect(changes).toEqual({
          enable_support: kind === 'tag' ? '0' : '1',
          support_type: 'tree(auto)',
          enable_prime_tower: profile.filament_colour.length > 1 ? '1' : '0',
          brim_type: kind === 'robot' ? 'outer_only' : 'auto_brim',
        })
      }
    }
  })
  it('preserves a live off-center SubQ castle with physical base contacts and four color IDs', async () => {
    const d = safeDesign(examples.castle, starter('robot'))
    expect(d?.kind).toBe('custom')
    const model = await buildModel(d!)
    const project = ad5xProject(model)
    expect(verifyExport('flash', project)).toBe('3mf')
    expect(verifyExport('stl', exportStl(model))).toBe('stl')
    const zip = unzipSync(project)
    const p = JSON.parse(strFromU8(zip['Metadata/project_settings.config']))
    expect(p.printer_settings_id).toBe('Flashforge AD5X 0.4 nozzle')
    expect(p.filament_colour).toEqual(model.parts.map((part) => part.color.toUpperCase()))
    expect(p.filament_colour).toHaveLength(4)
    expect(p.filament_settings_id).toHaveLength(4)
    expect(p.flush_volumes_matrix).toHaveLength(16)
    expect(p.enable_support).toBe('1')
    expect(strFromU8(zip['Metadata/model_settings.config']).match(/<part id/g)).toHaveLength(4)
    expect(Object.keys(zip).some((file) => file.endsWith('.gcode'))).toBe(false)
  })
  it('gives a single-color test one solid and no prime tower', async () => {
    const model = await buildModel(starter('rocket'))
    const zip = unzipSync(ad5xProject(model, true))
    const p = JSON.parse(strFromU8(zip['Metadata/project_settings.config']))
    expect(p.filament_colour).toHaveLength(1)
    expect(p.enable_prime_tower).toBe('0')
    expect(strFromU8(zip['3D/3dmodel.model']).match(/<mesh>/g)).toHaveLength(1)
  })
})
describe('damaged preferences and long answers', () => {
  it('pauses paid calls when saved fields have unexpected types', async () => {
    const { dir, store, vault, save } = fakeVault()
    await vault.update({ ...save, key: 'fake-disposable' })
    const file = path.join(dir, 'studio-settings.json')
    const original = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const changes of [
      { offline: 0 },
      { model: 'unknown' },
      { keys: { ...original.keys, gemini: 42 } },
      { keys: { subq: '~not-base64' } },
    ]) {
      fs.writeFileSync(file, JSON.stringify({ ...original, ...changes }))
      const checked = new Vault(dir, store)
      expect(checked.preferences().offline).toBe(true)
      expect(checked.preferences().connected).not.toContain('gemini')
      expect(await checked.credential('subq')).toBeUndefined()
    }
    expect(store.decryptStringAsync).not.toHaveBeenCalled()
  })
  it('limits screen and mesh reviews even if the model keeps talking', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'Look at the fins. '.repeat(40) } }] }),
        ),
    )
    for (const mode of ['screen', 'model'] as const) {
      const reply = await inspect(
        'fake-test',
        models.subq[0],
        'data:image/jpeg;base64,/9j/AAAA',
        'Sample',
        mode,
      )
      expect(reply.split(/\s+/)).toHaveLength(mode === 'screen' ? 60 : 75)
    }
  })
})
import { measureMesh } from '../src/analysis'
describe('uniform solid balance estimates', () => {
  it('finds the center and support margin of a centered block', async () => {
    const m = await buildModel({
      ...starter('tray'),
      kind: 'custom',
      size: 40,
      parts: [{ shape: 'box', center: [0, 0, 10], size: [40, 20, 20], color: 0 }],
    })
    const b = measureMesh(m).balance!
    expect(b.cx).toBeCloseTo(0, 3)
    expect(b.cy).toBeCloseTo(0, 3)
    expect(b.height).toBeCloseTo(10, 3)
    expect(b.margin).toBeGreaterThan(8)
    expect(b.margin).toBeLessThanOrEqual(10.01)
  })
  it('flags a cantilever whose weight lies outside its foot', async () => {
    const m = await buildModel({
      ...starter('tray'),
      kind: 'custom',
      size: 44,
      parts: [
        { shape: 'box', center: [0, 0, 10], size: [8, 10, 20], color: 0 },
        { shape: 'box', center: [18, 0, 25], size: [44, 16, 14], color: 1 },
      ],
    })
    const stats = measureMesh(m)
    expect(stats.balance!.margin).toBeLessThan(-5)
    expect(stats.summary[0]).toContain('off to one side')
  })
})

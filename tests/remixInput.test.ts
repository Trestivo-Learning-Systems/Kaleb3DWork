import { it, expect, describe } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { readFile } from '../src/remix/readFile'
import { archive } from '../src/remix/archive'
import { initialEdit, proposedEdit } from '../src/remix/edits'
import { originalSize, editMesh } from '../src/remix/mesh'
import { pack, unpack } from '../src/remix/transport'
import { planRemix } from '../desktop/ai/remix'
import { models } from '../desktop/ai/models'
import { ad5xProject } from '../src/ad5x'
import type { RemixRequest } from '../src/remix/types'
const mesh = strToU8('v 0 0 0\nv 20 0 0\nv 0 40 0\nv 0 0 10\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf -3 -2 -1')
const file = (data: Uint8Array, name = 'model.zip') => ({ data, name })
describe('Download editor', () => {
  it('opens nested archives, filters receipts, keeps names and rejects a forged choice', async () => {
    const outer = file(
      zipSync({
        'vendor.zip': zipSync({
          '__MACOSX/._copy.stl': mesh,
          'path/model.obj': mesh,
          'B.3mf': mesh,
          'run.cmd': mesh,
          'x.gcode.3mf': mesh,
        }),
      }),
    )
    const selected = await readFile(outer)
    expect(selected).toEqual({ trail: ['vendor.zip'], choices: ['path/model.obj', 'B.3mf'] })
    await expect(readFile(outer, ['vendor.zip', 'run.cmd'])).rejects.toThrow()
    const r = await readFile(outer, ['vendor.zip', 'path/model.obj'])
    if (!('objects' in r)) throw Error('missing objects')
    const original = r.objects[0],
      dims = originalSize(original)
    expect(dims).toEqual([20, 40, 10])
    const start = initialEdit(original, dims)
    const next = proposedEdit(start, { size: 80, turn: 'z', color: '#ABCDEF' })
    const model = unpack(pack(await editMesh(original, next)))
    expect(model.dimensions).toEqual([80, 40, 20])
    expect(start.turns).toEqual([0, 0, 0])
    const reloaded = await readFile(file(ad5xProject(model), 'my remix.3mf'))
    if (!('objects' in reloaded)) throw Error()
    expect(originalSize(reloaded.objects[0])).toEqual(model.dimensions)
    expect(reloaded.objects[0].parts[0].color.toUpperCase()).toBe('#ABCDEF')
  })
  it('rejects path traversal, collisions, missing meshes, encrypted ZIP and broken checksums', async () => {
    for (const name of [
      '../model.stl',
      '/f.obj',
      'C:\\file.obj',
      'dir/../nested.3mf',
      'dir//a.stl',
      'mask\u202e.obj',
    ])
      expect(() => archive(zipSync({ [name]: mesh }))).toThrow()
    expect(() => archive(zipSync({ 'one.stl': mesh, 'ONE.stl': mesh }))).toThrow()
    await expect(readFile(file(zipSync({ 'code.gcode': mesh })))).rejects.toThrow()
    const broken = zipSync({ 'a.obj': mesh }, { level: 0 })
    broken[35] ^= 1
    await expect(readFile(file(broken))).rejects.toThrow(/damaged/)
    const encrypted = zipSync({ 'a.obj': mesh })
    encrypted[6] |= 1
    encrypted[encrypted.length - 22 - 46 - 5 + 8] |= 1
    expect(() => archive(encrypted)).toThrow(/password/)
  })
  it('stops archive recursion, oversize declarations and invalid geometry', async () => {
    let data: Uint8Array = zipSync({ 'a.obj': mesh })
    for (let i = 0; i < 3; i++) data = zipSync({ 'inner.zip': data })
    await expect(readFile(file(data))).rejects.toThrow(/ZIPs/)
    const bad = zipSync({ 'a.obj': mesh })
    new DataView(bad.buffer).setUint32(bad.length - 22 - 46 - 5 + 24, 0x7fffffff, true)
    await expect(readFile(file(bad))).rejects.toThrow(/too big/)
    for (const body of ['v Infinity 0 0', 'v 0 0 0\nf 1 2 3', 'v NaN 0 0'])
      await expect(readFile(file(strToU8(body), 'p.obj'))).rejects.toThrow()
  })
  it('checks ASCII and binary STL coordinates and refuses sliced jobs', async () => {
    const ascii = strToU8(
      'solid ascii\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid',
    )
    expect(await readFile(file(ascii, 'part.stl'))).toHaveProperty('objects')
    const bytes = new Uint8Array(134),
      view = new DataView(bytes.buffer)
    view.setUint32(80, 1, true)
    view.setFloat32(96, NaN, true)
    await expect(readFile(file(bytes, 'bad.STL'))).rejects.toThrow()
    await expect(readFile(file(ascii, 'x.gcode'))).rejects.toThrow()
  })
})
const fixture: RemixRequest = {
  brief: 'Make this bigger',
  current: { size: 55, stretch: [1, 1, 1], mirror: false, bottomCut: 0, base: 0 },
  colors: ['#338899'],
  dimensions: [55, 30, 13],
  sheet: 'data:image/jpeg;base64,/9j/QQ==',
}
describe('Opt-in six-view editor', () => {
  const key = 'synthetic-test',
    model = models.subq[0]
  const mock =
    (plan: unknown, finish_reason = 'stop') =>
    async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify(plan) }, finish_reason }] })
  it('sends only declared preview context and accepts bounded suggestions', async () => {
    const plan = { note: 'Watch the gap.', change: { size: 90, hole: { x: 4, y: 0, diameter: 2 } } }
    const extra = { ...fixture, privatePath: 'secret.zip' }
    const result = await planRemix(key, model, extra, async (url, o) => {
      expect(url).toBe('https://api.subq.ai/v1/chat/completions')
      expect(o?.redirect).toBe('error')
      expect(String(o?.body)).toContain(fixture.sheet)
      expect(String(o?.body)).not.toContain('secret.zip')
      return mock(plan)()
    })
    expect(result).toEqual(plan)
  })
  it('rejects unrecognized actions, values, key echoes and truncated proposals', async () => {
    for (const change of [
      null,
      [],
      { cmd: 'run' },
      { color: 'invalid' },
      { base: 32 },
      { size: '20' },
      { turn: 'run' },
      { stretch: [0, 1, 2] },
      { hole: { x: 0, y: 0, diameter: -1 } },
      { size: 220 },
    ])
      await expect(planRemix(key, model, fixture, mock({ note: 'test', change }))).rejects.toThrow()
    await expect(planRemix(key, model, fixture, mock({ note: key, change: {} }))).rejects.toThrow()
    await expect(
      planRemix(key, model, fixture, mock({ note: 'short', change: {} }, 'length')),
    ).rejects.toThrow()
  })
})

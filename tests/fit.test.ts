import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import type { Design } from '../src/contracts'
import { buildModel, exportStl, validateModel } from '../src/geometry'
import { buildOutlines, oneSubject } from '../src/geometry/outlineBody'
import { tweak, copyDetail, removeDetail } from '../src/sculpt/edit'
import { addBase, canAddBase } from '../src/sculpt/base'
import { fillInside, measureOutlines, outline } from '../src/sculpt/outline'
import { match, targets, findFit } from '../src/sculpt/fit'
import rawDino from '../src/sculpt/examples/dino3.json'
import rawPlane from '../src/sculpt/examples/plane3.json'
const dino = rawDino as Design
const plane = rawPlane as Design
const picture = async (name: string, face: string) => {
  const { data, info } = await sharp('src/sculpt/examples/' + name + '-' + face + '.jpg')
    .resize(360, 360)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return outline(data, info.width, info.height)!
}
async function shots(id: string) {
  return [await picture(id, 'front'), await picture(id, 'right')] as const
}
describe('Fitting photos locally', () => {
  it('measures the two axes independently of image scale and reports unknown depth', async () => {
    const [a, b] = await shots('dino3')
    expect(measureOutlines(a, b, 114)).toContain('width 92 mm, depth 46 mm')
    expect(measureOutlines(a, undefined, 114)).toContain('Depth unknown')
    expect(measureOutlines(undefined, b, 114)).toBe('')
  })
  it('rejects cropped, blank and disconnected silhouettes', async () => {
    const pixels = new Uint8Array(64 * 64 * 4).fill(255)
    expect(outline(pixels, 64, 64)).toBeUndefined()
    for (let y = 0; y < 40; y++) for (let x = 10; x < 50; x++) pixels[4 * (y * 64 + x)] = 0
    expect(outline(pixels, 64, 64)).toBeUndefined()
    const [a, b] = await shots('dino3')
    a.mask[3 * a.totalWidth + 3] = 1
    expect(oneSubject(a)).toBe(false)
    expect(targets(a, b)).toBeUndefined()
    await expect(buildOutlines(dino, a, b)).rejects.toThrow(/connected/)
  })
  it('makes an isotropic watertight one-color body directly from both silhouettes', async () => {
    const [a, b] = await shots('dino3')
    const m = await buildOutlines(
      { name: 'Test solid', kind: 'custom', size: 90, color: '#087684', accent: '#fedcba' },
      a,
      b,
    )
    expect(m.parts.length).toBe(1)
    expect(Math.max(...m.dimensions)).toBeCloseTo(90, 3)
    expect(validateModel(m).valid).toBe(true)
    expect(exportStl(m).byteLength).toBeGreaterThan(10000)
    expect(match(m, targets(a, b)!).mean).toBeGreaterThan(0.85)
  }, 15000)
  it('stops instead of deleting detached islands in the biplane visual hull', async () => {
    const [a, b] = await shots('plane3')
    await expect(
      buildOutlines({ name: 'Hull', kind: 'custom', size: 130, color: '#087684', accent: '#fedcba' }, a, b),
    ).rejects.toThrow()
  }, 15000)
  it('keeps the original and recommends only an improvement in both dino projections', async () => {
    const t = targets(...(await shots('dino3')))!
    const original = JSON.stringify(dino)
    const m = await buildModel(dino)
    const option = await findFit(m, t)
    expect(option!.after.front).toBeGreaterThan(option!.before.front)
    expect(option!.after.right).toBeGreaterThan(option!.before.right)
    expect(option!.labels).toContain('body')
    expect(JSON.stringify(dino)).toBe(original)
    expect(option!.model.parts).toHaveLength(4)
  }, 15000)
  it('finds a sideways plan from the two silhouettes and turns every color together', async () => {
    const t = targets(...(await shots('plane3')))!
    const m = await buildModel({ ...plane, heading: 1 })
    const option = await findFit(m, t)
    expect(option?.turn).toBe(3)
    expect(option?.model.design.heading).toBe(0)
    expect(option!.after.mean).toBeGreaterThan(option!.before.mean + 0.15)
    expect(validateModel(option!.model).valid).toBe(true)
  }, 15000)
  it('checks the actual weight estimate before suggesting a stand', async () => {
    const m = await buildModel(plane)
    const a = await addBase(m)
    expect(a.before).toBeLessThan(-10)
    expect(a.after).toBeGreaterThan(25)
    expect(a.model.design.sculpt!.forms.at(-1)!.label).toBe('Display base')
    expect(canAddBase(a.model)).toBe(false)
    expect(a.model.dimensions[0]).toBeCloseTo(130)
    expect(m.design.sculpt!.forms.length).toBe(18)
  }, 15000)
})
describe('Local sculpture controls', () => {
  it('can bend a tapered tail and leave all the other handles untouched', () => {
    const after = tweak(dino, 15, { joint: 5, move: [-2, 3, 4], scale: 1.1 })
    const f = after.sculpt!.forms[15],
      a = dino.sculpt!.forms[15]
    if (f.shape !== 'tube' || a.shape !== 'tube') throw Error()
    expect(f.path[5]).toEqual([58, 6, 64, 3.85])
    expect(f.path.slice(0, 5)).toEqual(a.path.slice(0, 5))
    expect(a.path[5]).toEqual([60, 3, 60, 3.5])
  })
  it('preserves ring order and size bounds', () => {
    expect(() => tweak(dino, 4, { joint: 0, move: [0, 0, 12] })).toThrow(/rings/)
    expect(() => tweak(dino, 15, { joint: 6, scale: 0.1 })).toThrow(/size limit/)
    expect(() => tweak(dino, 0, { move: [201, 0, 0] })).toThrow(/middle/)
  })
  it('moves in display coordinates and preserves linked pairs and colors', () => {
    const m = tweak({ ...dino, heading: 1 }, 2, { move: [2, 0, 0], color: 2 })
    expect(m.sculpt!.forms[2]).toMatchObject({ center: [14.5, -17, 91], mirrorX: true, color: 2 })
  })
  it('requires explicit removal, supports copies and keeps a solid', () => {
    const copy = copyDetail(dino, 0)
    expect(copy.sculpt!.forms.length).toBe(17)
    expect(removeDetail(copy, 16)).toEqual(dino)
    expect(() =>
      removeDetail({ ...dino, sculpt: { ...dino.sculpt!, forms: [dino.sculpt!.forms[0]] } }, 0),
    ).toThrow(/one solid/)
  })
})

it('edits one axis at a time and makes a removable cutout', () => {
  const first = tweak(dino, 0, { shape: 'box', axis: 0, scale: 1.1 })
  expect(first.sculpt!.forms[0]).toMatchObject({ shape: 'box', size: [48.4, 38, 40] })
  const second = tweak(first, 0, { shape: 'cylinder', cut: true })
  expect(second.sculpt!.forms[0]).toMatchObject({ shape: 'cylinder', cut: true })
  expect(second.sculpt!.forms[0]).not.toHaveProperty('round')
  expect(() =>
    tweak({ ...dino, sculpt: { ...dino.sculpt!, forms: [dino.sculpt!.forms[0]] } }, 0, { cut: true }),
  ).toThrow(/solid/)
})
describe('single picture with chosen depth', () => {
  const d: Design = { name: 'Rounded', kind: 'custom', size: 90, color: '#087684', accent: '#fedcba' }
  it('needs an explicit depth and never measures hidden sides', async () => {
    const [a, b] = await shots('dino3')
    await expect(buildOutlines(d, a)).rejects.toThrow()
    await expect(buildOutlines(d, a, b, 30)).rejects.toThrow()
    await expect(buildOutlines(d, a, undefined, 99)).rejects.toThrow()
    a.mask[4 * a.totalWidth + 4] = 1
    await expect(buildOutlines(d, a, undefined, 35)).rejects.toThrow()
  })
  it('makes a watertight rounded solid to the chosen depth and preserves the longest size', async () => {
    const a = await picture('dino3', 'front')
    for (const depth of [20, 37, 50]) {
      const m = await buildOutlines(d, a, undefined, depth)
      expect(m.parts.length).toBe(1)
      expect(Math.max(...m.dimensions)).toBeCloseTo(90, 3)
      expect(Math.abs(m.dimensions[1] - (90 * depth) / 100)).toBeLessThan(1.8)
      expect(validateModel(m).valid).toBe(true)
      expect(exportStl(m).byteLength).toBeGreaterThan(10000)
    }
  }, 20000)
})

it('keeps the original through-holes unless filling is selected', async () => {
  const a = await picture('dino3', 'front')
  const original = a.mask.slice()
  const filled = fillInside(a)
  expect(filled.mask.reduce((a, b) => a + b, 0)).toBeGreaterThan(original.reduce((a, b) => a + b, 0))
  expect(filled.mask[0]).toBe(0)
  expect(a.mask.every((n, i) => n === original[i])).toBe(true)
})

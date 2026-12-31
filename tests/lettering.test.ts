import { describe, it, expect, beforeAll } from 'vitest'
import ManifoldModule from 'manifold-3d'
import { letterSolid } from '../src/geometry/lettering'
import { initialEdit } from '../src/remix/edits'
import { editMesh } from '../src/remix/mesh'
import type { PrecisionFeature } from '../src/remix/types'
import { modelSnapshot } from '../src/studio/copy'
import { designs } from '../src/studio/designs'
import { buildModel, exportStl, validateStlRoundtrip, validateModel } from '../src/geometry'
import { section, snap } from '../src/inspect/sections'

let wasm: Awaited<ReturnType<typeof ManifoldModule>>
beforeAll(async () => {
  wasm = await ManifoldModule()
  wasm.setup()
})
const raised: PrecisionFeature = {
  id: 'letters',
  name: 'My name',
  shape: 'lettering',
  operation: 'add',
  text: 'Kaleb 3D!',
  x: 0,
  y: 0,
  z: 4.6,
  width: 42,
  depth: 9,
  height: 1.8,
  target: 1,
  radius: 0,
}
describe('editable lettering', () => {
  it('keeps counters open, rotates and accurately fits the ink instead of the text baseline', () => {
    const tool = letterSolid(wasm, {
      ...raised,
      text: ' O ',
      width: 10,
      depth: 20,
      height: 2,
      angle: 90,
      z: 3,
    })
    try {
      const { min, max } = tool.boundingBox()
      expect(min[0]).toBeCloseTo(-10, 5)
      expect(max[1]).toBeCloseTo(5, 5)
      expect(min[2]).toBeCloseTo(3, 5)
      expect(max[2]).toBeCloseTo(5, 5)
      const slice = tool.slice(4)
      try {
        expect(slice.toPolygons()).toHaveLength(2)
      } finally {
        slice.delete()
      }
    } finally {
      tool.delete()
    }
  })
  it('handles every permitted glyph and rejects invalid, empty and oversized paths', () => {
    for (const text of [
      'ABCDEFGHIJKLMNOPQR',
      'STUVWXYZ',
      'abcdefghijklmnopqr',
      'stuvwxyz',
      '0123456789',
      '.+-!?',
    ]) {
      const m = letterSolid(wasm, { ...raised, text })
      try {
        expect(m.volume()).toBeGreaterThan(0)
        expect(m.status()).toBe('NoError')
      } finally {
        m.delete()
      }
    }
    for (const text of ['', '   ', '🚀', '<svg>', 'x'.repeat(19), 'a\nb']) {
      expect(() => letterSolid(wasm, { ...raised, text })).toThrow()
    }
  })
  it('engraves or raises a name on the actual colored starter without changing its original STL', async () => {
    const original = await buildModel(designs[3])
    const before = exportStl(original)
    const object = modelSnapshot(original)
    const originalBytes = object.parts[0].positions.slice()
    const edit = initialEdit(object, original.dimensions)
    for (const operation of ['add', 'cut'] as const) {
      const model = await editMesh(object, {
        ...edit,
        features: [{ ...raised, operation, z: operation === 'cut' ? 3.6 : 4.6 }],
      })
      expect(validateModel(model).valid).toBe(true)
      expect(model.dimensions[2]).toBeCloseTo(operation === 'cut' ? 5 : 6.4, 1)
      expect(section(model, 2, operation === 'cut' ? 4 : 6)[1].segments.length).toBeGreaterThan(350)
      expect(snap(section(model, 2, 1), 2, 1, -35, 0, 0.5)).toBeDefined()
      validateStlRoundtrip(exportStl(model))
    }
    expect(object.parts[0].positions).toEqual(originalBytes)
    expect(Buffer.compare(before, exportStl(original))).toBe(0)
  })
  it('keeps every starter usable after transfer into the remix worker', async () => {
    for (const d of designs) {
      const m = await buildModel(d)
      const object = modelSnapshot(m)
      const copy = await editMesh(object, initialEdit(object, m.dimensions))
      expect(copy.parts.length).toEqual(m.parts.length)
      copy.dimensions.forEach((n, i) => expect(n).toBeCloseTo(m.dimensions[i], 3))
    }
  }, 30000)
})

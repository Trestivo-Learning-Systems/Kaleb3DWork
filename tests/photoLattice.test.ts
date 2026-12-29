import { describe, expect, it } from 'vitest'
import { buildSculpt } from '../src/geometry/sculpt'
import { exportStl, validateModel } from '../src/geometry'
import { photoWarp, type PhotoLattice } from '../src/geometry/photoLattice'
import type { Design, XYZ } from '../src/contracts'

const frame = { cx: 0, cy: 0, floor: 0, scale: 1 }
function grid(): PhotoLattice {
  return {
    spacing: 10,
    origin: [-40, -40, -40],
    shape: [10, 10, 10],
    fadeMM: 6,
    control: Array.from({ length: 1000 }, (): XYZ => [1, -2, 1]),
  }
}
describe('Offline photo fit', () => {
  it('interpolates in print millimeters and leaves every sole on the bed', () => {
    const p: XYZ = [1, -2, 4]
    const q: XYZ = [1, -2, 7]
    const move = photoWarp(grid(), { ...frame, floor: 4, scale: 2 })
    move(p)
    move(q)
    expect(p[0]).toBeCloseTo(1.5)
    expect(p[1]).toBeCloseTo(-3)
    expect(p[2]).toEqual(4)
    expect(q[2]).toBeCloseTo(7.5)
  })
  it('rejects non-finite, excessive, mismatched, or out of bounds displacements', () => {
    for (const patch of [{ spacing: 0 }, { shape: [10, 10, 9] }, { origin: [NaN, 1, 2] }, { fadeMM: 0 }]) {
      expect(() => photoWarp({ ...grid(), ...patch } as PhotoLattice, frame)).toThrow()
    }
    const g = grid()
    g.control[2] = [3, 3, 3]
    expect(() => photoWarp(g, frame)).toThrow()
    expect(() => photoWarp(grid(), frame)([99, 20, 0])).toThrow()
    expect(() => photoWarp(grid(), { ...frame, scale: 0 })).toThrow()
  })
  it('rebuilds a two-color sculpture before fusion, while keeping its longest dimension and grounded base', async () => {
    const d: Design = {
      name: 'Mushroom',
      kind: 'custom',
      size: 24,
      color: '#775555',
      accent: '#eeeeee',
      sculpt: {
        palette: ['#775555', '#eeeeee', '#ffeeee', '#ddaaaa'],
        forms: [
          { shape: 'cylinder', label: 'Stem', center: [0, 0, 6], size: [12, 12, 13], color: 0 },
          { shape: 'ball', label: 'Cap', center: [0, 0, 15], size: [24, 24, 11], color: 1 },
        ],
      },
    }
    const original = await buildSculpt(d)
    const g = grid()
    g.control = g.control.map((_, i) => [Math.max(0, (i % 10) - 4) * 0.6, 0, 0])
    const result = await buildSculpt(d, { grid: g, frame: original.planFrame! })
    expect(result.parts).toHaveLength(2)
    expect(validateModel(result).valid).toBe(true)
    expect(Math.max(...result.dimensions)).toBeCloseTo(24)
    result.stlSolid!.computeBoundingBox()
    expect(result.stlSolid!.boundingBox!.min.z).toBeCloseTo(0)
    expect(Buffer.from(exportStl(result)).equals(Buffer.from(exportStl(original)))).toBe(false)
    expect(result.design).toEqual(original.design)
  })
})

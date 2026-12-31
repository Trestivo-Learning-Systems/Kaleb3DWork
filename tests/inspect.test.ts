import { BoxGeometry } from 'three'
import { expect, it, describe } from 'vitest'
import { buildModel, type Model } from '../src/geometry'
import { extent, distance, section, snap, type Axis } from '../src/inspect/sections'
import { designs } from '../src/studio/designs'

const cube = (indexed = true): Model => {
  const geometry = new BoxGeometry(20, 30, 40).translate(6, -3, 20)
  return {
    dimensions: [20, 30, 40],
    design: designs[4],
    parts: [{ name: 'box', color: '#aa0000', geometry: indexed ? geometry : geometry.toNonIndexed() }],
    name: 'cube',
    warnings: [],
  }
}
describe('dimension inspector', () => {
  for (const indexed of [true, false]) {
    it(
      'measures cuts with ' + (indexed ? 'indexed' : 'unindexed') + ' vertices in their actual frame',
      () => {
        const m = cube(indexed)
        expect(extent(m)).toEqual({ low: [-4, -18, 0], high: [16, 12, 40], span: [20, 30, 40] })
        for (const axis of [0, 1, 2] as Axis[]) {
          const [{ segments }] = section(m, axis, 4)
          const length = segments.reduce((a, [x, y, s, t]) => a + Math.hypot(x - s, y - t), 0)
          expect(length).toBeCloseTo([140, 120, 100][axis], 6)
        }
        const cut = section(m, 2, 7)
        const a = snap(cut, 2, 7, -3.6, -2, 0.5),
          b = snap(cut, 2, 7, 16, -2, 0.1)
        expect(a).toEqual([-4, -2, 7])
        expect(b).toEqual([16, -2, 7])
        expect(distance(a!, b!)).toBeCloseTo(20, 6)
        expect(snap(cut, 2, 7, 0, 0, 0.1)).toBeUndefined()
      },
    )
  }
  it('skips coplanar diagonals and treats planes as half-open', () => {
    const m = cube()
    expect(section(m, 2, 40)[0].segments).toHaveLength(0)
    expect(section(m, 2, 0)[0].segments).toHaveLength(4)
    expect(section(m, 2, -1)[0].segments).toHaveLength(0)
  })
  it('retains the inner contour of the actual badge hole and reads its diameter', async () => {
    const badge = await buildModel(designs[3])
    const ring = section(badge, 2, 2)
    const p = snap(ring, 2, 2, -35, 0, 0.25)!,
      q = snap(ring, 2, 2, -29, 0, 0.25)!
    expect(distance(p, q)).toBeCloseTo(6, 2)
    expect(snap(ring, 2, 2, -32, 0, 2)).toBeUndefined()
  })
})

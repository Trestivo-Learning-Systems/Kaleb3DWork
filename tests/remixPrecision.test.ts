import { describe, expect, it } from 'vitest'
import { faceAxes, placeDetail, resizeDetail } from '../src/remix/placement'
import { Vector3 } from 'three'
import { editMesh, previewDetail } from '../src/remix/mesh'
import type { ImportedObject, MeshEdit, PrecisionFeature } from '../src/remix/types'

function cube(): ImportedObject {
  const positions = new Float32Array([
    0, 0, 0, 20, 0, 0, 20, 20, 0, 0, 20, 0, 0, 0, 20, 20, 0, 20, 20, 20, 20, 0, 20, 20,
  ])
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6,
    5,
  ])
  return { name: 'Cube', warnings: [], parts: [{ name: 'Body', color: '#2980aa', positions, indices }] }
}
function baseline(object: ImportedObject, features: PrecisionFeature[]): MeshEdit {
  return {
    name: 'Feature cube',
    size: Math.max(...[...object.parts.flatMap((part) => [part.positions[0], part.positions[3]])]) || 20,
    stretch: [1, 1, 1],
    turns: [0, 0, 0],
    mirror: false,
    colors: ['#2980aa'],
    bottomCut: 0,
    base: 0,
    features,
  }
}
const feature = (changes: Partial<PrecisionFeature> = {}): PrecisionFeature => ({
  id: 'boss-1',
  name: 'Top boss',
  operation: 'add',
  shape: 'cylinder',
  x: 0,
  y: 0,
  z: 19,
  width: 4,
  depth: 4,
  height: 3,
  radius: 0.5,
  target: 0,
  ...changes,
})

describe('precision feature stack', () => {
  it('keeps multiple exact additions and cuts as one connected colored mesh', async () => {
    const source = cube()
    const features = [
      feature(),
      feature({
        id: 'slot-2',
        name: 'Slot',
        operation: 'cut',
        shape: 'rounded-box',
        x: 5,
        y: 0,
        z: 0,
        width: 2,
        depth: 8,
        height: 5,
        radius: 0.6,
      }),
    ]
    const model = await editMesh(source, baseline(source, features))
    expect(model.parts).toHaveLength(1)
    expect(model.parts[0].color).toBe('#2980aa')
    expect(model.stlSolid).toBeDefined()
    expect(model.dimensions[2]).toBe(22)
    expect(model.warnings.some((w) => /separate shells/.test(w))).toBe(false)
  })
  it('rejects a raised feature that floats and a cut that misses', async () => {
    const source = cube()
    await expect(editMesh(source, baseline(source, [feature({ z: 24 })]))).rejects.toThrow(/float free/i)
    await expect(editMesh(source, baseline(source, [feature({ operation: 'cut', x: 30 })]))).rejects.toThrow(
      /misses the model/i,
    )
  })
  it('validates feature limits and target parts before boolean work', async () => {
    const source = cube()
    await expect(
      editMesh(
        source,
        baseline(
          source,
          Array.from({ length: 33 }, (_, i) => feature({ id: `f${i}` })),
        ),
      ),
    ).rejects.toThrow(/up to 32/i)
    await expect(editMesh(source, baseline(source, [feature({ target: 4 })]))).rejects.toThrow(
      /missing mesh part/i,
    )
    await expect(editMesh(source, baseline(source, [feature({ width: Number.NaN })]))).rejects.toThrow(
      /finite/i,
    )
  })
  it('joins true extruded lettering and validates text and rotation bounds', async () => {
    const source = cube()
    const letters = feature({
      id: 'letters',
      name: 'Tag',
      shape: 'lettering',
      text: 'A1 +',
      width: 12,
      depth: 5,
      height: 1.5,
      z: 19.7,
      angle: 12,
    })
    const model = await editMesh(source, baseline(source, [letters]))
    expect(model.parts).toHaveLength(1)
    expect(model.stlSolid).toBeDefined()
    await expect(
      editMesh(source, baseline(source, [feature({ shape: 'lettering', text: 'no_<', z: 19.7 })])),
    ).rejects.toThrow(/lettering/i)
    await expect(editMesh(source, baseline(source, [feature({ angle: 361 })]))).rejects.toThrow(/finite/i)
  })
  it('allows a feature to join one existing island without flagging the other islands as loose', async () => {
    const source = cube()
    const original = source.parts[0]
    const positions = new Float32Array([
      ...original.positions,
      ...Array.from(original.positions, (v, i) => v + (i % 3 === 0 ? 30 : 0)),
    ])
    const indices = new Uint32Array([...original.indices, ...Array.from(original.indices, (v) => v + 8)])
    source.parts[0] = { ...original, positions, indices }
    const edit = baseline(source, [feature({ x: -15 })])
    edit.size = 50
    const model = await editMesh(source, edit)
    expect(model.parts).toHaveLength(1)
    expect(model.stlSolid).toBeUndefined()
    expect(model.warnings.some((warning) => /separate shells/.test(warning))).toBe(true)
  })
  it('keeps a negative cavity shell intact while adding a boss to the outside', async () => {
    const source = cube()
    const original = source.parts[0]
    const inner = new Float32Array([
      5, 5, 5, 15, 5, 5, 15, 15, 5, 5, 15, 5, 5, 5, 15, 15, 5, 15, 15, 15, 15, 5, 15, 15,
    ])
    const cavityFaces = new Uint32Array(original.indices)
    for (let i = 0; i < cavityFaces.length; i += 3)
      [cavityFaces[i + 1], cavityFaces[i + 2]] = [cavityFaces[i + 2], cavityFaces[i + 1]]
    source.parts[0] = {
      ...original,
      positions: new Float32Array([...original.positions, ...inner]),
      indices: new Uint32Array([...original.indices, ...Array.from(cavityFaces, (index) => index + 8)]),
    }
    const model = await editMesh(source, baseline(source, [feature({ z: 19.2 })]))
    expect(model.parts).toHaveLength(1)
    expect(model.stlSolid).toBeDefined()
  })
  it('rejects a new raised feature that overlaps another color or begins under the plate', async () => {
    const source = cube()
    const indices = source.parts[0].indices
    const x0 = 20,
      x1 = 24,
      y0 = 8,
      y1 = 12,
      z0 = 18,
      z1 = 22
    const positions = new Float32Array([
      x0,
      y0,
      z0,
      x1,
      y0,
      z0,
      x1,
      y1,
      z0,
      x0,
      y1,
      z0,
      x0,
      y0,
      z1,
      x1,
      y0,
      z1,
      x1,
      y1,
      z1,
      x0,
      y1,
      z1,
    ])
    const second = { name: 'Red cap', color: '#ff0000', positions, indices: indices.slice() }
    source.parts.push(second)
    const colorsEdit = baseline(source, [feature({ x: 9, y: 0, z: 19, width: 4 })])
    colorsEdit.size = 24
    colorsEdit.colors = ['#2980aa', '#ff0000']
    await expect(editMesh(source, colorsEdit)).rejects.toThrow(/overlap another color/i)
    await expect(editMesh(cube(), baseline(cube(), [feature({ z: -0.1 })]))).rejects.toThrow(
      /below the build plate/i,
    )
  })
})

describe('face aligned details', () => {
  it('keeps upright lettering visible and unmirrored on four walls and the top', () => {
    for (const n of [
      [0, -1, 0],
      [0, 1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
    ] as [number, number, number][]) {
      const frame = faceAxes(n)
      expect(frame.determinant()).toBeCloseTo(1)
      expect(new Vector3(0, 0, 1).applyMatrix4(frame).toArray()).toEqual(n)
      expect(new Vector3(0, 1, 0).applyMatrix4(frame).toArray()).toEqual(n[2] ? [0, 1, 0] : [0, 0, 1])
    }
    expect(faceAxes([0.6, 0, 0.8]).determinant()).toBeCloseTo(1)
  })
  it('uses the same aligned geometry for the ghost and real two-color tool', async () => {
    const source = cube()
    const mark = placeDetail(
      feature({ shape: 'lettering', color: '#ee0044', text: 'K3D', width: 14, depth: 6, height: 1.5 }),
      [0, -10, 10],
      [0, -1, 0],
      0,
    )
    const ghost = await previewDetail(mark)
    ghost.computeBoundingBox()
    expect(ghost.boundingBox!.min.y).toBeCloseTo(-11.3)
    expect(ghost.boundingBox!.min.z).toBeCloseTo(7)
    expect(ghost.boundingBox!.max.z).toBeCloseTo(13)
    const mesh = await editMesh(source, baseline(source, [mark]))
    expect(mesh.parts).toHaveLength(2)
    expect(mesh.stlSolid).toBeDefined()
    expect(mesh.dimensions[1]).toBeCloseTo(21.3)
    expect(mesh.dimensions[2]).toBeCloseTo(20)
    const etched = resizeDetail(mark, { operation: 'cut' })
    expect(etched.y).toBeCloseTo(-8.7)
    const deep = resizeDetail(etched, { height: 3 })
    expect(deep.y).toBeCloseTo(-7.2)
    const refill = resizeDetail(resizeDetail(etched, { height: NaN }), { height: 3 })
    expect(refill).toEqual(deep)
    const cut = await editMesh(source, baseline(source, [deep]))
    expect(cut.parts).toHaveLength(1)
    expect(cut.dimensions).toEqual([20, 20, 20])
    expect(cut.stlSolid!.index!.count).toBeGreaterThan(300)
  })
  it('rejects under-bed side details and corrupt saved face directions', async () => {
    const source = cube()
    const boss = placeDetail(feature(), [10, 0, 0.5], [1, 0, 0], 0)
    await expect(editMesh(source, baseline(source, [boss]))).rejects.toThrow(/below the build plate/)
    for (const normal of [[0, 0, 0], [0, 3, 0], [0, 0, NaN], [1, 0], null]) {
      await expect(
        editMesh(source, baseline(source, [feature({ normal: normal as [number, number, number] })])),
      ).rejects.toThrow(/face/)
    }
  })
  it('makes a through-bore from a side even after mirroring', async () => {
    const source = cube()
    const bore = placeDetail(feature({ height: 21, operation: 'cut' }), [10, 0, 10], [1, 0, 0], 0)
    const out = await editMesh(source, { ...baseline(source, [bore]), mirror: true })
    expect(out.dimensions).toEqual([20, 20, 20])
    expect(out.stlSolid!.index!.count).toBeGreaterThan(300)
  })
})

import { Vector3 } from 'three'
import { it, expect, describe } from 'vitest'
import { exampleStamp, stampPaths, resolution as n } from '../src/geometry/stamp'
import { buildModel, validateStlRoundtrip, exportStl, validateModel } from '../src/geometry'
import { modelSnapshot } from '../src/studio/copy'
import { designs } from '../src/studio/designs'
import { editMesh } from '../src/remix/mesh'
import { initialEdit } from '../src/remix/edits'
import type { PrecisionFeature } from '../src/remix/types'
import { measureMesh } from '../src/analysis'
import { printerProject } from '../src/ad5x'
import { unzipSync, strFromU8 } from 'fflate'
import { stock } from '../src/print/profiles'
const raster = (ink: (x: number, y: number) => boolean) =>
  Array.from({ length: n * n }, (_, i) => (ink(i % n, Math.floor(i / n)) ? '1' : '0')).join('')
const ring = raster((x, y) => {
  const d = Math.hypot(x - 31.5, y - 31.5)
  return d < 30 && d > 16
})
const feature: PrecisionFeature = {
  shape: 'stamp',
  operation: 'add',
  name: 'Paw',
  mask: exampleStamp('Paw'),
  id: 'one',
  width: 25,
  depth: 25,
  height: 2.5,
  angle: 18,
  z: 23.5,
  x: 0,
  y: 0,
  radius: 0,
  target: 0,
  color: '#ff0088',
}
describe('local drawing stamps', () => {
  it('preserves holes, handles border pixels and separates diagonal contacts', () => {
    const paths = stampPaths(ring)
    const area = paths.map((p) =>
      p.reduce((sum, [x, y], i) => sum + x * p[(i + 1) % p.length][1] - y * p[(i + 1) % p.length][0], 0),
    )
    expect(area).toHaveLength(2)
    expect(area[0] * area[1]).toBeLessThan(0)
    expect(stampPaths(raster((x, y) => x === y && x <= 2))).toHaveLength(3)
    expect(stampPaths('1'.repeat(n * n))).toHaveLength(1)
    expect(stampPaths(exampleStamp('Paw'))).toHaveLength(5)
    expect(stampPaths(exampleStamp('Heart'))).toHaveLength(1)
  })
  it('rejects damaged, empty and overcomplex artwork', () => {
    for (const invalid of [
      '0'.repeat(n * n),
      '1'.repeat(n * n + 2),
      'bad',
      'x'.repeat(n * n),
      raster((x, y) => (x + y) % 2 === 0),
    ])
      expect(() => stampPaths(invalid)).toThrow()
  })
  it('slices the visible ink into a second non-overlapping filament and fuses it for STL', async () => {
    const m = await buildModel(designs[4]),
      object = modelSnapshot(m),
      base = initialEdit(object, m.dimensions)
    const colored = await editMesh(object, { ...base, features: [feature] })
    const mono = await editMesh(object, { ...base, features: [{ ...feature, color: undefined }] })
    expect(colored.parts).toHaveLength(2)
    expect(colored.parts[1].color).toBe('#ff0088')
    expect(validateModel(colored).valid).toBe(true)
    expect(measureMesh(colored).volume).toBeCloseTo(measureMesh(mono).volume, 3)
    // Individual ink islands sit on the base. Only the fused export should
    // be a single positive shell, so integrate the material volumes directly.
    const volumes = colored.parts.map(({ geometry: g }) => {
      const pos = g.getAttribute('position'),
        ids = g.index!
      const point = (i: number) => new Vector3().fromBufferAttribute(pos, ids.getX(i))
      let sum = 0
      for (let i = 0; i < ids.count; i += 3) sum += point(i).dot(point(i + 1).cross(point(i + 2))) / 6
      return sum
    })
    expect(volumes[0]).toBeCloseTo(measureMesh(m).volume, 2)
    expect(volumes[0] + volumes[1]).toBeCloseTo(measureMesh(mono).volume, 2)
    const zip = unzipSync(printerProject(colored, stock))
    const config = JSON.parse(strFromU8(zip['Metadata/project_settings.config']))
    expect(config.filament_colour.map((s: string) => s.toLowerCase())).toContain('#ff0088')
    validateStlRoundtrip(exportStl(colored))
    const cut = await editMesh(object, {
      ...base,
      features: [{ ...feature, operation: 'cut', mask: ring, z: 22 }],
    })
    expect(cut.parts).toHaveLength(1)
    expect(measureMesh(cut).volume).toBeLessThan(measureMesh(m).volume)
    validateStlRoundtrip(exportStl(cut))
  })
  it('refuses color overflow before cutting, and rejects ambiguous history', async () => {
    const m = await buildModel(designs[4]),
      object = modelSnapshot(m),
      base = initialEdit(object, m.dimensions)
    await expect(editMesh(object, { ...base, features: [feature, feature] })).rejects.toThrow(/same ID/)
    const features = ['#ffffff', '#222222', '#345678', '#ff0000'].map((color, i) => ({
      ...feature,
      color,
      id: String(i),
    }))
    await expect(editMesh(object, { ...base, features })).rejects.toThrow(/fifth color/)
  })
})

import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildModel, validateModel } from '../src/geometry'
import { export3mf, exportStl } from '../src/geometry'
import { unzipSync } from 'fflate'
import type { Design, SculptForm } from '../src/contracts'

const palette: [string, string, string, string] = ['#23a99b', '#ff9b38', '#102d47', '#c2ffe5']
function design(forms: SculptForm[], size = 100): Design {
  return {
    kind: 'custom',
    name: 'Sculpt Test',
    size,
    color: palette[0],
    accent: palette[1],
    detail: 50,
    sculpt: { forms, palette },
  }
}
function volume(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position'),
    index = geometry.index!
  let total = 0
  for (let i = 0; i < index.count; i += 3) {
    const a = new THREE.Vector3(
      position.getX(index.getX(i)),
      position.getY(index.getX(i)),
      position.getZ(index.getX(i)),
    )
    const b = new THREE.Vector3(
      position.getX(index.getX(i + 1)),
      position.getY(index.getX(i + 1)),
      position.getZ(index.getX(i + 1)),
    )
    const c = new THREE.Vector3(
      position.getX(index.getX(i + 2)),
      position.getY(index.getX(i + 2)),
      position.getZ(index.getX(i + 2)),
    )
    total += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6
  }
  return total
}

describe('photo sculpture geometry', () => {
  it('fuses a labeled, multicolor toy with mirrored articulated arms and an uneven loft', async () => {
    const model = await buildModel(
      design([
        {
          shape: 'loft',
          label: 'body',
          color: 0,
          sections: [
            [0, 0, 0, 12, 9],
            [12, 0, 0, 13, 9],
            [24, 0, 0, 10, 8],
            [30, 0, 0, 8, 7],
          ],
        },
        { shape: 'box', label: 'head', color: 0, center: [0, 0, 37], size: [26, 20, 20], round: 4 },
        { shape: 'box', label: 'visor', color: 2, center: [0, -10, 38], size: [20, 2, 9], round: 1 },
        {
          shape: 'tube',
          label: 'left arm',
          color: 1,
          mirrorX: true,
          path: [
            [-11, 0, 25, 3],
            [-17, 0, 20, 2.5],
            [-19, -1, 13, 2.2],
          ],
        },
        { shape: 'ball', label: 'left eye', color: 3, mirrorX: true, center: [-5, -11, 40], size: [3, 4, 4] },
        {
          shape: 'box',
          label: 'left foot',
          color: 2,
          mirrorX: true,
          center: [-8, 0, 3],
          size: [14, 16, 6],
          round: 2,
        },
      ]),
    )
    expect(validateModel(model).valid).toBe(true)
    expect(model.parts.length).toBeGreaterThanOrEqual(3)
    expect(new Set(model.parts.map((part) => part.color.toLowerCase())).size).toBe(4)
    expect(Math.max(...model.dimensions)).toBeCloseTo(100, 3)
    expect(model.stlSolid).toBeDefined()
    expect(volume(model.stlSolid!)).toBeGreaterThan(0)
    expect(exportStl(model).length).toBeGreaterThan(84)
    const packageXml = new TextDecoder().decode(unzipSync(export3mf(model))['3D/3dmodel.model'])
    expect(packageXml.match(/<build><item/g)).toHaveLength(1)
  })

  it('fuses a variable-radius polyline with distinct bends and mirrored copy', async () => {
    const model = await buildModel(
      design([
        { shape: 'box', label: 'base', color: 0, center: [0, 0, 7], size: [30, 25, 14], round: 3 },
        {
          shape: 'tube',
          label: 'curved handle',
          color: 1,
          mirrorX: true,
          path: [
            [-10, 0, 9, 2.8],
            [-17, 0, 17, 2],
            [-10, 0, 27, 2.5],
            [-4, 2, 35, 1.8],
          ],
        },
      ]),
    )
    expect(validateModel(model).valid).toBe(true)
    const bounds = new THREE.Box3().setFromBufferAttribute(
      model.stlSolid!.getAttribute('position') as THREE.BufferAttribute,
    )
    expect(Math.abs(bounds.min.x + bounds.max.x)).toBeLessThan(0.01)
    expect(model.dimensions[2]).toBeGreaterThan(model.dimensions[0] * 0.5)
  })

  it('subtracts a genuine through-hole and clips all positive geometry flat to Z=0', async () => {
    const base: SculptForm = {
      shape: 'loft',
      label: 'base shell',
      color: 0,
      sections: [
        [-8, 0, 0, 14, 12],
        [10, 0, 0, 15, 12],
        [30, 0, 0, 11, 9],
      ],
    }
    const noHole = await buildModel(design([base]))
    const withHole = await buildModel(
      design([
        base,
        { shape: 'cylinder', label: 'axle bore', color: 3, cut: true, center: [0, 0, 12], size: [5, 5, 50] },
      ]),
    )
    expect(volume(withHole.stlSolid!)).toBeLessThan(volume(noHole.stlSolid!))
    const bounds = new THREE.Box3().setFromBufferAttribute(
      withHole.stlSolid!.getAttribute('position') as THREE.BufferAttribute,
    )
    expect(bounds.min.z).toBeGreaterThanOrEqual(-0.0001)
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 60), new THREE.Vector3(0, 0, -1))
    const mesh = new THREE.Mesh(withHole.stlSolid!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const holeIntersections = ray.intersectObject(mesh)
    expect(holeIntersections).toHaveLength(0)
  })

  it('rejects non-intersecting cutters and detached named positive forms', async () => {
    const form: SculptForm = {
      shape: 'box',
      label: 'main base',
      color: 0,
      center: [0, 0, 5],
      size: [16, 16, 10],
    }
    await expect(
      buildModel(
        design([
          form,
          {
            shape: 'cylinder',
            label: 'missed bore',
            color: 1,
            cut: true,
            center: [25, 0, 5],
            size: [3, 3, 12],
          },
        ]),
      ),
    ).rejects.toThrow(/Cut form “missed bore” does not cross/)
    await expect(
      buildModel(
        design([
          form,
          { shape: 'box', label: 'loose antenna', color: 1, center: [35, 0, 5], size: [10, 10, 10] },
        ]),
      ),
    ).rejects.toThrow(/detached positive solids.*main base.*loose antenna/)
  })

  it('gives higher palette indices ownership of overlapping material', async () => {
    const model = await buildModel(
      design([
        { shape: 'box', label: 'base color', color: 0, center: [0, 0, 10], size: [20, 20, 20] },
        { shape: 'box', label: 'priority color', color: 3, center: [0, 0, 10], size: [20, 20, 20] },
      ]),
    )
    expect(model.parts).toHaveLength(1)
    expect(model.parts[0].color.toLowerCase()).toBe(palette[3])
  })

  it('uses elliptical ball diameters, rejects invalid loft order, and enforces one millimeter features', async () => {
    const ellipsoid = await buildModel(
      design([{ shape: 'ball', label: 'oval gem', color: 0, center: [0, 0, 12], size: [24, 12, 8] }]),
    )
    expect(ellipsoid.dimensions[0]).toBeGreaterThan(ellipsoid.dimensions[1])
    await expect(
      buildModel(
        design([
          {
            shape: 'loft',
            label: 'backwards sections',
            color: 0,
            sections: [
              [0, 0, 0, 6, 6],
              [0, 0, 0, 4, 4],
            ],
          },
        ]),
      ),
    ).rejects.toThrow(/strictly increasing Z/)
    await expect(
      buildModel(
        design(
          [
            { shape: 'box', label: 'large frame', color: 0, center: [0, 0, 20], size: [180, 180, 40] },
            { shape: 'ball', label: 'tiny button', color: 1, center: [0, 0, 20], size: [1, 1, 1] },
          ],
          20,
        ),
      ),
    ).rejects.toThrow(/feature under 1 mm/)
  })
})

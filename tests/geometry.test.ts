import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import * as THREE from 'three'
import { buildModel, defaultDesign, export3mf, exportStl, validateModel } from '../src/geometry'

describe('printable model recipes', () => {
  it('builds every starter and custom design as one positive fused body', async () => {
    for (const kind of ['robot', 'rocket', 'tag', 'top', 'vase', 'tray', 'custom'] as const) {
      const model = await buildModel(defaultDesign(kind))
      expect(validateModel(model).valid, kind).toBe(true)
      expect(model.stlSolid, kind).toBeDefined()
      expect(
        model.dimensions.every((v) => Number.isFinite(v) && v > 0 && v <= 180),
        kind,
      ).toBe(true)
      const stl = exportStl(model)
      expect(stl.length).toBeGreaterThan(84)
      expect(new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true)).toBeGreaterThan(0)
    }
  }, 30_000)

  it('keeps the hero four-color and exports one grouped 3MF assembly', async () => {
    const model = await buildModel(defaultDesign('robot'))
    expect(new Set(model.parts.map((p) => p.color.toLowerCase())).size).toBeLessThanOrEqual(4)
    const files = unzipSync(export3mf(model)),
      xml = new TextDecoder().decode(files['3D/3dmodel.model'])
    expect(xml).toContain('<components>')
    expect(xml.match(/<build><item/g)).toHaveLength(1)
    expect(xml).toContain('displaycolor=')
    expect(xml).toContain('unit="millimeter"')
  })

  it('keeps tag flat, tray open-height, vase vertical, and custom primitives Z-up', async () => {
    const tag = await buildModel(defaultDesign('tag'))
    expect(tag.dimensions[2]).toBeLessThan(5.1)
    expect(tag.parts.flatMap((p) => p.name).join(' ')).toContain('keyring')
    const tray = await buildModel(defaultDesign('tray'))
    expect(tray.dimensions[1]).toBeGreaterThan(40)
    expect(tray.dimensions[2]).toBeGreaterThan(12)
    expect(tray.dimensions[2]).toBeLessThan(18)
    const vase = await buildModel(defaultDesign('vase'))
    expect(vase.dimensions[2]).toBeGreaterThan(vase.dimensions[0])
    const vessel = new THREE.Mesh(vase.stlSolid!, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const cavityRay = new THREE.Raycaster(new THREE.Vector3(0, 0, 200), new THREE.Vector3(0, 0, -1))
    const firstHit = cavityRay.intersectObject(vessel)[0]
    expect(firstHit, 'axial ray should meet the cavity floor, with no top lid').toBeDefined()
    expect(firstHit.point.z).toBeLessThan(vase.dimensions[2] * 0.4)
    const cylinder = defaultDesign('custom')
    cylinder.parts = [{ shape: 'cylinder', size: [18, 18, 30], center: [0, 0, 15], color: 0 }]
    const custom = await buildModel(cylinder)
    expect(custom.dimensions[2]).toBeGreaterThan(custom.dimensions[0])
  })

  it('uses bounded and meaningful strength/detail settings', async () => {
    const thin = defaultDesign('rocket'),
      thick = defaultDesign('rocket')
    thin.detail = 0
    thick.detail = 100
    const a = await buildModel(thin),
      b = await buildModel(thick)
    expect(exportStl(a).length).not.toBe(exportStl(b).length)
    const invalid = defaultDesign('custom')
    invalid.parts = [{ shape: 'box', size: [181, 20, 20], center: [0, 0, 10], color: 0 }]
    await expect(buildModel(invalid)).rejects.toThrow(/Invalid custom primitive/)
  })

  it('checks representative sizes and every robot detail threshold', async () => {
    for (const kind of ['robot', 'rocket', 'tag', 'top', 'vase', 'tray', 'custom'] as const) {
      for (const size of [45, 60, 85, 100, 120]) {
        const design = defaultDesign(kind)
        design.size = size
        const model = await buildModel(design)
        expect(validateModel(model).valid, `${kind} at ${size} mm`).toBe(true)
        expect(
          model.dimensions.every((v) => v <= 180),
          `${kind} at ${size} mm bounds`,
        ).toBe(true)
        expect(model.design.size).toBeGreaterThanOrEqual(size)
      }
    }
    for (const detail of [0, 20, 55, 80, 90, 100]) {
      const design = defaultDesign('robot')
      design.detail = detail
      const model = await buildModel(design)
      expect(validateModel(model).valid, `robot detail ${detail}`).toBe(true)
      expect(exportStl(model).length).toBeGreaterThan(84)
    }
  }, 60_000)
})

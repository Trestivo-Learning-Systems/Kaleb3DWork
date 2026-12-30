import { describe, expect, it } from 'vitest'
import { BoxGeometry, BufferGeometry, BufferAttribute } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { unzipSync, strFromU8 } from 'fflate'
import { ad5xProject } from '../src/ad5x'
import { buildModel, defaultDesign, exportStl, validateStlRoundtrip } from '../src/geometry'
import { printPose, finTrial, trialStl, trialAllowed, finCoupon } from '../src/print/fins'
import { stock } from '../src/print/profiles'
import { pack, unpack } from '../src/remix/transport'
import { readFile } from '../src/remix/readFile'

describe('Removable support fins', () => {
  it.each([0.2, 0.25, 0.4, 0.6])(
    'forms a checked single print copy at %s mm while retaining the original',
    async (nozzle) => {
      const model = await finCoupon()
      const prior = exportStl(model)
      const result = await finTrial(model.stlSolid!, 'flat', { ...stock, nozzle })
      expect(trialAllowed(result)).toBe(true)
      expect(result.size.wall).toBeCloseTo(2.1 * nozzle)
      expect(result.withFins!.footprint).toBeCloseTo(
        result.bare.footprint + result.fins.reduce((s, f) => s + f.pad.dx * f.pad.dy, 0),
        2,
      )
      for (const f of result.fins) {
        expect(f.teeth.length).toBeGreaterThanOrEqual(2)
        for (const t of f.teeth) {
          expect(t.z).toBeCloseTo(17, 3)
          expect(t.z - f.height).toBeGreaterThan(nozzle)
          expect(t.x).toBeGreaterThan(-4)
        }
      }
      expect(result.finished).toEqual(result.bare)
      validateStlRoundtrip(trialStl(result))
      expect(exportStl(model)).toEqual(prior)
      expect(exportStl(unpack(pack(result.model)))).toEqual(trialStl(result))
    },
  )
  it('keeps the same finished balance through a tilt, independently of the print footprint', async () => {
    const model = await finCoupon()
    const flat = await finTrial(model.stlSolid!, 'flat', stock)
    const tilt = await finTrial(model.stlSolid!, 'left', stock)
    expect(flat.finished).toEqual(tilt.finished)
    expect(tilt.bare.margin).toBeLessThan(0)
    expect(tilt.withFins!.margin).toBeGreaterThan(0)
    expect(flat.fins).toHaveLength(2)
    expect(flat.fins.flatMap((f) => f.teeth)).toHaveLength(6)
    const project = unzipSync(ad5xProject(tilt.model, true))
    const settings = JSON.parse(strFromU8(project['Metadata/project_settings.config']))
    expect(settings.enable_support).toBe('1')
    expect(settings.filament_colour).toHaveLength(1)
    expect(settings.nozzle_diameter).toEqual(['0.4'])
    expect(strFromU8(project['Metadata/model_settings.config'])).toContain(
      'face_count="' + tilt.model.stlSolid!.index!.count / 3 + '"',
    )
  })
  it('avoids enclosed cavities and flat backs and preserves negative cavity shells', async () => {
    const box = new BoxGeometry(30, 30, 30),
      hole = new BoxGeometry(22, 22, 22)
    const ix = hole.index!.array
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]
    const both = mergeGeometries([box, hole])
    const result = await finTrial(both, 'flat', stock)
    expect(result.fins).toEqual([])
    expect(result.model.stlSolid!.index!.count).toBe(72)
    expect(() => trialStl(result)).toThrow()
  })
  it('does not use temporary feet to rescue an unstable original', async () => {
    const m = await buildModel({
      ...defaultDesign('custom'),
      size: 32,
      parts: [
        { shape: 'box', size: [10, 16, 20], center: [-11, 0, 10], color: 0 },
        { shape: 'box', size: [32, 16, 4], center: [0, 0, 19], color: 0 },
      ],
    })
    const r = await finTrial(m.stlSolid!, 'flat', stock)
    expect(r.finished.margin).toBeLessThan(0)
    expect(r.withFins!.margin).toBeGreaterThan(0)
    expect(trialAllowed({ ...r, withFins: { ...r.withFins!, margin: -1 } })).toBe(false)
  })
  it('rejects detached parts, invalid poses, unsupported nozzle and obstructions from another level', async () => {
    const box = new BoxGeometry(12, 12, 12)
    const bad = mergeGeometries([box, box.clone().translate(0, 0, 25)])
    await expect(finTrial(bad, 'flat', stock)).rejects.toThrow(/positive solid/)
    expect(() => printPose(box, 'diagonal' as 'left')).toThrow()
    await expect(finTrial(box, 'flat', { ...stock, nozzle: NaN })).rejects.toThrow()
    const model = await buildModel({
      ...defaultDesign('custom'),
      size: 32,
      parts: [
        { shape: 'box', size: [10, 16, 20], center: [-11, 0, 10], color: 0 },
        { shape: 'box', size: [32, 16, 4], center: [0, 0, 19], color: 0 },
        { shape: 'box', size: [32, 16, 4], center: [0, 0, 2], color: 0 },
      ],
    })
    expect((await finTrial(model.stlSolid!, 'flat', stock)).fins).toEqual([])
  })
  it('respects printer limits including fin feet on round plates', async () => {
    const g = (await finCoupon()).stlSolid!
    await expect(finTrial(g, 'left', { ...stock, height: 20 })).rejects.toThrow(/outside/)
    const r = await finTrial(g, 'flat', { ...stock, width: 36, depth: 36, shape: 'circle' })
    for (const { pad: p } of r.fins)
      expect(Math.hypot(2 * Math.abs(p.x) + p.dx, 2 * Math.abs(p.y) + p.dy)).toBeLessThanOrEqual(36)
    const src = await readFile({ name: 'demo.stl', data: exportStl(printPose(g, 'flat')) })
    if (!('objects' in src)) throw Error()
    const { positions, indices } = src.objects[0].parts[0]
    const imported = new BufferGeometry()
    imported.setAttribute('position', new BufferAttribute(positions, 3))
    imported.setIndex(new BufferAttribute(indices, 1))
    const replay = await finTrial(imported, 'flat', stock)
    expect(replay.fins).toEqual((await finTrial(g, 'flat', stock)).fins)
  })
})

import { describe, it, expect } from 'vitest'
import { tileDesign, tileFromPixels, samplingSize } from '../src/geometry/tile'
import { measureMesh } from '../src/analysis'
import { safeDesign } from '../desktop/ai'
import { starter } from '../src/concept'
import { ad5xProject } from '../src/ad5x'
import { unzipSync, strFromU8 } from 'fflate'
describe('opt-in local picture tile', () => {
  it('preserves full-frame aspect, top edge, dark-to-high direction and closed exterior', () => {
    const width = 1200,
      height = 600
    const [w, h] = samplingSize(width, height, tileDesign.size)
    const rgba = new Uint8Array(w * h * 4).fill(255)
    rgba.fill(0, 0, 3)
    const model = tileFromPixels(tileDesign, { width, height, rgba })
    expect(model.dimensions).toEqual([80, 40, 4.4])
    const pos = model.stlSolid!.getAttribute('position')
    expect(pos.getX(0)).toBe(-40)
    expect(pos.getY(0)).toBe(20)
    expect(pos.getZ(0)).toBeCloseTo(4.4)
    expect(pos.getZ(1)).toBe(2)
    expect(pos.getZ(w * h)).toBe(0)
    const stats = measureMesh(model)
    expect(stats.volume).toBeGreaterThan(6400)
    expect(stats.volume).toBeLessThan(6401)
    expect(stats.footprint).toBeCloseTo(3200)
    const project = unzipSync(ad5xProject(model))
    const profile = JSON.parse(strFromU8(project['Metadata/project_settings.config']))
    expect(profile.enable_support).toBe('0')
    expect(profile.filament_colour).toEqual(['#21B8AA'])
  })
  it('rejects featureless images, invalid ratios and remote tile instructions', () => {
    const [w, h] = samplingSize(300, 300, 80)
    expect(() =>
      tileFromPixels(tileDesign, { width: 300, height: 300, rgba: new Uint8Array(w * h * 4) }),
    ).toThrow(/darker/)
    expect(() => samplingSize(1000, 10, 80)).toThrow()
    expect(safeDesign(tileDesign, starter('robot'))).toBeUndefined()
  })
})

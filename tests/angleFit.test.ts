import { describe, expect, it } from 'vitest'
import { BoxGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { defaultDesign, type Model } from '../src/geometry'
import { fitAngleCamera } from '../src/sculpt/angleFit'
import { overlap, perspective, registerPhotos, type Camera } from '../src/sculpt/registration'

function model(detail = 1): Model {
  const steps = [detail, detail, detail] as const
  const geometry = mergeGeometries([
    new BoxGeometry(54, 65, 12, ...steps).translate(0, 0, 6),
    new BoxGeometry(20, 26, 41, ...steps).translate(-17, -16, 32.5),
    new BoxGeometry(33, 26, 24, ...steps).translate(10, 19, 24),
    new BoxGeometry(18, 12, 10, ...steps).translate(-17, 14, 58),
  ])
  return {
    name: 'Asymmetric steps',
    parts: [],
    stlSolid: geometry,
    dimensions: [54, 65, 63],
    warnings: [],
    design: defaultDesign('robot'),
  }
}

const seed: Camera = { azimuth: 24, elevation: 8, distance: 6 }

describe('Angled camera fit', () => {
  it.each([1, 15])('improves full-mesh overlap on an asymmetric target, detail %d', (detail) => {
    const shape = model(detail)
    const reference = { azimuth: 40, elevation: 19, distance: 3 }
    const mask = perspective(shape, reference)
    const pixels = mask.slice()
    const before = overlap(mask, perspective(shape, seed))
    const positions = shape.stlSolid!.getAttribute('position').array
    const indices = shape.stlSolid!.index!.array
    const previousPositions = positions.slice()
    const previousIndices = indices.slice()

    const fitted = fitAngleCamera(shape, { mask }, Object.freeze({ ...seed }))
    const after = overlap(mask, perspective(shape, fitted))
    expect(after).toBeGreaterThan(before + 0.04)
    expect(after).toBeGreaterThan(0.94)
    expect(Math.abs(fitted.azimuth - seed.azimuth)).toBeLessThanOrEqual(24)
    expect(Math.abs(fitted.elevation - seed.elevation)).toBeLessThanOrEqual(16)
    expect(fitted.distance).toBeGreaterThanOrEqual(2.4)
    expect(fitted.distance).toBeLessThanOrEqual(seed.distance * 1.4)
    expect(shape.stlSolid!.getAttribute('position').array).toBe(positions)
    expect(positions).toEqual(previousPositions)
    expect(indices).toEqual(previousIndices)
    expect(mask).toEqual(pixels)
  })

  it('preserves the seed on an exact, unusable or implausible target', () => {
    const shape = model()
    const mask = perspective(shape, seed)
    expect(fitAngleCamera(shape, { mask }, seed)).toBe(seed)
    expect(fitAngleCamera(shape, { mask: new Uint8Array(mask.length) }, seed)).toBe(seed)
    expect(fitAngleCamera(shape, { mask: new Uint8Array(4) }, seed)).toBe(seed)
    const farCamera = { ...seed, azimuth: 173, elevation: 44 }
    const opposite = perspective(shape, farCamera)
    const result = fitAngleCamera(shape, { mask: opposite }, seed)
    expect(Math.abs(result.azimuth - seed.azimuth)).toBeLessThanOrEqual(24)
    expect(Math.abs(result.elevation - seed.elevation)).toBeLessThanOrEqual(16)
    const invalid = { ...seed, elevation: -30 }
    expect(fitAngleCamera(shape, { mask }, invalid)).toBe(invalid)
  })

  it('refines the angled main camera from its coarse seed and keeps the side camera', () => {
    const shape = model()
    const front = { mask: perspective(shape, { azimuth: 40, elevation: 19, distance: 3 }) }
    const sideSeed = { azimuth: 90, elevation: 16, distance: 6 }
    const right = { mask: perspective(shape, sideSeed) }
    const coarseWithSide = { azimuth: 38, elevation: 16, distance: 6 }
    const coarseMainOnly = { azimuth: 38, elevation: 26, distance: 6 }
    const withSide = registerPhotos(shape, 'angle', front, right)!
    const mainOnly = registerPhotos(shape, 'angle', front)!
    expect(withSide.cameras[1]).toEqual(sideSeed)
    expect(withSide.cameras[0]).toEqual(fitAngleCamera(shape, front, coarseWithSide))
    expect(mainOnly.cameras[0]).toEqual(fitAngleCamera(shape, front, coarseMainOnly))
    const fit = (camera: Camera) => overlap(front.mask, perspective(shape, camera))
    expect(fit(withSide.cameras[0])).toBeGreaterThan(fit(coarseWithSide) + 0.04)
    expect(fit(mainOnly.cameras[0])).toBeGreaterThan(fit(coarseMainOnly) + 0.04)
  })

  it('keeps the original straight-on cameras', () => {
    const shape = model()
    const front = { azimuth: 0, elevation: 8, distance: 6 }
    const right = { azimuth: 90, elevation: 8, distance: 6 }
    const registered = registerPhotos(
      shape,
      'front',
      { mask: perspective(shape, front) },
      { mask: perspective(shape, right) },
    )
    expect(registered?.cameras).toEqual([front, right])
  })
})

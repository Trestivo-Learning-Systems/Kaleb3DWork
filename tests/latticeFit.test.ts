import { beforeAll, describe, expect, it } from 'vitest'
import { decodeSculpt } from '../desktop/ai/sculpt'
import { buildModel, type Model } from '../src/geometry'
import { photoWarp, type PhotoLattice } from '../src/geometry/photoLattice'
import { betterWeakestView, needsAnotherFit } from '../src/sculpt/refineSurface'
import { fitPhotoLattice } from '../src/sculpt/latticeFit'
import { compareMesh, perspective, type Camera, type Registration } from '../src/sculpt/registration'
import type { XYZ } from '../src/contracts'

let model: Model
const cameras: Camera[] = [
  { azimuth: 8, elevation: 10, distance: 6 },
  { azimuth: 90, elevation: 13, distance: 6 },
  { azimuth: 146, elevation: 19, distance: 6 },
]
const stop = () => {}

function shape(move: (p: XYZ) => void) {
  const g = model.stlSolid!.clone(),
    positions = g.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    const p: XYZ = [positions.getX(i), positions.getY(i), positions.getZ(i)]
    move(p)
    positions.setXYZ(i, ...p)
  }
  g.computeBoundingBox()
  const b = g.boundingBox!
  return {
    ...model,
    stlSolid: g,
    dimensions: [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z] as XYZ,
  }
}

function simulatedTarget(views: Camera[]): Registration {
  const reference = shape((p) => {
    const upper = Math.max(0, Math.min(1, (p[2] - 24) / 34))
    p[0] += upper * 3.3
    p[1] *= 1 + upper * 0.13
    p[2] -= upper * (p[0] > 0 ? 0.9 : 0)
  })
  return { cameras: views, targets: views.map((camera) => ({ mask: perspective(reference, camera) })) }
}

function verifyWarp(lattice: PhotoLattice) {
  const warp = photoWarp(lattice, { cx: 0, cy: 0, floor: 0, scale: 1 })
  const footprint: XYZ = [1, 1, 0]
  warp(footprint)
  expect(footprint[2]).toBe(0)
  const adjusted = shape(warp)
  const g = adjusted.stlSolid!.getAttribute('position')
  for (let i = 0; i < g.count; i++) expect(g.getZ(i)).toBeGreaterThanOrEqual(-1e-6)
  return adjusted
}

function peakGradient(lattice: PhotoLattice) {
  const [nx, ny, nz] = lattice.shape
  const control = (x: number, y: number, z: number) => lattice.control[(x * ny + y) * nz + z]
  let maxGradient = 0
  for (let x = 0; x < nx; x++)
    for (let y = 0; y < ny; y++)
      for (let z = 0; z < nz; z++) {
        const at = control(x, y, z)
        for (const q of [
          x + 1 < nx && control(x + 1, y, z),
          y + 1 < ny && control(x, y + 1, z),
          z + 1 < nz && control(x, y, z + 1),
        ])
          if (q) maxGradient = Math.max(maxGradient, Math.hypot(at[0] - q[0], at[1] - q[1], at[2] - q[2]))
      }
  return maxGradient / lattice.spacing
}

beforeAll(async () => {
  model = await buildModel(
    decodeSculpt(
      {
        name: 'Three rounded sections',
        palette: ['#2a7746', '#ffffff', '#0f172a', '#f04712'],
        forms: [
          { label: 'plinth', shape: 'cylinder', center: [0, 0, 2], size: [34, 27, 7], color: 0 },
          { label: 'barrel', shape: 'ball', center: [0, 0, 21], size: [33, 25, 38], color: 0 },
          { label: 'bent shoulder', shape: 'ball', center: [-6, 1, 39], size: [32, 25, 35], color: 0 },
          { label: 'top', shape: 'ball', center: [0, 1, 56], size: [18, 25, 21], color: 0 },
        ],
      },
      76,
    ),
  )
})

describe('bounded photo lattice fit', () => {
  it('improves actual projections with one coherent grid and preserves floor contacts', async () => {
    const registration = simulatedTarget(cameras)
    const before = compareMesh(model, registration)
    const original = model.stlSolid!.getAttribute('position').getX(0)
    const lattice = await fitPhotoLattice(model, registration, stop)
    expect(lattice).toBeDefined()
    expect(lattice!.control.length).toBeLessThan(8192)
    expect(Math.max(...lattice!.control.map((p) => Math.hypot(...p)))).toBeLessThanOrEqual(4.51)
    expect(peakGradient(lattice!)).toBeLessThanOrEqual(0.260001)
    const after = compareMesh(verifyWarp(lattice!), registration)
    expect(after.mean).toBeGreaterThan(before.mean + 0.008)
    expect(after.scores.every((s, i) => s >= before.scores[i] - 0.004)).toBe(true)
    expect(model.stlSolid!.getAttribute('position').getX(0)).toBe(original)
  })

  it('caps single-view movement and removes unsupported depth from control vectors', async () => {
    const camera = cameras[0],
      registration = simulatedTarget([camera])
    const before = compareMesh(model, registration)
    const lattice = await fitPhotoLattice(model, registration, stop)
    expect(lattice).toBeDefined()
    const depth = [
      -Math.sin((camera.azimuth * Math.PI) / 180) * Math.cos((camera.elevation * Math.PI) / 180),
      Math.cos((camera.azimuth * Math.PI) / 180) * Math.cos((camera.elevation * Math.PI) / 180),
      -Math.sin((camera.elevation * Math.PI) / 180),
    ]
    expect(Math.max(...lattice!.control.map((p) => Math.hypot(...p)))).toBeLessThanOrEqual(2.71)
    expect(peakGradient(lattice!)).toBeLessThanOrEqual(0.170001)
    expect(
      Math.max(...lattice!.control.map((p) => Math.abs(p.reduce((a, v, i) => a + v * depth[i], 0)))),
    ).toBeLessThan(1e-6)
    expect(compareMesh(verifyWarp(lattice!), registration).mean).toBeGreaterThan(before.mean + 0.004)
  })

  it('returns no edit for matching silhouettes and for invalid or rotated inputs', async () => {
    const clean = { cameras, targets: cameras.map((c) => ({ mask: perspective(model, c) })) }
    await expect(fitPhotoLattice(model, clean, stop)).resolves.toBeUndefined()
    const incorrect = { cameras: [cameras[0]], targets: [{ mask: new Uint8Array(1) }] }
    await expect(fitPhotoLattice(model, incorrect, stop)).resolves.toBeUndefined()
    const rotated = { ...model, design: { ...model.design, heading: 1 as const } }
    await expect(fitPhotoLattice(rotated, simulatedTarget(cameras), stop)).resolves.toBeUndefined()
  })

  it('yields and propagates cancellation without offering a partial edit', async () => {
    let cancelled = false
    const timer = setTimeout(() => {
      cancelled = true
    }, 0)
    try {
      await expect(
        fitPhotoLattice(model, simulatedTarget(cameras), () => {
          if (cancelled) throw new Error('Cancelled')
        }),
      ).rejects.toThrow('Cancelled')
    } finally {
      clearTimeout(timer)
    }
  })
})

describe('second multi-angle fit', () => {
  it('preserves unmatched, sparse or already even sets and requires a better mean and floor', () => {
    expect(needsAnotherFit([0.87, 0.93])).toBe(false)
    expect(needsAnotherFit([0.9, 0.91, 0.92])).toBe(false)
    expect(needsAnotherFit([0.92, 0.92, 0.6])).toBe(false)
    const initial = [0.84, 0.92, 0.92, 0.9]
    expect(needsAnotherFit(initial)).toBe(true)
    expect(betterWeakestView(initial, [0.855, 0.92, 0.922, 0.901])).toBe(true)
    expect(betterWeakestView(initial, [0.844, 0.919, 0.919, 0.899])).toBe(false)
    expect(betterWeakestView(initial, [0.86, 0.915, 0.93, 0.92])).toBe(false)
    expect(betterWeakestView(initial, [0.84, 0.94, 0.94, 0.92])).toBe(false)
    expect(betterWeakestView(initial, [0.86, 0.93, 0.92])).toBe(false)
  })
  it('keeps the same physical caps and improves an unrelated three-view fixture', async () => {
    const registration = simulatedTarget(cameras)
    const fit = await fitPhotoLattice(model, registration, stop, 'weakest')
    expect(fit).toBeDefined()
    expect(peakGradient(fit!)).toBeLessThanOrEqual(0.260001)
    expect(Math.max(...fit!.control.map((v) => Math.hypot(...v)))).toBeLessThanOrEqual(4.51)
    const check = compareMesh(verifyWarp(fit!), registration)
    expect(check.mean).toBeGreaterThan(compareMesh(model, registration).mean)
  })
})

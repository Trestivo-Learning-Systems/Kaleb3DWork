// Fit continuous changes along the height. Search on a temporary projection,
// then rebuild from the editable plan. No deformed triangle soup is exported.
import type { Design, XYZ } from '../contracts'
import type { Model } from '../geometry'
import { compareMesh, improves, type Registration } from './registration'
import { checked, sturdyEnough, type ScoredMesh } from './repair'

// Values describe normalized depth displacement, expansion and height.
type Profile = {
  lean: number
  bend: number
  crown: number
  lift: number
  waist: number
  spread: number
  reach: number
  shoulders: number
}
const zero: Profile = { lean: 0, bend: 0, crown: 0, lift: 0, waist: 0, spread: 0, reach: 0, shoulders: 0 }
function profile(p: Profile, z: number) {
  const h = Math.max(0, Math.min(1, z))
  const high = Math.max(0, Math.min(1, (h - 0.35) / 0.43))
  const low = Math.max(0, 1 - h / 0.44)
  const mid = 1 - Math.abs(2 * h - 1)
  return {
    dx: 1 + p.spread * low + p.shoulders * high,
    dy: 1 + p.reach * high,
    y: p.lean * high + p.bend * mid + p.crown * Math.max(0, (h - 0.75) * 4),
    z: p.lift * mid + p.waist * Math.max(0, 1 - Math.abs(h - 0.34) / 0.34),
  }
}
function estimate(model: Model, tmp: Model, p: Profile, r: Registration) {
  const a = model.stlSolid!.getAttribute('position'),
    b = tmp.stlSolid!.getAttribute('position')
  const height = model.dimensions[2]
  let left = Infinity,
    right = -Infinity
  for (let i = 0; i < a.count; i++) {
    const f = profile(p, a.getZ(i) / height)
    const y = a.getY(i) * f.dy + height * f.y
    left = Math.min(left, y)
    right = Math.max(right, y)
    b.setXYZ(i, a.getX(i) * f.dx, y, a.getZ(i) + height * f.z)
  }
  for (let i = 0; i < a.count; i++) b.setY(i, b.getY(i) - (left + right) * 0.5)
  return compareMesh(tmp, r)
}
function adapt(model: Model, p: Profile, amount: number): Design {
  const d = structuredClone(model.design)
  const { cy, floor, scale } = model.planFrame!
  const height = model.dimensions[2] / scale
  const r = (v: number) => Math.round(v * 1000) / 1000
  const at = (z: number) => profile(p, (z - floor) / height)
  const mapZ = (z: number) => z + amount * at(z).z * height
  const map = (x: number, y: number, z: number): XYZ => {
    const a = at(z)
    return [
      r(x * (1 + amount * (a.dx - 1))),
      r(y + amount * ((a.dy - 1) * (y - cy) + a.y * height)),
      r(mapZ(z)),
    ]
  }
  for (const f of d.sculpt!.forms) {
    if (f.shape === 'tube') {
      f.path = f.path.map(([x, y, z, a]) => [...map(x, y, z), a])
    } else if (f.shape === 'loft') {
      f.sections = f.sections.map(([z, x, y, rx, ry]) => {
        const [u, v, t] = map(x, y, z),
          a = at(z)
        return [t, u, v, r(rx * (1 + amount * (a.dx - 1))), r(ry * (1 + amount * (a.dy - 1)))]
      })
    } else {
      const [x, y, z] = f.center
      const a = at(z)
      const h = f.size[2]
      f.center = map(x, y, z)
      if (!f.rotation || f.rotation.every((t) => Math.abs(t) < 35)) {
        f.size = [
          r(f.size[0] * (1 + amount * (a.dx - 1))),
          r(f.size[1] * (1 + amount * (a.dy - 1))),
          r(mapZ(z + h / 2) - mapZ(z - h / 2)),
        ]
        f.center[2] = r((mapZ(z + h / 2) + mapZ(z - h / 2)) * 0.5)
        if (f.round) f.round = Math.min(Math.min(...f.size) / 2, f.round)
      }
    }
  }
  return d
}
export async function fitProfile(
  base: ScoredMesh,
  r: Registration,
  stop: () => void = () => {},
): Promise<ScoredMesh> {
  const model = base.model,
    d = model.design
  if (
    !base.fit ||
    !model.planFrame ||
    !model.stlSolid ||
    !d.sculpt ||
    d.heading ||
    d.sculpt.forms.some((f) => f.cut || f.label === 'Display base') ||
    r.targets.length !== 2 ||
    Math.abs(r.cameras[0].azimuth) > 12
  )
    return base
  const tmp = { ...model, stlSolid: model.stlSolid.clone() }
  let best = base.fit,
    p = zero
  const all: [keyof Profile, number][] = [
    ['lean', 0.15],
    ['lift', 0.08],
    ['spread', 0.16],
    ['reach', 0.14],
    ['bend', 0.065],
    ['waist', 0.055],
    ['shoulders', 0.12],
    ['crown', 0.065],
  ]
  try {
    for (const pass of [1, 0.34]) {
      for (const [key, range] of all) {
        stop()
        const mid = p[key]
        for (const sign of [-1, 1, -0.5, 0.5]) {
          const v = mid + sign * range * pass
          if (Math.abs(v) > range * 1.01) continue
          const next = { ...p, [key]: v }
          const test = estimate(model, tmp, next, r)
          if (test.mean > best.mean + 0.0008 && improves(base.fit, test)) {
            best = test
            p = next
          }
        }
        await new Promise((done) => setTimeout(done, 0))
      }
    }
  } finally {
    tmp.stlSolid.dispose()
  }
  if (best === base.fit) return base
  let winner = base
  for (const amount of [1, 0.6, 0.3]) {
    stop()
    try {
      const actual = await checked(adapt(model, p, amount))
      const fit = compareMesh(actual.model, r)
      if (improves(base.fit, fit) && fit.mean > winner.fit!.mean && sturdyEnough(base, actual))
        winner = { ...actual, fit }
      if (winner !== base && fit.mean >= best.mean - 0.007) break
    } catch {
      /* Do not keep distorted joins, vanishing colors, or an open STL. */
    }
  }
  return winner
}

// Give spherical feet a contact patch by seating the plan slightly lower.
// Refuse a change unless every part remains and all photo checks still pass.
export async function seatFeet(base: ScoredMesh, r: Registration): Promise<ScoredMesh> {
  const { model, stats } = base
  if (
    !base.fit ||
    !model.planFrame ||
    stats.balance ||
    stats.footprint > 0 ||
    !model.design.sculpt ||
    model.design.sculpt.forms.some((f) => f.cut)
  )
    return base
  const d = structuredClone(model.design)
  const dz = model.planFrame.floor + 0.45 / model.planFrame.scale
  for (const f of d.sculpt!.forms) {
    if (f.shape === 'tube') for (const row of f.path) row[2] -= dz
    else if (f.shape === 'loft') for (const row of f.sections) row[0] -= dz
    else f.center[2] -= dz
  }
  try {
    const seated = await checked(d)
    const fit = compareMesh(seated.model, r)
    if (
      (seated.stats.balance?.margin ?? 0) > 2 &&
      seated.stats.footprint > 6 &&
      fit.mean >= base.fit.mean - 0.002 &&
      fit.scores.every((v, i) => v >= base.fit!.scores[i] - 0.004) &&
      sturdyEnough(base, seated)
    )
      return { ...seated, fit }
  } catch {
    /* Keep the original and flag the base for manual review. */
  }
  return base
}

import type { Design, XYZ } from '../contracts'
import { buildModel, type Model } from '../geometry'
import { measureMesh } from '../analysis'
import { type Registration, compareMesh, improves, type Agreement } from './registration'

export interface ValidMesh {
  model: Model
  stats: ReturnType<typeof measureMesh>
  joined?: number
}
export type ScoredMesh = ValidMesh & { fit?: Agreement }
// Change the editable plan, not the exported triangles. Keep dimensions in the
// caller's display frame. An optional overlap adjustment is a visible revision.
export function reshape(design: Design, axes: XYZ, extra = 0) {
  const d = structuredClone(design)
  const [sx, sy, sz] = d.heading && d.heading % 2 ? [axes[1], axes[0], axes[2]] : axes
  const k = [sx, sy, sz]
  const r = (v: number) => Math.round(v * 1000) / 1000
  for (const f of d.sculpt!.forms) {
    const gain = f.cut ? 0 : extra
    if (f.shape === 'tube') {
      f.path = f.path.map(([x, y, z, a]) => [
        r(x * sx),
        r(y * sy),
        r(z * sz),
        r(a * Math.cbrt(sx * sy * sz) + gain),
      ])
    } else if (f.shape === 'loft') {
      f.sections = f.sections.map(([z, x, y, a, b]) => [
        r(z * sz),
        r(x * sx),
        r(y * sy),
        r(a * sx + gain),
        r(b * sy + gain),
      ])
    } else {
      f.center = f.center.map((v, i) => r(v * k[i])) as XYZ
      const factors = [...k]
      // Transpose the axis lengths for quarter turns. Oblique parts are
      // approximations and still have to pass the precise union checks.
      for (const [i, j, a] of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 2, 0],
      ])
        if (f.rotation && Math.abs(Math.sin((f.rotation[a] * Math.PI) / 180)) > 0.7072)
          [factors[i], factors[j]] = [factors[j], factors[i]]
      f.size = f.size.map((v, i) => r(v * factors[i] + gain * 2)) as XYZ
      if (f.round) f.round = Math.min(Math.min(...f.size) / 2, r(f.round * Math.min(...k)))
    }
  }
  return d
}
export async function checked(design: Design): Promise<ValidMesh> {
  const model = await buildModel(design)
  const stats = measureMesh(model) // includes binary STL roundtrip, watertight + single body
  return { model, stats }
}
export async function initialMesh(d: Design, stop: () => void = () => {}): Promise<ValidMesh> {
  try {
    return await checked(d)
  } catch (e) {
    if (
      !d.sculpt ||
      d.sculpt.forms.some((f) => f.cut) ||
      !/detached|nonmanifold|watertight|degenerate|positive solid/i.test(String(e))
    )
      throw e
    for (const extra of [0.16, 0.46, 0.95]) {
      stop()
      try {
        return { ...(await checked(reshape(d, [1, 1, 1], extra))), joined: extra }
      } catch {
        /* Keep every part. Never drop a rejected component. */
      }
    }
    throw e
  }
}
export function sturdyEnough(old: ValidMesh, fresh: ValidMesh) {
  const a = old.stats,
    b = fresh.stats
  const before = a.balance?.margin,
    after = b.balance?.margin
  if (
    before !== undefined &&
    (after === undefined || after < Math.min(2, before - 0.15) || (before >= 0 && after < 0))
  )
    return false
  if (b.footprint < a.footprint * 0.65 || b.volume < a.volume * 0.5 || b.volume > a.volume * 1.8) return false
  return true
}
export async function refineProportions(
  start: ScoredMesh,
  r: Registration,
  stop: () => void = () => {},
): Promise<ScoredMesh> {
  const d = start.model.design
  if (!d.sculpt || !start.fit || d.sculpt.forms.some((f) => f.cut || f.label === 'Display base')) return start
  // Compare fast scaled projections first. Then rebuild the best proposal from
  // real editable forms. Corrections are capped to avoid overfitting one view.
  let best = start.fit
  const axes: XYZ = [1, 1, 1]
  const test = r.targets.length === 1 ? [0] : [0, 1, 2]
  if (r.targets.length === 1 && Math.abs(r.cameras[0].azimuth) > 10) return start
  for (const axis of test) {
    stop()
    for (const v of [0.89, 0.935, 0.97, 1.03, 1.07, 1.12]) {
      const trial = [...axes] as XYZ
      trial[axis] = v
      const b = compareMesh(start.model, r, trial)
      if (b.mean > best.mean + 0.001 && improves(start.fit, b)) {
        axes[axis] = v
        best = b
      }
    }
    await new Promise((done) => setTimeout(done, 0))
  }
  if (best === start.fit) return start
  for (const factor of [1, 0.55]) {
    stop()
    try {
      const result = await checked(reshape(d, axes.map((v) => 1 + (v - 1) * factor) as XYZ))
      const fit = compareMesh(result.model, r)
      if (improves(start.fit, fit) && sturdyEnough(start, result)) return { ...result, fit }
    } catch {
      /* A numerical optimum can still cause an invalid join. */
    }
  }
  return start
}

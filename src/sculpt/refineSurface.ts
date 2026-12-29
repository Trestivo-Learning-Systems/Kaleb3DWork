import { photoFitSource } from '../geometry/photoLattice'
import { fitPhotoLattice } from './latticeFit'
import { compareMesh, improves, type Registration } from './registration'
import { checked, sturdyEnough, type ScoredMesh } from './repair'

// A proposal from sampled vertices is only an estimate. Always rebuild from
// the editable plan, round-trip the STL, then compare the actual union using
// the original cameras. Never stack deformations on a saved project.
export async function refineSurface(
  first: ScoredMesh,
  best: ScoredMesh,
  registration: Registration,
  stop: () => void,
): Promise<ScoredMesh> {
  const design = best.model.design
  if (
    !first.fit ||
    !best.fit ||
    !design.sculpt ||
    !best.model.planFrame ||
    best.fit.scores.some((v) => !Number.isFinite(v) || v < 0.5) ||
    best.fit.mean >= 0.998 ||
    design.sculpt.forms.some((f) => f.cut || f.label === 'Display base')
  )
    return best
  stop()
  try {
    const turn = (design.heading ?? 0) * 90
    const base =
      design.photoFit || turn
        ? (await checked({ ...design, heading: 0, photoFit: undefined })).model
        : best.model
    const frame = base.planFrame
    if (!frame) return best
    const views = turn
      ? {
          targets: registration.targets,
          cameras: registration.cameras.map((c) => ({ ...c, azimuth: c.azimuth - turn })),
        }
      : registration
    const grid = await fitPhotoLattice(base, views, stop)
    stop()
    if (!grid) return best
    const candidate = await checked({
      ...design,
      photoFit: { grid, frame, source: photoFitSource(design) },
    })
    stop()
    if (
      !candidate.model.design.photoFit ||
      candidate.model.parts.length !== best.model.parts.length ||
      !sturdyEnough(first, candidate) ||
      !sturdyEnough(best, candidate) ||
      (!best.stats.tiny && candidate.stats.tiny) ||
      Math.abs(candidate.stats.volume / best.stats.volume - 1) > 0.25
    )
      return best
    const fit = compareMesh(candidate.model, registration)
    if (improves(best.fit, fit) && improves(first.fit, fit)) return { ...candidate, fit }
  } catch {
    // A bad surface proposal cannot invalidate a checked draft. Cancellation
    // still has to escape, even when it interrupted the solver.
    stop()
  }
  return best
}

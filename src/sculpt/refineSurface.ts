import { photoFitSource } from '../geometry/photoLattice'
import { fitPhotoLattice } from './latticeFit'
import { compareMesh, improves, type Registration } from './registration'
import { checked, sturdyEnough, type ScoredMesh } from './repair'

// A more localized fit costs an extra CPU solve. Reserve it for an uneven
// multi-view match and compare the rebuilt mesh on the fixed cameras.
export function needsAnotherFit(scores: number[]) {
  if (scores.length < 3 || scores.length > 4 || scores.some((v) => !Number.isFinite(v) || v < 0.7 || v > 1))
    return false
  return scores.reduce((a, b) => a + b, 0) / scores.length - Math.min(...scores) > 0.015
}

export function betterWeakestView(before: number[], after: number[]) {
  return (
    before.length === after.length &&
    before.length >= 3 &&
    Math.min(...after) > Math.min(...before) + 0.002 &&
    after.every((v, i) => Number.isFinite(v) && v <= 1 && v >= before[i] - 0.001) &&
    after.reduce((a, b) => a + b, 0) > before.reduce((a, b) => a + b, 0) + 0.001 * before.length
  )
}

// A proposal from sampled vertices is only an estimate. Always rebuild from
// the editable plan, round-trip the STL, then compare the actual union using
// the original cameras. Never stack deformations on a saved project.
export async function refineSurface(
  first: ScoredMesh,
  best: ScoredMesh,
  registration: Registration,
  stop: () => void,
  progress?: (line: string) => void,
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
  let winner = best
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
    for (const mode of ['balanced', 'weakest'] as const) {
      if (mode === 'weakest') {
        if (!needsAnotherFit(winner.fit!.scores)) break
        progress?.('Checking the hardest angle against the other pictures on this PC…')
      }
      const grid = await fitPhotoLattice(base, views, stop, mode)
      stop()
      if (!grid) continue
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
        continue
      const fit = compareMesh(candidate.model, registration)
      if (!improves(best.fit, fit) || !improves(first.fit, fit)) continue
      if (
        mode === 'weakest' &&
        (!betterWeakestView(winner.fit!.scores, fit.scores) ||
          !sturdyEnough(winner, candidate) ||
          (!winner.stats.tiny && candidate.stats.tiny))
      )
        continue
      winner = { ...candidate, fit }
    }
  } catch {
    // A bad surface proposal cannot invalidate a checked draft. Cancellation
    // still has to escape, even when it interrupted the solver.
    stop()
  }
  return winner
}

import type { Design, SculptForm, StudioEditRequest } from '../contracts'
import { tweak } from '../sculpt/edit'
import type { ValidMesh } from '../sculpt/repair'
import { meshFeedback } from '../sculpt/meshFeedback'
import { photoFitSource } from '../geometry/photoLattice'

function words(request: string) {
  return request
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.replace(/s$/, ''))
}
/** Only suggest a reversible local operation when the user has named one
 * unambiguous piece. A preview and explicit choice are still required. */
export function matchPart(forms: SculptForm[], request: string) {
  const tokens = new Set(words(request))
  const matches = forms
    .map((form, index) => ({ index, score: words(form.label).filter((w) => tokens.has(w)).length }))
    .sort((a, b) => b.score - a.score)
  return matches[0]?.score && matches[0].score !== matches[1]?.score ? matches[0].index : undefined
}
export const changes = ['Bigger', 'Smaller', 'Up', 'Down', 'Wider', 'Taller'] as const
export type Change = (typeof changes)[number]
export function localChange(d: Design, index: number, action: Change): Design {
  const delta = 1.5
  const next =
    action === 'Up' || action === 'Down'
      ? { move: [0, 0, action === 'Up' ? delta : -delta] as [number, number, number] }
      : action === 'Wider'
        ? { scale: 1.15, axis: 0 }
        : action === 'Taller'
          ? { scale: 1.15, axis: 2 }
          : { scale: action === 'Smaller' ? 0.9 : 1.1 }
  return tweak(d, index, next)
}
export function studioRequest(
  { model, stats }: ValidMesh,
  brief: string,
  sheet: string,
  nozzle: number,
): StudioEditRequest {
  const design = model.design
  if (!design.sculpt || !brief.trim()) throw Error('Describe one change first.')
  const { name, size, color, accent, heading, sculpt } = design
  return {
    intent: 'edit',
    view: 'angle',
    sheet,
    brief: brief.trim().slice(0, 900),
    size,
    nozzle,
    current: {
      name,
      size,
      kind: 'custom',
      color,
      accent,
      heading,
      smoothCurves: !!design.smoothCurves,
      sculpt: { palette: [color, accent, sculpt.palette[2], sculpt.palette[3]], forms: sculpt.forms },
    },
    issue: meshFeedback({ model, stats }).review,
  }
}
export function changedRecipe(a: Design, b: Design) {
  return (
    photoFitSource(a) !== photoFitSource(b) ||
    a.sculpt?.forms.some((f, i) => f.color !== b.sculpt?.forms[i]?.color) ||
    !!a.smoothCurves !== !!b.smoothCurves
  )
}

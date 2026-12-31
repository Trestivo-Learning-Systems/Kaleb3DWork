import type { Design, SculptForm, XYZ } from '../contracts'
import type { Model } from '../geometry'
import { replaceForm } from './edit'

export const tools = { ball: 'Ball', box: 'Block', cylinder: 'Post', tube: 'Curve', loft: 'Taper' }
export type Tool = keyof typeof tools
const round = (v: number) => +v.toFixed(4)

/** Undo the displayed quarter turn and final recentering. The caller works on
 * editable source shapes only, never the already warped triangle cloud. */
export function planPoint(model: Model, hit: XYZ): XYZ {
  const f = model.planFrame
  if (!f || !Number.isFinite(f.scale) || f.scale <= 0 || !hit.every(Number.isFinite))
    throw Error('Build the model first.')
  if (model.design.photoFit)
    throw Error('Place new pieces on the editable shape before fitting it to photos.')
  const [x, y, z] = hit
  const [u, v] = [
    [x, y],
    [y, -x],
    [-x, -y],
    [-y, x],
  ][model.design.heading ?? 0]
  return [round(u / f.scale + f.cx), round(v / f.scale + f.cy), round(z / f.scale + f.floor)]
}
export function onSurface(model: Model, hit: XYZ, shape: Tool): Design {
  const d = model.design,
    sculpt = d.sculpt
  if (!sculpt || sculpt.forms.length >= 32) throw Error('Use up to 32 shapes in one design.')
  const center = planPoint(model, hit)
  const [x, y, z] = center
  const n = round(
    Math.max(2, Math.min(42, Math.max(6, Math.min(14, d.size * 0.125)) / model.planFrame!.scale)),
  )
  const base = { label: tools[shape] + ' ' + (sculpt.forms.length + 1), color: 1 as const }
  // Start half buried so a normal surface pick provides a real bond.
  const form: SculptForm =
    shape === 'tube'
      ? {
          ...base,
          shape,
          path: [
            [x, y, z, round(n * 0.42)],
            [x, y, round(z + n * 0.7), round(n * 0.36)],
            [round(x + n * 0.35), y, round(z + n * 1.25), round(n * 0.29)],
          ],
        }
      : shape === 'loft'
        ? {
            ...base,
            shape,
            sections: [
              [round(z - 0.32 * n), x, y, round(0.55 * n), round(0.55 * n)],
              [round(z + 0.43 * n), x, y, round(0.48 * n), round(0.48 * n)],
              [round(z + n), x, y, round(0.28 * n), round(0.28 * n)],
            ],
          }
        : { ...base, shape, center, size: [n, n, n], ...(shape === 'box' ? { round: round(n * 0.12) } : {}) }
  return replaceForm(
    { ...d, sculpt: { ...sculpt, forms: [...sculpt.forms, form] } },
    sculpt.forms.length,
    form,
  )
}
export function adjustNodes(d: Design, index: number, node: number, insert: boolean) {
  const form = structuredClone(d.sculpt?.forms[index])
  if (!form || !('path' in form || 'sections' in form)) throw Error('Choose a curve or taper first.')
  const rows = 'path' in form ? form.path : form.sections
  if (!Number.isInteger(node) || !rows[node]) throw Error('Choose a bend or ring first.')
  const target = insert ? Math.min(rows.length - 1, node + 1) : node
  if (insert) {
    if (rows.length >= ('path' in form ? 8 : 12))
      throw Error('This piece already has the maximum number of points.')
    const prev = rows[target - 1]
    const next = rows[target]
    const values = prev.map((v, i) => round((v + next[i]) / 2))
    if ('path' in form) form.path.splice(target, 0, values as [number, number, number, number])
    else form.sections.splice(target, 0, values as [number, number, number, number, number])
  } else {
    if (rows.length <= 2) throw Error('Keep at least two points on this piece.')
    rows.splice(target, 1)
  }
  return { design: replaceForm(d, index, form), joint: Math.min(target, rows.length - 1) }
}

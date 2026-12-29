import { measureMesh } from '../analysis'
import { buildModel, exportStl, type Model } from '../geometry'
import type { Design, SculptForm } from '../contracts'

export const baseName = 'Display base'
export function canAddBase(model: Model) {
  const forms = model.design.sculpt?.forms
  return !!(forms && model.planFrame && forms.length < 32 && !forms.some((f) => f.label === baseName))
}

// Extend the contact patch under both the center of mass and the feet.
// Convert final millimeters back into the local plan before adding an editable
// rounded slab. This keeps the same surface in the picture, STL and 3MF.
export async function addBase(model: Model) {
  const { design: d, planFrame: frame } = model
  if (!canAddBase(model) || !d.sculpt || !frame) throw Error('This model needs a different base.')
  const { balance } = measureMesh(model)
  const [width, depth] = model.dimensions
  const span = (axis: number, size: number) => {
    const points = balance ? [...balance.hull.map((p) => p[axis]), axis === 0 ? balance.cx : balance.cy] : []
    const far = Math.max(0, ...points.map((x) => Math.abs(x)))
    return Math.min(d.size * 0.97, Math.max(d.size * 0.36, size * 0.6, 2 * far + d.size * 0.06))
  }
  const [x, y] = [span(0, width), span(1, depth)]
  const h = Math.min(3.8, Math.max(2.4, d.size * 0.026))
  const [a, b] = d.heading && d.heading % 2 ? [y, x] : [x, y]
  const sx = a / frame.scale,
    sy = b / frame.scale,
    sz = h / frame.scale
  const color = d.sculpt.forms.find((f) => !f.cut && f.color === 3)?.color ?? 0
  const base: SculptForm = {
    shape: 'box',
    label: baseName,
    color,
    center: [frame.cx, frame.cy, frame.floor + sz / 2],
    size: [sx, sy, sz],
    round: sz * 0.22,
  }
  const next: Design = { ...d, sculpt: { ...d.sculpt, forms: [...d.sculpt.forms, base] } }
  const built = await buildModel(next)
  exportStl(built)
  const after = measureMesh(built).balance
  if (!after || after.margin < 1 || after.margin <= (balance?.margin ?? 0))
    throw Error('This base didn’t help enough. Try moving the heavy parts toward the middle.')
  return { model: built, before: balance?.margin, after: after.margin }
}

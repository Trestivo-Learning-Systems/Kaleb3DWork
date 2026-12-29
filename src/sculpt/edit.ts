import type { Design, SculptForm, XYZ } from '../contracts'
export type Tweak = {
  axis?: number
  cut?: boolean
  shape?: 'ball' | 'cylinder' | 'box'
  joint?: number
  move?: XYZ
  scale?: number
  color?: number
  twist?: number
  turn?: number
  mirror?: boolean
}
const short = (x: number) => Math.round(x * 1e4) / 1e4
// Each control operates on a copy. Mirrored partners share the same parameters.
export function tweak(d: Design, index: number, edit: Tweak): Design {
  if (!d.sculpt?.forms[index]) throw Error('Pick a part first.')
  const sculpt = structuredClone(d.sculpt),
    f = sculpt.forms[index]
  const [x, y, z] = edit.move || [0, 0, 0],
    k = edit.scale ?? 1
  const shift = [
    [x, y, z],
    [y, -x, z],
    [-x, -y, z],
    [-y, x, z],
  ][d.heading ?? 0]
  const resize = (v: number, min: number, max: number) => {
    const r = short(v * k)
    if (!Number.isFinite(r) || r < min || r > max) throw Error('That is the size limit for this part.')
    return r
  }
  if (edit.color !== undefined && !f.cut && [0, 1, 2, 3].includes(edit.color))
    f.color = edit.color as SculptForm['color']
  if (edit.cut !== undefined) {
    f.cut = edit.cut
    if (!sculpt.forms.some((form) => !form.cut)) throw Error('Keep at least one solid part.')
  }
  if (edit.mirror !== undefined) f.mirrorX = edit.mirror
  const center = (coords: number[]) => (Math.min(...coords) + Math.max(...coords)) / 2
  function change(v: number, axis: number, origin = 0) {
    const n = short(origin + (v - origin) * k + shift[axis])
    if (!Number.isFinite(n) || Math.abs(n) > 200) throw Error('Move it closer to the middle.')
    return n
  }
  if (edit.joint !== undefined) {
    const i = edit.joint
    if (f.shape === 'tube' && f.path[i]) {
      const [a, b, c, r] = f.path[i]
      f.path[i] = [change(a, 0, a), change(b, 1, b), change(c, 2, c), resize(r, 0.5, 100)]
      for (const next of [f.path[i - 1], f.path[i + 1]])
        if (next && Math.hypot(...[0, 1, 2].map((j) => next[j] - f.path[i][j])) < 0.01)
          throw Error('Leave a little space between bends.')
    } else if (f.shape === 'loft' && f.sections[i]) {
      const [h, a, b, rx, ry] = f.sections[i]
      const height = change(h, 2, h)
      if (height <= f.sections[i - 1]?.[0] || height >= f.sections[i + 1]?.[0])
        throw Error('Keep the rings in order from bottom to top.')
      f.sections[i] = [height, change(a, 0, a), change(b, 1, b), resize(rx, 0.5, 100), resize(ry, 0.5, 100)]
    } else throw Error('Choose a bend or a ring.')
  } else if (f.shape === 'tube') {
    const pivot = [0, 1, 2].map((i) => center(f.path.map((p) => p[i])))
    f.path = f.path.map((p) => [
      change(p[0], 0, pivot[0]),
      change(p[1], 1, pivot[1]),
      change(p[2], 2, pivot[2]),
      resize(p[3], 0.5, 100),
    ])
  } else if (f.shape === 'loft') {
    const pivot = [1, 2, 0].map((i) => center(f.sections.map((p) => p[i])))
    f.sections = f.sections.map(([z, x, y, a, b]) => [
      change(z, 2, pivot[2]),
      change(x, 0, pivot[0]),
      change(y, 1, pivot[1]),
      resize(a, 0.5, 100),
      resize(b, 0.5, 100),
    ])
  } else {
    f.center = f.center.map((v, i) => change(v, i, v)) as XYZ
    if (edit.shape) {
      f.shape = edit.shape
      if (f.shape !== 'box') delete f.round
      else f.round ??= short(Math.min(...f.size) * 0.12)
    }
    const axis =
      edit.axis !== undefined && edit.axis < 2 && d.heading && d.heading % 2 ? 1 - edit.axis : edit.axis
    f.size = f.size.map((v, i) => (axis === undefined || i === axis ? resize(v, 1, 200) : v)) as XYZ
    if (f.round) f.round = Math.min(short(f.round * (axis === undefined ? k : 1)), Math.min(...f.size) / 2)
    if (edit.twist || edit.turn) {
      const angles = f.rotation ?? [0, 0, 0]
      const twist = edit.twist || 0
      const [tx, ty] = [
        [0, twist],
        [twist, 0],
        [0, -twist],
        [-twist, 0],
      ][d.heading ?? 0]
      f.rotation = [
        ((angles[0] + tx + 540) % 360) - 180,
        ((angles[1] + ty + 540) % 360) - 180,
        ((angles[2] + (edit.turn || 0) + 540) % 360) - 180,
      ]
    }
  }
  return { ...d, sculpt }
}

// Copies are intentionally offset so that the new detail is easy to spot.
// The builder still checks every join. Removals are explicit and undoable.
export function copyDetail(d: Design, index: number) {
  if (!d.sculpt || d.sculpt.forms.length >= 32) throw Error('This draft has room for 32 shapes.')
  const shifted = tweak(d, index, { move: [Math.max(1, d.size * 0.025), 0, 0] })
  const f = shifted.sculpt!.forms[index]
  f.label = f.label.slice(0, 38) + ' copy ' + (d.sculpt.forms.length + 1)
  return { ...d, sculpt: { ...d.sculpt, forms: [...d.sculpt.forms, f] } }
}
export function removeDetail(d: Design, index: number) {
  if (!d.sculpt?.forms[index]) throw Error('Pick a part first.')
  const forms = d.sculpt.forms.filter((_, i) => i !== index)
  if (!forms.some((f) => !f.cut)) throw Error('Keep at least one solid part.')
  return { ...d, sculpt: { ...d.sculpt, forms } }
}

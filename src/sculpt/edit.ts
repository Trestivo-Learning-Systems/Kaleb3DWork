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
  const { photoFit: _staleFit, ...base } = d
  return { ...base, sculpt }
}

function validForm(f: SculptForm) {
  if (!f.label.trim() || f.label.length > 48) throw Error('Give this part a name up to 48 letters long.')
  const coordinate = (n: number) => Number.isFinite(n) && Math.abs(n) <= 200
  if (f.shape === 'tube') {
    if (f.path.length < 2 || f.path.length > 8) throw Error('A curve needs 2 to 8 bends.')
    for (const [x, y, z, r] of f.path) {
      if (![x, y, z].every(coordinate) || !Number.isFinite(r) || r < 0.5 || r > 100)
        throw Error('Keep bend positions within 200 mm and radius between 0.5 and 100 mm.')
    }
    for (let i = 1; i < f.path.length; i++) {
      if (Math.hypot(...[0, 1, 2].map((axis) => f.path[i][axis] - f.path[i - 1][axis])) < 0.01)
        throw Error('Leave a little space between bends.')
    }
  } else if (f.shape === 'loft') {
    if (f.sections.length < 2 || f.sections.length > 12) throw Error('A loft needs 2 to 12 rings.')
    for (let i = 0; i < f.sections.length; i++) {
      const [z, x, y, rx, ry] = f.sections[i]
      if (![z, x, y].every(coordinate) || ![rx, ry].every((v) => Number.isFinite(v) && v >= 0.5 && v <= 100))
        throw Error('Keep ring positions within 200 mm and radii between 0.5 and 100 mm.')
      if (i && z <= f.sections[i - 1][0]) throw Error('Keep rings in order from bottom to top.')
    }
  } else {
    if (
      ![...f.center, ...f.size].every(Number.isFinite) ||
      f.center.some((v) => Math.abs(v) > 200) ||
      f.size.some((v) => v < 1 || v > 200)
    )
      throw Error('Keep the center within 200 mm and each size between 1 and 200 mm.')
    if (
      f.round !== undefined &&
      (!Number.isFinite(f.round) || f.round < 0 || f.round > Math.min(...f.size) / 2)
    )
      throw Error('Corner radius can be up to half the smallest side.')
    if ((f.rotation ?? []).some((v) => !Number.isFinite(v) || Math.abs(v) > 360))
      throw Error('Rotation must be between −360° and 360°.')
  }
}

// Exact controls replace the selected shape atomically. Invalid values never
// enter the preview, and fitted photo corrections are invalidated on geometry edits.
export function replaceForm(d: Design, index: number, form: SculptForm): Design {
  if (!d.sculpt?.forms[index]) throw Error('Pick a part first.')
  if (d.sculpt.forms[index].shape !== form.shape) throw Error('The part type cannot change here.')
  validForm(form)
  const forms = d.sculpt.forms.slice()
  forms[index] = structuredClone(form)
  const { photoFit: _staleFit, ...base } = d
  return { ...base, sculpt: { ...d.sculpt, forms } }
}

export function addPrimitive(d: Design, shape: 'ball' | 'box' | 'cylinder' = 'ball') {
  if (!d.sculpt || d.sculpt.forms.length >= 32) throw Error('This draft has room for 32 shapes.')
  const form: SculptForm = {
    label: `New ${shape}`,
    shape,
    color: 1,
    center: [0, 0, Math.min(12, d.size * 0.12)],
    size: [10, 10, 10],
    ...(shape === 'box' ? { round: 1 } : {}),
  }
  return replaceForm(
    { ...d, sculpt: { ...d.sculpt, forms: [...d.sculpt.forms, form] } },
    d.sculpt.forms.length,
    form,
  )
}

function rotateFormZ(form: SculptForm, angle: number): SculptForm {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const point = (x: number, y: number): [number, number] => [short(x * c - y * s), short(x * s + y * c)]
  if (form.shape === 'tube')
    return {
      ...structuredClone(form),
      path: form.path.map(([x, y, z, r]) => {
        const [a, b] = point(x, y)
        return [a, b, z, r]
      }),
    }
  if (form.shape === 'loft')
    return {
      ...structuredClone(form),
      sections: form.sections.map(([z, x, y, rx, ry]) => {
        const [a, b] = point(x, y)
        return [z, a, b, rx, ry]
      }),
    }
  const [x, y] = point(form.center[0], form.center[1])
  const [rx, ry, rz] = form.rotation ?? [0, 0, 0]
  const rotation = ((rz + (angle * 180) / Math.PI + 540) % 360) - 180
  return { ...structuredClone(form), center: [x, y, form.center[2]], rotation: [rx, ry, short(rotation)] }
}

export function repeatRadial(d: Design, index: number, copies: number) {
  if (!d.sculpt?.forms[index]) throw Error('Pick a part first.')
  if (!Number.isInteger(copies) || copies < 2 || copies > 12) throw Error('Choose 2 to 12 repeats.')
  const source = d.sculpt.forms[index]
  if (d.sculpt.forms.length + copies - 1 > 32) throw Error('This draft has room for 32 shapes.')
  const repeated = Array.from({ length: copies - 1 }, (_, i) => {
    const form = rotateFormZ(source, (Math.PI * 2 * (i + 1)) / copies)
    form.label = `${source.label.slice(0, 32)} ${i + 2}/${copies}`
    validForm(form)
    return form
  })
  const { photoFit: _staleFit, ...base } = d
  return { ...base, sculpt: { ...d.sculpt, forms: [...d.sculpt.forms, ...repeated] } }
}

// Copies are intentionally offset so that the new detail is easy to spot.
// The builder still checks every join. Removals are explicit and undoable.
export function copyDetail(d: Design, index: number) {
  if (!d.sculpt || d.sculpt.forms.length >= 32) throw Error('This draft has room for 32 shapes.')
  const shifted = tweak(d, index, { move: [Math.max(1, d.size * 0.025), 0, 0] })
  const f = shifted.sculpt!.forms[index]
  f.label = f.label.slice(0, 38) + ' copy ' + (d.sculpt.forms.length + 1)
  const { photoFit: _staleFit, ...base } = d
  return { ...base, sculpt: { ...d.sculpt, forms: [...d.sculpt.forms, f] } }
}
export function removeDetail(d: Design, index: number) {
  if (!d.sculpt?.forms[index]) throw Error('Pick a part first.')
  const forms = d.sculpt.forms.filter((_, i) => i !== index)
  if (!forms.some((f) => !f.cut)) throw Error('Keep at least one solid part.')
  const { photoFit: _staleFit, ...base } = d
  return { ...base, sculpt: { ...d.sculpt, forms } }
}

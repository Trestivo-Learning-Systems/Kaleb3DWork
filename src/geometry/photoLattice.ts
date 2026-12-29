import type { Design, XYZ } from '../contracts'

// Offline calibration only. SubQ plans cannot specify geometry postprocessors.
// Apply one continuous cubic B-spline displacement to all source solids before
// their color partition and union, so neighboring colors use the same boundary.
export type PhotoLattice = {
  spacing: number
  origin: XYZ
  shape: XYZ
  fadeMM: number
  control: XYZ[]
}
export type PhotoFitFrame = { cx: number; cy: number; floor: number; scale: number }
export type PhotoFit = { grid: PhotoLattice; frame: PhotoFitFrame; source: string }

const maxControls = 32_768
const maxSourceLength = 65_536
const bounded = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const vector = (v: unknown, lo: number, hi: number): v is XYZ =>
  Array.isArray(v) &&
  v.length === 3 &&
  bounded(v[0], lo, hi) &&
  bounded(v[1], lo, hi) &&
  bounded(v[2], lo, hi)
const keysMatch = (v: object, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key))

// The ordered numeric recipe is the identity, without hash collisions or
// dependence on property insertion order. Paint and display transformations
// happen independently of the unrotated, unscaled editable forms.
export function photoFitSource(design: Design): string {
  const forms = design?.sculpt?.forms
  if (design?.kind !== 'custom' || !Array.isArray(forms) || forms.length < 1 || forms.length > 32) return ''
  const recipe = []
  for (const form of forms) {
    if (!form) return ''
    const base = [form.shape, form.cut === true, form.mirrorX === true]
    if (form.shape === 'tube' || form.shape === 'loft') {
      const rows = form.shape === 'tube' ? form.path : form.sections
      const width = form.shape === 'tube' ? 4 : 5
      if (!Array.isArray(rows) || rows.length < 2 || rows.length > (width === 4 ? 8 : 12)) return ''
      const coordinates = []
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < width) return ''
        const tuple = Array.from({ length: width }, (_, i) => row[i])
        if (!tuple.every((x) => bounded(x, -200, 200))) return ''
        coordinates.push(tuple)
      }
      recipe.push([...base, coordinates])
    } else if (form.shape === 'box' || form.shape === 'ball' || form.shape === 'cylinder') {
      const rotation = form.rotation ?? [0, 0, 0]
      const radius = form.shape === 'box' ? (form.round ?? 0) : 0
      if (
        !vector(form.center, -200, 200) ||
        !vector(form.size, 1, 200) ||
        !vector(rotation, -360, 360) ||
        !bounded(radius, 0, 100)
      )
        return ''
      recipe.push([...base, [...form.center], [...form.size], [...rotation], radius])
    } else return ''
  }
  return JSON.stringify(['photo-fit-v1', recipe])
}

function usableFrame(frame: unknown, exact: boolean): frame is PhotoFitFrame {
  const f = frame as PhotoFitFrame
  return (
    !!f &&
    typeof f === 'object' &&
    (!exact || keysMatch(f, ['cx', 'cy', 'floor', 'scale'])) &&
    vector([f.cx, f.cy, f.floor], -300, 300) &&
    bounded(f.scale, 0.02, 180)
  )
}

function usableGrid(grid: unknown, exact: boolean): grid is PhotoLattice {
  const g = grid as PhotoLattice
  if (
    !g ||
    typeof g !== 'object' ||
    (exact && !keysMatch(g, ['shape', 'spacing', 'origin', 'fadeMM', 'control'])) ||
    !vector(g.shape, 4, 64) ||
    !g.shape.every(Number.isInteger) ||
    !vector(g.origin, -1_000, 1_000) ||
    !bounded(g.spacing, 4, 40) ||
    !bounded(g.fadeMM, 5, 40) ||
    !Array.isArray(g.control)
  )
    return false
  const [x, y, z] = g.shape
  const count = x * y * z
  if (count > maxControls || g.control.length !== count) return false
  for (const v of g.control) {
    if (!vector(v, -4.51, 4.51) || Math.hypot(...v) > 4.51) return false
  }
  return true
}

export function validPhotoFit(design: Design): PhotoFit | undefined {
  const fit = design.photoFit
  if (
    !fit ||
    typeof fit !== 'object' ||
    !keysMatch(fit, ['grid', 'frame', 'source']) ||
    typeof fit.source !== 'string' ||
    !fit.source.length ||
    fit.source.length > maxSourceLength ||
    fit.source !== photoFitSource(design) ||
    !usableFrame(fit.frame, true) ||
    !usableGrid(fit.grid, true)
  )
    return undefined
  return fit
}

function basis(t: number) {
  const u = 1 - t
  return [u ** 3 / 6, (4 - 6 * t ** 2 + 3 * t ** 3) / 6, (4 - 6 * u ** 2 + 3 * u ** 3) / 6, t ** 3 / 6]
}
export function photoWarp(lattice: PhotoLattice, frame: PhotoFitFrame) {
  // The offline rebuild accepts solver receipts with extra provenance fields.
  // Persisted project fits accept only the grid and frame data above.
  if (!usableGrid(lattice, false) || !usableFrame(frame, false))
    throw Error('Invalid photo calibration grid.')
  const { shape, spacing, origin, fadeMM, control } = lattice
  const { cx, cy, floor, scale } = frame
  return (p: XYZ) => {
    const z = (p[2] - floor) * scale
    const coords = [(p[0] - cx) * scale, (p[1] - cy) * scale, z].map((x, k) => (x - origin[k]) / spacing)
    const base = coords.map(Math.floor)
    if (base.some((x, k) => !Number.isInteger(x) || x < 1 || x + 2 >= shape[k]))
      throw Error('Sculpture extends beyond the calibrated grid.')
    const [a, b, c] = coords.map((x, k) => basis(x - base[k]))
    const delta = [0, 0, 0]
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const at = ((base[0] + i - 1) * shape[1] + base[1] + j - 1) * shape[2] + base[2] - 1
        const w = a[i] * b[j]
        for (let k = 0; k < 4; k++) {
          const v = control[at + k],
            q = w * c[k]
          delta[0] += v[0] * q
          delta[1] += v[1] * q
          delta[2] += v[2] * q
        }
      }
    p[0] += delta[0] / scale
    p[1] += delta[1] / scale
    p[2] += (delta[2] * Math.max(0, Math.min(1, z / fadeMM))) / scale
  }
}

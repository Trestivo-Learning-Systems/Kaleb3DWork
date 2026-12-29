import type { XYZ } from '../contracts'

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
type Frame = { cx: number; cy: number; floor: number; scale: number }

function basis(t: number) {
  const u = 1 - t
  return [u ** 3 / 6, (4 - 6 * t ** 2 + 3 * t ** 3) / 6, (4 - 6 * u ** 2 + 3 * u ** 3) / 6, t ** 3 / 6]
}
export function photoWarp(lattice: PhotoLattice, frame: Frame) {
  const { shape, spacing, origin, fadeMM, control } = lattice
  const vector = (v: number[]) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  if (
    !vector(shape) ||
    shape.some((x) => !Number.isInteger(x) || x < 4 || x > 64) ||
    !vector(origin) ||
    !Number.isFinite(spacing) ||
    spacing < 4 ||
    spacing > 40 ||
    !Number.isFinite(fadeMM) ||
    fadeMM < 5 ||
    fadeMM > 40 ||
    !Array.isArray(control) ||
    control.length !== shape[0] * shape[1] * shape[2] ||
    !control.every((v) => vector(v) && Math.hypot(...v) <= 4.51) ||
    ![frame.cx, frame.cy, frame.floor, frame.scale].every(Number.isFinite) ||
    frame.scale <= 0
  )
    throw Error('Invalid photo calibration grid.')
  const { cx, cy, floor, scale } = frame
  return (p: XYZ) => {
    const z = (p[2] - floor) * scale
    const coords = [(p[0] - cx) * scale, (p[1] - cy) * scale, z].map((x, k) => (x - origin[k]) / spacing)
    const base = coords.map(Math.floor)
    if (base.some((x, k) => x < 1 || x + 2 >= shape[k]))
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

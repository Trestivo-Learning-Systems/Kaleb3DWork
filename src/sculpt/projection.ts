import type { Model } from '../geometry'
import type { XYZ } from '../contracts'

export const maskSide = 144
export const maskSpan = maskSide - 10
const n = maskSide,
  span = maskSpan

export type Mask = Uint8Array
export interface PhotoTarget {
  reducedShadows?: boolean
  mask: Mask
  warning?: string
}
export interface Camera {
  azimuth: number
  elevation: number
  distance: number
}

export function perspective(m: Model, c: Camera, stretch: XYZ = [1, 1, 1]) {
  const g = m.stlSolid!
  const pos = g.getAttribute('position'),
    ix = g.index
  const az = (c.azimuth * Math.PI) / 180,
    el = (c.elevation * Math.PI) / 180
  const cs = Math.cos(az),
    sn = Math.sin(az),
    ce = Math.cos(el),
    se = Math.sin(el)
  const dist = c.distance * Math.max(...m.dimensions.map((v, i) => v * stretch[i]))
  const xs = new Float64Array(pos.count),
    ys = new Float64Array(pos.count)
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * stretch[0],
      y = pos.getY(i) * stretch[1],
      z = (pos.getZ(i) - m.dimensions[2] / 2) * stretch[2]
    const away = -x * sn + y * cs,
      lens = 1 / (1 + (away * ce - z * se) / dist)
    const u = (xs[i] = (x * cs + y * sn) * lens),
      v = (ys[i] = -(away * se + z * ce) * lens)
    minX = Math.min(minX, u)
    minY = Math.min(minY, v)
    maxX = Math.max(maxX, u)
    maxY = Math.max(maxY, v)
  }
  const k = span / Math.max(maxX - minX, maxY - minY)
  for (let i = 0; i < pos.count; i++) {
    xs[i] = (xs[i] - (maxX + minX) / 2) * k + n / 2
    ys[i] = (ys[i] - (maxY + minY) / 2) * k + n / 2
  }
  const pixels = new Uint8Array(n * n)
  const count = ix?.count ?? pos.count
  for (let j = 0; j < count; j += 3) {
    let a = ix ? ix.getX(j) : j,
      b = ix ? ix.getX(j + 1) : j + 1,
      d = ix ? ix.getX(j + 2) : j + 2
    if (ys[a] > ys[b]) [a, b] = [b, a]
    if (ys[b] > ys[d]) [b, d] = [d, b]
    if (ys[a] > ys[b]) [a, b] = [b, a]
    for (let y = Math.ceil(ys[a] - 0.5); y + 0.5 < ys[d]; y++) {
      const v = y + 0.5
      const p = v < ys[b] ? a : b,
        q = v < ys[b] ? b : d
      const x = xs[a] + ((v - ys[a]) * (xs[d] - xs[a])) / (ys[d] - ys[a])
      const u = xs[p] + ((v - ys[p]) * (xs[q] - xs[p])) / (ys[q] - ys[p])
      const l = Math.ceil(Math.min(x, u) - 0.5),
        r = Math.floor(Math.max(x, u) - 0.5)
      if (l <= r) pixels.fill(1, y * n + l, y * n + r + 1)
    }
  }
  return pixels
}
export function overlap(a: Mask, b: Mask) {
  let intersection = 0,
    union = 0
  for (let i = 0; i < a.length; i++) {
    intersection += a[i] & b[i]
    union += a[i] | b[i]
  }
  return union ? intersection / union : 0
}

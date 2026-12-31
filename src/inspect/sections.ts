import { Box3, Vector3 } from 'three'
import type { Model } from '../geometry'

export type Point = [number, number, number]
export type Axis = 0 | 1 | 2
export type Segment = [number, number, number, number]
export type Layer = { color: string; segments: Segment[] }
export const dimensions = ['X', 'Y', 'Z'] as const
// Plane normal, then horizontal and vertical axes when viewed from outside.
export const planeAxes: [Axis, Axis][] = [
  [1, 2],
  [0, 2],
  [0, 1],
]
export function extent(model: Model) {
  const bounds = new Box3()
  for (const { geometry } of model.parts) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
  }
  return {
    low: bounds.min.toArray(),
    high: bounds.max.toArray(),
    span: bounds.getSize(new Vector3()).toArray(),
  }
}
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Intersect the actual exported triangles with a half-open plane. A vertex exactly
 * on the plane belongs to one side only, so horizontal faces don't draw diagonals. */
export function section(model: Model, axis: Axis, at: number): Layer[] {
  const [u, v] = planeAxes[axis]
  return model.parts.map(({ geometry: g, color }) => {
    const attr = g.getAttribute('position')
    const ids = g.index?.array
    const count = ids?.length ?? attr.count
    const segments: Segment[] = []
    let priorU = 0,
      priorV = 0,
      have = false
    function crossing(i: number, j: number, a: number, b: number) {
      const f = (at - a) / (b - a)
      const x = attr.getComponent(i, u) * (1 - f) + attr.getComponent(j, u) * f
      const y = attr.getComponent(i, v) * (1 - f) + attr.getComponent(j, v) * f
      if (!have) {
        priorU = x
        priorV = y
        have = true
      } else if (Math.hypot(priorU - x, priorV - y) > 1e-8) segments.push([priorU, priorV, x, y])
    }
    for (let t = 0; t < count; t += 3) {
      const i = ids?.[t] ?? t,
        j = ids?.[t + 1] ?? t + 1,
        k = ids?.[t + 2] ?? t + 2
      const a = attr.getComponent(i, axis),
        b = attr.getComponent(j, axis),
        c = attr.getComponent(k, axis)
      if (a <= at === b <= at && a <= at === c <= at) continue
      have = false
      if (a <= at !== b <= at) crossing(i, j, a, b)
      if (b <= at !== c <= at) crossing(j, k, b, c)
      if (c <= at !== a <= at) crossing(k, i, c, a)
    }
    return { segments, color }
  })
}

/** Orthogonally project a pointer onto the nearest outline within the hit radius. */
export function snap(
  layers: Layer[],
  axis: Axis,
  at: number,
  x: number,
  y: number,
  radius: number,
): Point | undefined {
  const [u, v] = planeAxes[axis]
  let best: Point | undefined
  for (const { segments } of layers)
    for (const [x0, y0, x1, y1] of segments) {
      const a = x1 - x0,
        b = y1 - y0
      const t = Math.max(0, Math.min(1, ((x - x0) * a + (y - y0) * b) / (a * a + b * b)))
      const px = x0 + a * t,
        py = y0 + b * t
      const d = Math.hypot(px - x, py - y)
      if (d <= radius) {
        best = [0, 0, 0]
        best[axis] = at
        best[u] = px
        best[v] = py
        radius = d
      }
    }
  return best
}

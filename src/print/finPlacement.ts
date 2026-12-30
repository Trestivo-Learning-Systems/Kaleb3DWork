import type { BufferGeometry } from 'three'

type Pad = { x: number; y: number; dx: number; dy: number }
export type Fin = {
  pad: Pad
  alongX: boolean
  wallLength: number
  height: number
  teeth: { x: number; y: number; z: number }[]
}

export function finSize(nozzle: number) {
  if (![0.2, 0.25, 0.4, 0.6].includes(nozzle))
    throw Error('Try a profile with a 0.2, 0.25, 0.4 or 0.6 mm nozzle for this experiment.')
  return {
    wall: 2.1 * nozzle,
    foot: Math.max(5, nozzle * 14),
    base: 1.5 * nozzle,
    tip: 1.45 * nozzle,
    bite: 0.55 * nozzle,
    gap: Math.max(1.2, 3.5 * nozzle),
  }
}

// First surface seen looking straight up from the plate. Hidden ceilings, holes
// and ledges above another part aren't candidates, even if they face down.
export function placements(g: BufferGeometry, nozzle: number) {
  const size = finSize(nozzle)
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!
  const step = Math.max(0.8, nozzle * 2, (max.x - min.x) / 256, (max.y - min.y) / 256)
  const nx = Math.floor((max.x - min.x) / step),
    ny = Math.floor((max.y - min.y) / step)
  const z = new Float64Array(nx * ny).fill(Infinity),
    lean = new Float32Array(nx * ny)
  const vx = (i: number) => (i - (nx - 1) / 2) * step,
    vy = (j: number) => (j - (ny - 1) / 2) * step
  const pos = g.getAttribute('position'),
    ix = g.index!
  let budget = 12_000_000
  for (let t = 0; t < ix.count; t += 3) {
    const a = ix.getX(t),
      b = ix.getX(t + 1),
      c = ix.getX(t + 2)
    const x = pos.getX(a),
      y = pos.getY(a),
      h = pos.getZ(a)
    const u = pos.getX(b) - x,
      v = pos.getY(b) - y,
      w = pos.getZ(b) - h
    const p = pos.getX(c) - x,
      q = pos.getY(c) - y,
      r = pos.getZ(c) - h
    const det = u * q - v * p
    if (det >= -1e-10) continue
    const down = -det / Math.hypot(v * r - w * q, w * p - u * r, det)
    const i0 = Math.max(0, Math.ceil((x + Math.min(0, u, p) - vx(0)) / step - 1e-7))
    const i1 = Math.min(nx - 1, Math.floor((x + Math.max(0, u, p) - vx(0)) / step + 1e-7))
    const j0 = Math.max(0, Math.ceil((y + Math.min(0, v, q) - vy(0)) / step - 1e-7))
    const j1 = Math.min(ny - 1, Math.floor((y + Math.max(0, v, q) - vy(0)) / step + 1e-7))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        if (--budget < 0) throw Error('This shape needs a smaller mesh for a fin preview.')
        const dx = vx(i) - x,
          dy = vy(j) - y
        const s = (dx * q - dy * p) / det,
          k = (dy * u - dx * v) / det
        if (s < -1e-7 || k < -1e-7 || s + k > 1 + 1e-7) continue
        const f = j * nx + i,
          height = h + s * w + k * r
        if (height < z[f]) {
          z[f] = height
          lean[f] = down
        }
      }
  }
  const options: { fin: Fin; score: number }[] = []
  // Seek near-level strips in either direction. Limit the height and length
  // of an unsupported wall, and require a route out to one side of the plate.
  for (const alongX of [true, false]) {
    const n = alongX ? nx : ny,
      rows = alongX ? ny : nx
    const at = (i: number, j: number) => (alongX ? j * nx + i : i * nx + j)
    const xy = (i: number, j: number) => (alongX ? { x: vx(i), y: vy(j) } : { x: vx(j), y: vy(i) })
    const maxRun = Math.floor(26 / step)
    const minRun = Math.ceil(Math.max(7, 16 * nozzle) / step)
    const good = (f: number) =>
      lean[f] >= 0.7 && z[f] >= size.base + size.gap + 2 && z[f] <= Math.min(72, size.wall * 80)
    for (let j = 0; j < rows; j++) {
      for (let start = 0; start < n;) {
        const f = at(start, j)
        if (!good(f)) {
          start++
          continue
        }
        let low = z[f],
          high = z[f],
          end = start + 1
        for (; end < n && end - start < maxRun; end++) {
          const k = at(end, j)
          if (!good(k) || Math.max(high, z[k]) - Math.min(low, z[k]) > 1.5) break
          low = Math.min(low, z[k])
          high = Math.max(high, z[k])
        }
        const first = start
        start = end
        if (end - first < minRun) continue
        const height = low - size.gap
        const clear = (dir: number) => {
          for (let l = j + dir; l >= 0 && l < rows; l += dir)
            for (let i = first; i < end; i++) if (z[at(i, l)] < height + nozzle) return false
          return true
        }
        if (!clear(1) && !clear(-1)) continue
        const length = (end - first) * step
        if (height > length * 4) continue
        const mid = (first + end - 1) / 2
        const pad = {
          ...xy(mid, j),
          dx: alongX ? length + 2 : size.foot,
          dy: alongX ? size.foot : length + 2,
        }
        const count = Math.max(2, Math.ceil(length / 6))
        const teeth = Array.from({ length: count }, (_, t) => {
          const i = Math.round(first + 0.5 + (end - first - 2) * (t / (count - 1)))
          return { ...xy(i, j), z: z[at(i, j)] }
        })
        // Prefer a little material on either side of the teeth.
        const inside =
          j > 0 &&
          j + 1 < rows &&
          [j - 1, j + 1].every((l) =>
            teeth.every((_, t) => {
              const i = Math.round(first + 0.5 + (end - first - 2) * (t / (count - 1)))
              return Math.abs(z[at(i, l)] - low) < 2
            }),
          )
        if (!inside) continue
        const score = length + lean[f] * 4 - (high - low) - Math.min(j, rows - 1 - j) * 0.025
        options.push({ fin: { pad, alongX, wallLength: length, height, teeth }, score })
      }
    }
  }
  return options.sort((a, b) => b.score - a.score).map((v) => v.fin)
}

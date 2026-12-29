import { Box3, Vector3, type BufferGeometry } from 'three'
import type { Design, SculptForm, XYZ } from '../contracts'
import { buildModel, exportStl, type Model } from '../geometry'
import { drawForm } from './draft'
import type { Outline } from './outline'
import { oneSubject } from '../geometry/outlineBody'

// Two upright, mutually perpendicular views. Do not compare oblique pictures.
// Sizing both views by one height preserves the measured width/depth ratio.
const N = 160,
  pixels = N * N,
  middle = N / 2,
  span = N - 14
type Mask = Uint8Array
type Pair = [Mask, Mask]
type Frame = { center: XYZ; k: number }
const empty = (): Pair => [new Uint8Array(pixels), new Uint8Array(pixels)]
const heading = (q: number) => ((q + 4) % 4) as 0 | 1 | 2 | 3
const axes = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]
export function targets(front: Outline, side: Outline) {
  if (!oneSubject(front) || !oneSubject(side)) return
  const ratio = Math.max(front.width / front.height, side.width / side.height, 1)
  if (ratio > 5 || Math.min(front.width / front.height, side.width / side.height) < 0.15) return
  const t = empty()
  for (const [i, picture] of [front, side].entries()) {
    const k = (ratio * picture.height) / span
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const a = Math.floor(picture.left + picture.width / 2 + (x + 0.5 - middle) * k)
        const b = Math.floor(picture.top + picture.height / 2 + (y + 0.5 - middle) * k)
        if (a >= 0 && a < picture.totalWidth && b >= 0 && b < picture.totalHeight)
          t[i][y * N + x] = picture.mask[b * picture.totalWidth + a]
      }
  }
  return t
}
// Scan-convert the final fused triangles, including any real openings.
// There is no camera zoom, perspective distortion, lighting or grid in the test.
function project(g: BufferGeometry, frame: Frame, q: number, mirror: number, out: Pair, clip = false) {
  const a = g.getAttribute('position'),
    index = g.index
  const [cx, cy, cz] = frame.center,
    k = frame.k
  const x = new Float32Array(a.count),
    y = new Float32Array(a.count)
  for (let i = 0; i < a.count; i++) y[i] = middle - (a.getZ(i) - cz) * k
  const bottom = clip ? Math.min(N - 1, Math.floor(middle + cz * k - 0.5)) : N - 1
  for (let face = 0; face < 2; face++) {
    const [dx, dy] = axes[heading(face - q)]
    for (let i = 0; i < a.count; i++)
      x[i] = middle + k * ((mirror * a.getX(i) - cx) * dx + (a.getY(i) - cy) * dy)
    for (let i = 0; i < (index?.count ?? a.count); i += 3) {
      const p = index ? index.getX(i) : i,
        b = index ? index.getX(i + 1) : i + 1,
        c = index ? index.getX(i + 2) : i + 2
      const low = Math.max(0, Math.ceil(Math.min(y[p], y[b], y[c]) - 0.5))
      const high = Math.min(bottom, Math.floor(Math.max(y[p], y[b], y[c]) - 0.5))
      for (let row = low; row <= high; row++) {
        const v = row + 0.5
        let lo = Infinity,
          hi = -Infinity
        for (let j = 0; j < 3; j++) {
          const l = j === 0 ? p : j === 1 ? b : c,
            r = j === 0 ? b : j === 1 ? c : p
          if (y[l] > v === y[r] > v) continue
          const u = x[l] + ((x[r] - x[l]) * (v - y[l])) / (y[r] - y[l])
          if (u < lo) lo = u
          if (u > hi) hi = u
        }
        const left = Math.max(0, Math.ceil(lo - 0.5)),
          right = Math.min(N - 1, Math.floor(hi - 0.5))
        if (left <= right) out[face].fill(1, row * N + left, row * N + right + 1)
      }
    }
  }
}
function score(m: Mask, t: Mask, other?: Mask) {
  let both = 0,
    either = 0
  for (let i = 0; i < pixels; i++) {
    const seen = m[i] | (other?.[i] ?? 0)
    both += seen & t[i]
    either += seen | t[i]
  }
  return either ? both / either : 0
}
export function match(model: Model, t: Pair, turn = 0) {
  const pair = empty()
  project(
    model.stlSolid!,
    { center: [0, 0, model.dimensions[2] / 2], k: span / Math.max(...model.dimensions) },
    turn,
    1,
    pair,
  )
  const front = score(pair[0], t[0]),
    right = score(pair[1], t[1])
  return { front, right, mean: (front + right) / 2, pair }
}
function suggestedTurn(model: Model, t: Pair) {
  const a = match(model, t)
  let best = a,
    turn = 0
  for (let q = 1; q < 4; q++) {
    const b = match(model, t, q)
    if (
      b.mean > best.mean + 0.005 &&
      b.mean > a.mean + 0.04 &&
      b.front >= a.front - 0.015 &&
      b.right >= a.right - 0.015
    ) {
      best = b
      turn = q
    }
  }
  return turn
}
// Keep the AI plan editable. Fit broad features in the draft projection.
// Only enlarge a feature, never shrink a joint or move a hole. The tentative
// fit must subsequently pass the full build and improve the actual silhouettes.
function vary(design: Design, t: Pair) {
  const forms = structuredClone(design.sculpt!.forms)
  if (forms.some((f) => f.cut)) return
  const q = design.heading || 0
  const bounds = new Box3()
  const cache = forms.map((f) => {
    const pieces = drawForm(f)
    for (const g of pieces) {
      g.computeBoundingBox()
      const box = g.boundingBox!
      bounds.union(box)
      if (f.mirrorX)
        bounds.union(
          new Box3(
            new Vector3(-box.max.x, box.min.y, box.min.z),
            new Vector3(-box.min.x, box.max.y, box.max.z),
          ),
        )
    }
    return pieces
  })
  bounds.min.z = Math.max(0, bounds.min.z)
  const longest = Math.max(...bounds.getSize(new Vector3()).toArray())
  const frame: Frame = { center: bounds.getCenter(new Vector3()).toArray(), k: span / longest }
  const shape = (f: SculptForm, geometries = drawForm(f)) => {
    const m = empty()
    for (const g of geometries) {
      project(g, frame, q, 1, m, true)
      if (f.mirrorX) project(g, frame, q, -1, m, true)
      g.dispose()
    }
    return m
  }
  const masks = forms.map((f, i) => shape(f, cache[i]))
  const labels: string[] = []
  for (let i = 0; i < forms.length; i++) {
    const f = forms[i]
    if (!('size' in f) || Math.max(...f.size) < longest * 0.18) continue
    const other = empty()
    for (let j = 0; j < masks.length; j++)
      if (j !== i) for (let v = 0; v < 2; v++) for (let p = 0; p < pixels; p++) other[v][p] |= masks[j][v][p]
    const merit = (a: Pair) => score(a[0], t[0], other[0]) + score(a[1], t[1], other[1])
    let best = merit(masks[i]),
      changed = false
    const initial = [...f.size]
    for (const ax of [0, 1, 2]) {
      for (const ratio of [1.08, 1.16, 1.24]) {
        const newSize = Math.round(initial[ax] * ratio * 100) / 100
        if (newSize > 200) continue
        const proposal = structuredClone(f)
        proposal.size[ax] = newSize
        const m = shape(proposal),
          value = merit(m)
        if (value > best + 0.003) {
          masks[i] = m
          best = value
          f.size[ax] = newSize
          changed = true
        }
      }
    }
    if (changed) labels.push(f.label)
  }
  if (labels.length) return { design: { ...design, sculpt: { ...design.sculpt!, forms } }, labels }
}
export async function findFit(model: Model, t: Pair) {
  if (!model.design.sculpt) return
  const turn = suggestedTurn(model, t)
  const design = { ...model.design, heading: heading((model.design.heading || 0) + turn) }
  const before = match(model, t)
  let best = match(model, t, turn)
  const proposed = vary(design, t)
  let choice: Model | undefined,
    labels: string[] = []
  if (proposed) {
    try {
      const built = await buildModel(proposed.design)
      exportStl(built)
      const b = match(built, t)
      if (
        b.mean > best.mean + 0.005 &&
        b.right >= best.right - 0.003 &&
        b.front >= best.front - 0.003 &&
        b.front >= before.front - 0.003 &&
        b.right >= before.right - 0.003
      ) {
        best = b
        choice = built
        labels = proposed.labels
      }
    } catch {
      /* Drop the entire candidate on failure. Never patch it or discard components. */
    }
  }
  if (!choice && turn) {
    const rotated = await buildModel(design)
    exportStl(rotated)
    const b = match(rotated, t)
    if (b.front < before.front - 0.003 || b.right < before.right - 0.003) return
    best = b
    choice = rotated
  }
  if (choice) return { model: choice, turn, labels, before, after: best }
}
export function diagram(t: Mask, m: Mask) {
  const canvas = document.createElement('canvas')
  canvas.width = N
  canvas.height = N
  const ctx = canvas.getContext('2d')!,
    data = ctx.createImageData(N, N)
  const palette = [
    [245, 250, 252, 255],
    [219, 72, 121, 255],
    [72, 116, 223, 255],
    [19, 145, 134, 255],
  ]
  for (let i = 0; i < pixels; i++) data.data.set(palette[t[i] + 2 * m[i]], 4 * i)
  ctx.putImageData(data, 0, 0)
  return canvas.toDataURL()
}

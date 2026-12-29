// Perspective outline diagnostics for real photographs. The camera is estimated once
// from the first mesh, then locked for every candidate. This is not a depth scan.
import { studioMask } from './studioMask'
import type { Model } from '../geometry'
import type { XYZ, SculptRequest } from '../contracts'
import { extractPhotoMask, type PhotoMask } from './photoMask'
const n = 144,
  span = n - 10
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
export type Registration = { targets: PhotoTarget[]; cameras: Camera[] }
export type Agreement = { scores: number[]; mean: number; images: Mask[] }
export function targetFromPixels(
  data: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  sensitivity = 50,
): PhotoTarget | undefined {
  const item = extractPhotoMask(data, w, h, sensitivity, true)
  if (!item || item.confidence < 0.68) return
  return normalizedTarget(item, w, h)
}
export function normalizedTarget(item: PhotoMask, w: number, h: number): PhotoTarget {
  const [l, t, width, height] = item.box
  const scale = Math.max(width, height) / span
  const mask = new Uint8Array(n * n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = Math.floor(l + width / 2 + (x + 0.5 - n / 2) * scale),
        b = Math.floor(t + height / 2 + (y + 0.5 - n / 2) * scale)
      if (a >= 0 && b >= 0 && a < w && b < h) mask[y * n + x] = item.mask[b * w + a]
    }
  return { mask, warning: item.confidence < 0.8 ? item.reason : undefined }
}
export function previewTarget(data: Uint8ClampedArray | Uint8Array, w: number, h: number, sensitivity = 50) {
  const standard = targetFromPixels(data, w, h, sensitivity)
  if (standard) return standard
  const reduced = studioMask(data, w, h)
  if (reduced) return { ...normalizedTarget(reduced, w, h), reducedShadows: true }
}

export function confirmedTargets(targets: (PhotoTarget | undefined)[], confirmed: boolean) {
  return targets.map((t) => (t?.reducedShadows && !confirmed ? undefined : t))
}
export async function photoTarget(src: string, sensitivity = 50, showShadowPreview = false) {
  const img = new Image()
  img.src = src
  await img.decode()
  const c = document.createElement('canvas')
  const k = Math.min(1, 420 / Math.max(img.width, img.height))
  const w = (c.width = Math.max(1, Math.round(img.width * k))),
    h = (c.height = Math.max(1, Math.round(img.height * k)))
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const detect = showShadowPreview ? previewTarget : targetFromPixels
  return detect(ctx.getImageData(0, 0, w, h).data, w, h, sensitivity)
}
// An angled picture can establish projected proportions and asymmetry, but
// cannot tell us physical depth. Use the same trusted mask as the fit check.
export function projectedGuidance(target: PhotoTarget | undefined) {
  if (!target || target.warning || target.mask.length !== n * n) return ''
  let left = n,
    right = -1,
    top = n,
    bottom = -1
  const rows: [number, number][] = Array.from({ length: n }, () => [n, -1])
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!target.mask[y * n + x]) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      rows[y][0] = Math.min(rows[y][0], x)
      rows[y][1] = Math.max(rows[y][1], x)
    }
  const width = right - left + 1,
    height = bottom - top + 1
  if (width < 20 || height < 20 || left < 2 || top < 2 || right >= n - 2 || bottom >= n - 2) return ''
  const cuts = [10, 30, 50, 70, 90]
  const spans = []
  for (const cut of cuts) {
    const y = top + Math.round(((height - 1) * cut) / 100)
    const band = rows.slice(y - 1, y + 2)
    if (band.some(([a, b]) => a > b)) return ''
    const edge = (k: 0 | 1) => band.map((pair) => pair[k]).sort((a, b) => a - b)[1]
    const a = Math.round((100 * (edge(0) - left)) / (width - 1))
    const b = Math.round((100 * (edge(1) - left)) / (width - 1))
    spans.push(a + '–' + b)
  }
  return (
    'Main photo silhouette only. Projected width/height ' +
    (width / height).toFixed(2) +
    '. At ' +
    cuts.join('/') +
    '% down the subject, outer left–right spans (% of subject width) are ' +
    spans.join(', ') +
    '. Gaps may lie inside spans. Depth and scale unknown.'
  )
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
export function compareMesh(model: Model, r: Registration, stretch?: XYZ): Agreement {
  const images = r.cameras.map((c) => perspective(model, c, stretch))
  const scores = images.map((m, i) => overlap(m, r.targets[i].mask))
  return { images, scores, mean: scores.reduce((s, v) => s + v, 0) / scores.length }
}
export function registerPhotos(
  model: Model,
  view: SculptRequest['view'],
  front?: PhotoTarget,
  right?: PhotoTarget,
) {
  if (!front || !model.stlSolid) return
  const targets = [front, ...(right ? [right] : [])]
  let best: Registration | undefined,
    merit = 0
  // Approximate handheld elevation, with right view 90° from the main
  // presentation for straight-on pictures. Angled photos may face either way.
  const angles = view === 'angle' ? [-55, -38, -22, 22, 38, 55, 0] : [0, -6, 6]
  for (const elevation of [8, 0, 16, 26, 36])
    for (const azimuth of angles) {
      const cameras = [{ azimuth, elevation, distance: 6 }]
      if (right) cameras.push({ azimuth: view === 'front' ? azimuth + 90 : 90, elevation, distance: 6 })
      const r = { targets, cameras },
        fit = compareMesh(model, r)
      // Avoid explaining a wrong seat height or a short pedestal by tipping
      // a straight-on camera into an implausible overhead view.
      const score = fit.mean - (view === 'front' ? 0.0018 : 0.0004) * Math.abs(elevation - 8)
      if (score > merit) {
        best = r
        merit = score
      }
    }
  return best
}
export const improves = (before: Agreement, after: Agreement) =>
  after.mean > before.mean + 0.002 && before.scores.every((s, i) => after.scores[i] >= s - 0.004)
export function explainFit(r: Registration, fit: Agreement) {
  const lines = fit.images.map((m, i) => {
    const t = r.targets[i].mask
    const segments = ['top', 'middle', 'bottom'].map((s, j) => {
      let missing = 0,
        extra = 0,
        area = 0,
        sumTarget = 0,
        sumMesh = 0
      for (let k = (j * n * n) / 3; k < ((j + 1) * n * n) / 3; k++) {
        area += t[k]
        missing += t[k] && !m[k] ? 1 : 0
        extra += m[k] && !t[k] ? 1 : 0
        sumTarget += t[k] * (k % n)
        sumMesh += m[k] * (k % n)
      }
      if (!area) return s + (extra ? ' has extra material' : ' clear')
      const width = area + extra - missing
      const shift = width ? sumTarget / area - sumMesh / width : 0
      return (
        s +
        ' missing ' +
        Math.round((100 * missing) / area) +
        '%, excess ' +
        Math.round((100 * extra) / area) +
        '%' +
        (Math.abs(shift) < 1 ? '' : shift > 0 ? ', target farther right' : ', target farther left')
      )
    })
    return (
      (i ? 'Right' : 'Main') +
      ' outline overlap ' +
      Math.round(fit.scores[i] * 100) +
      '%. ' +
      segments.join('. ')
    )
  })
  return 'Estimated perspective only. Use the actual photos to check. ' + lines.join('. ')
}
export function comparisonImage(target: Mask, mesh: Mask) {
  const canvas = document.createElement('canvas')
  canvas.width = n
  canvas.height = n
  const ctx = canvas.getContext('2d')!,
    pixels = ctx.createImageData(n, n)
  const colors = [
    [244, 248, 252, 255],
    [226, 81, 113, 255],
    [75, 105, 220, 255],
    [14, 141, 130, 255],
  ]
  for (let i = 0; i < target.length; i++) pixels.data.set(colors[target[i] + mesh[i] * 2], i * 4)
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}

// Compare sweep lines in the most mismatched image. Both masks have been
// centered and scaled to the same longest extent, not stretched to the same box.
export function explainRows(r: Registration, fit: Agreement) {
  const i = fit.scores.indexOf(Math.min(...fit.scores))
  const leftRight = (mask: Mask, y: number) => {
    let l = n,
      h = -1
    for (let x = 0; x < n; x++)
      if (mask[n * y + x]) {
        l = Math.min(l, x)
        h = x
      }
    return h < 0
      ? 'none'
      : Math.round((100 * (l - n / 2)) / span) + '..' + Math.round((100 * (h - n / 2)) / span)
  }
  let lo = n,
    hi = 0
  const mask = r.targets[i].mask
  for (let j = 0; j < mask.length; j++)
    if (mask[j]) {
      lo = Math.min(lo, Math.floor(j / n))
      hi = Math.max(hi, Math.floor(j / n))
    }
  const rows = [10, 25, 40, 55, 70, 85, 95].map((v) => {
    const y = Math.round(lo + ((hi - lo) * v) / 100)
    return v + ': ' + leftRight(mask, y) + ' vs ' + leftRight(fit.images[i], y)
  })
  return (
    (i ? 'Right side (+Y is right)' : 'Main view') +
    ' needs the most work. At % down from top, photo vs mesh horizontal edges (% of long side from center). ' +
    rows.join('; ') +
    '. Correct misplaced silhouettes first. Move attached pieces together.'
  )
}

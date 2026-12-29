import { extractPhotoMask } from './photoMask'
import type { PhotoMask } from './photoMask'
export type SpinImage = PhotoMask & { w: number; h: number }
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]
// The capture guide uses a plain backdrop. Support blue/green turntable
// backgrounds (including a darker horizon) and tight, catalog-style crops.
export function spinMask(
  data: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
  sensitivity = 50,
  close = false,
): SpinImage {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 32 ||
    h < 32 ||
    w > 480 ||
    h > 480 ||
    data.length !== w * h * 4 ||
    !Number.isFinite(sensitivity) ||
    sensitivity < 0 ||
    sensitivity > 100
  )
    throw Error('Choose a clear photo of at least 32 pixels on each side.')
  const corners: number[] = []
  const a = Math.max(3, Math.round(Math.min(w, h) * 0.07))
  for (let y = 0; y < a; y++)
    for (let x = 0; x < a; x++)
      for (const yy of [y, h - 1 - y]) for (const xx of [x, w - 1 - x]) corners.push(4 * (yy * w + xx))
  const [r, g, b] = [0, 1, 2].map((k) => median(corners.map((i) => data[i + k])))
  const distance = (i: number) => Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b)
  const spread = median(corners.map(distance))
  const blue = b > Math.max(r, g) * 1.45 && b > 65,
    green = g > Math.max(r, b) * 1.45 && g > 65
  const key = blue || green
  const dark = Math.max(r, g, b) < 63
  if (!key && !dark) {
    const normal = extractPhotoMask(data, w, h, sensitivity, true)
    if (normal && normal.confidence >= 0.68) return { ...normal, w, h }
  }
  if (!key && spread > 23) throw Error('Try a smoother background that stands out from the object.')
  const n = w * h,
    src = new Uint8Array(n),
    mask = new Uint8Array(n)
  const threshold = Math.max(dark ? 26 : 32, Math.min(60, spread * 4 + 6)) * (1.45 - 0.009 * sensitivity)
  for (let i = 0; i < n; i++) {
    const j = 4 * i
    const channel = data[j + (blue ? 2 : 1)],
      other = Math.max(data[j], data[j + (blue ? 1 : 2)])
    const outside = key ? channel > other * (1.07 + sensitivity * 0.0022) + 4 : distance(j) < threshold
    if (!outside) src[i] = 1
  }
  // Isolated pixel noise can come from JPEG ringing around silhouettes.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      let count = 0,
        area = 0
      for (let v = Math.max(0, y - 1); v <= Math.min(y + 1, h - 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(x + 1, w - 1); u++) {
          count += src[v * w + u]
          area++
        }
      if (count * 2 >= area + (src[i] ? 0 : 1)) mask[i] = 1
    }
  // Close tiny gaps caused by dark painted bands on a dark backdrop.
  // Do this before counting islands so two distinct objects still fail.
  if (close && dark && !key) {
    const radius = Math.max(1, Math.min(3, Math.round(Math.min(w, h) * 0.014)))
    const initial = mask.slice()
    for (const expand of [1, 0]) {
      const bits = mask.slice()
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (
            bits[y * w + x] === expand ||
            (!expand && (x < radius || y < radius || x >= w - radius || y >= h - radius))
          )
            continue
          search: for (let v = Math.max(0, y - radius); v <= Math.min(h - 1, y + radius); v++)
            for (let u = Math.max(0, x - radius); u <= Math.min(w - 1, x + radius); u++)
              if (bits[v * w + u] === expand) {
                mask[y * w + x] = expand
                break search
              }
        }
    }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (x < radius || y < radius || x >= w - radius || y >= h - radius)
          mask[y * w + x] = initial[y * w + x]
  }
  const groups: number[][] = []
  const seen = new Uint8Array(n)
  for (let start = 0; start < n; start++) {
    if (!mask[start] || seen[start]) continue
    const q = [start]
    seen[start] = 1
    for (let t = 0; t < q.length; t++) {
      const j = q[t],
        x = j % w,
        y = Math.floor(j / w)
      for (let v = Math.max(0, y - 1); v <= Math.min(y + 1, h - 1); v++)
        for (let u = Math.max(0, x - 1); u <= Math.min(x + 1, w - 1); u++) {
          const i = v * w + u
          if (mask[i] && !seen[i]) {
            q.push(i)
            seen[i] = 1
          }
        }
    }
    groups.push(q)
  }
  groups.sort((a, b) => b.length - a.length)
  const primary = groups[0]
  if (!primary || primary.length < n * 0.02 || primary.length > n * 0.92)
    throw Error('I cannot see the object clearly. Try a contrasting backdrop.')
  if (groups.slice(1).reduce((s, g) => s + g.length, 0) > Math.max(18, primary.length * 0.035)) {
    if (!close && dark && !key) return spinMask(data, w, h, sensitivity, true)
    throw Error('I found more than one shape. Take a picture of just one object.')
  }
  let l = w,
    t = h,
    right = 0,
    bottom = 0,
    border = 0
  mask.fill(0)
  for (const i of primary) {
    const x = i % w,
      y = Math.floor(i / w)
    mask[i] = 1
    l = Math.min(l, x)
    t = Math.min(t, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
    if (x === 0 || x === w - 1 || y === 0 || y === h - 1) border++
  }
  if (border > (w + h) * 0.26) throw Error('Part of the object might be cut off. Step back a little.')
  const tight = l < 2 || t < 2 || right >= w - 2 || bottom >= h - 2
  return {
    w,
    h,
    mask,
    box: [l, t, right - l + 1, bottom - t + 1],
    confidence: tight ? 0.74 : 0.88,
    reason: tight ? 'Check the edges. Use the cropped option if zoom varies.' : 'Check the outline.',
  }
}

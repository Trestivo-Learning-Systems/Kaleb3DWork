// A last resort for a single object on a plain, light, neutral sweep. Compare
// color against each row's edges so a gray floor reflection contributes less.
// This is a viewing aid only. Never feed it to a tracing or spin builder.
import { extractPhotoMask } from './photoMask'

export function studioMask(data: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 20 ||
    h < 20 ||
    w > 480 ||
    h > 480 ||
    data.length !== w * h * 4
  )
    return
  let low = 255,
    high = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x > 1 && y > 1 && x < w - 2 && y < h - 2) continue
      const i = (y * w + x) * 4
      const a = Math.min(data[i], data[i + 1], data[i + 2]),
        b = Math.max(data[i], data[i + 1], data[i + 2])
      if (data[i + 3] < 245 || a < 112 || b - a > 32) return
      low = Math.min(low, a)
      high = Math.max(high, b)
    }
  if (high - low > 105) return
  const contrast = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) {
    const start = y * w * 4,
      end = start + (w - 1) * 4
    for (let x = 0; x < w; x++) {
      const i = start + x * 4
      let min = 255,
        max = -255,
        sum = 0
      for (let k = 0; k < 3; k++) {
        const left = (data[start + k] + data[start + 4 + k]) / 2
        const right = (data[end + k] + data[end - 4 + k]) / 2
        const diff = data[i + k] - (left + ((right - left) * x) / (w - 1))
        min = Math.min(min, diff)
        max = Math.max(max, diff)
        sum += diff
      }
      const shift = sum / 3
      const value = Math.round(
        Math.min(255, Math.max(0, max - min - 4, (shift - 22) * 0.6, (-shift - 68) * 0.6)),
      )
      const j = (y * w + x) * 3
      contrast[j] = contrast[j + 1] = contrast[j + 2] = value
    }
  }
  const mask = extractPhotoMask(contrast, w, h, 20)
  if (!mask || mask.confidence < 0.8 || mask.box[2] < w * 0.15 || mask.box[3] < h * 0.15) return
  return mask
}

/**
 * Conservative foreground extraction for a single, isolated object photograph.
 * Input pixels are row-major RGB or RGBA bytes. The routine deliberately refuses
 * ambiguous scenes instead of guessing which of several real objects to discard.
 */
export type PhotoMask = {
  mask: Uint8Array
  confidence: number
  reason: string
  box: [left: number, top: number, width: number, height: number]
}

type Point = { x: number; y: number; rgb: [number, number, number] }

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const median = (values: number[]) => {
  if (!values.length) return 0
  values.sort((a, b) => a - b)
  const m = values.length >> 1
  return values.length % 2 ? values[m] : (values[m - 1] + values[m]) / 2
}

/** Fit a gently changing background color using only the image perimeter. */
function fitBackground(points: Point[], w: number, h: number) {
  let keep = points
  let coeffs: number[][] = []
  const solve = (samples: Point[], channel: number) => {
    // Least squares for color = a + bx*x + by*y, with normalized coordinates.
    let xx = 0,
      xy = 0,
      yy = 0,
      sx = 0,
      sy = 0,
      n = 0
    let xc = 0,
      yc = 0,
      cc = 0
    for (const p of samples) {
      const x = p.x / Math.max(1, w - 1) - 0.5
      const y = p.y / Math.max(1, h - 1) - 0.5
      const c = p.rgb[channel]
      xx += x * x
      xy += x * y
      yy += y * y
      sx += x
      sy += y
      xc += x * c
      yc += y * c
      cc += c
      n++
    }
    // Solve the 3x3 normal system with pivoted Gauss-Jordan elimination.
    const a = [
      [n, sx, sy, cc],
      [sx, xx, xy, xc],
      [sy, xy, yy, yc],
    ]
    for (let col = 0; col < 3; col++) {
      let pivot = col
      for (let row = col + 1; row < 3; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row
      ;[a[col], a[pivot]] = [a[pivot], a[col]]
      const div = a[col][col]
      if (Math.abs(div) < 1e-9) return [cc / Math.max(1, n), 0, 0]
      for (let j = col; j < 4; j++) a[col][j] /= div
      for (let row = 0; row < 3; row++)
        if (row !== col) {
          const f = a[row][col]
          for (let j = col; j < 4; j++) a[row][j] -= f * a[col][j]
        }
    }
    return [a[0][3], a[1][3], a[2][3]]
  }
  for (let pass = 0; pass < 3; pass++) {
    coeffs = [0, 1, 2].map((c) => solve(keep, c))
    if (pass === 2 || keep.length < 16) break
    const errors = keep.map((p) => {
      const x = p.x / Math.max(1, w - 1) - 0.5,
        y = p.y / Math.max(1, h - 1) - 0.5
      return Math.hypot(...coeffs.map((a, c) => p.rgb[c] - (a[0] + a[1] * x + a[2] * y)))
    })
    const mid = median([...errors])
    const cutoff = mid + Math.max(5, median(errors.map((e) => Math.abs(e - mid))) * 2.5)
    keep = keep.filter((_, i) => errors[i] <= cutoff)
  }
  return (x: number, y: number) => {
    const nx = x / Math.max(1, w - 1) - 0.5,
      ny = y / Math.max(1, h - 1) - 0.5
    return coeffs.map((a) => clamp(a[0] + a[1] * nx + a[2] * ny, 0, 255)) as [number, number, number]
  }
}

function components(mask: Uint8Array, w: number, h: number) {
  const visited = new Uint8Array(mask.length)
  const found: {
    pixels: number[]
    left: number
    top: number
    right: number
    bottom: number
    edge: number
  }[] = []
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || visited[start]) continue
    const queue = [start]
    visited[start] = 1
    let head = 0,
      left = w,
      top = h,
      right = -1,
      bottom = -1,
      edge = 0
    while (head < queue.length) {
      const i = queue[head++],
        x = i % w,
        y = Math.floor(i / w)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge++
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const xx = x + dx,
            yy = y + dy
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
          const j = yy * w + xx
          if (mask[j] && !visited[j]) {
            visited[j] = 1
            queue.push(j)
          }
        }
    }
    found.push({ pixels: queue, left, top, right, bottom, edge })
  }
  return found.sort((a, b) => b.pixels.length - a.pixels.length)
}

/** Extract one confident object silhouette from a 1–480px RGB/RGBA image. */
export function extractPhotoMask(
  data: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
  sensitivity = 50,
  allowTightFraming = false,
): PhotoMask | undefined {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 8 || h < 8 || w > 480 || h > 480) return undefined
  const pixels = w * h
  const channels = data.length === pixels * 4 ? 4 : data.length === pixels * 3 ? 3 : 0
  if (!channels || !Number.isFinite(sensitivity)) return undefined
  sensitivity = clamp(sensitivity, 0, 100)
  const rgbAt = (i: number): [number, number, number] => [
    data[i * channels],
    data[i * channels + 1],
    data[i * channels + 2],
  ]
  const border: Point[] = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) border.push({ x, y, rgb: rgbAt(y * w + x) })
    }
  const bg = fitBackground(border, w, h)
  const borderResidual = border.map((p) => {
    const b = bg(p.x, p.y)
    return Math.hypot(p.rgb[0] - b[0], p.rgb[1] - b[1], p.rgb[2] - b[2])
  })
  const residualMedian = median([...borderResidual])
  const residualMad = median(borderResidual.map((d) => Math.abs(d - residualMedian)))
  // A varying plane models illumination gradients, not textured scenery.
  if (residualMad > 16 || residualMedian > 28) return undefined
  const threshold = clamp(
    Math.max(16, residualMedian + 5 * residualMad + 3) * (1.35 - sensitivity * 0.008),
    8,
    54,
  )
  const raw = new Uint8Array(pixels)
  let contrastMax = 0,
    foregroundCount = 0
  for (let i = 0; i < pixels; i++) {
    const x = i % w,
      y = Math.floor(i / w),
      c = rgbAt(i),
      b = bg(x, y)
    const d = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])
    if (d > threshold) {
      raw[i] = 1
      foregroundCount++
    }
    contrastMax = Math.max(contrastMax, d)
  }
  if (foregroundCount < Math.max(12, pixels * 0.001) || contrastMax <= threshold) return undefined
  const groups = components(raw, w, h)
  if (!groups.length) return undefined
  const largest = groups[0]
  const dustLimit = Math.max(8, pixels * 0.00018)
  const meaningful = groups.filter((g) => g.pixels.length >= dustLimit)
  if (meaningful.length > 1) {
    const otherArea = meaningful.slice(1).reduce((sum, g) => sum + g.pixels.length, 0)
    if (otherArea >= Math.max(12, largest.pixels.length * 0.012)) return undefined
  }
  const boxW = largest.right - largest.left + 1,
    boxH = largest.bottom - largest.top + 1
  const tight = largest.left <= 1 || largest.top <= 1 || largest.right >= w - 2 || largest.bottom >= h - 2
  // Turntable photographs can lose their last pixel of padding on downsampling.
  // Only the comparison tool may use these, with a warning. Never trace this mask.
  if (tight && (!allowTightFraming || largest.edge > Math.min(w, h) * 0.1)) return undefined
  const areaRatio = largest.pixels.length / pixels
  if (areaRatio < 0.008 || boxW < 5 || boxH < 5 || areaRatio > 0.86) return undefined
  const mask = new Uint8Array(pixels)
  for (const i of largest.pixels) mask[i] = 1
  const contrastScore = clamp((contrastMax - threshold) / 90, 0, 1)
  const cleanBorder = 1 - clamp(largest.edge / Math.max(1, 2 * w + 2 * h), 0, 1)
  const confidence =
    Math.round(clamp(0.48 + contrastScore * 0.35 + cleanBorder * 0.17 - residualMad / 80, 0.05, 0.99) * 100) /
    100
  return {
    mask,
    confidence: tight ? Math.min(0.79, confidence) : confidence,
    reason: tight
      ? 'The object is close to an edge. Check the full outline.'
      : confidence >= 0.72
        ? 'One clear object silhouette found.'
        : 'One object is likely, but inspect its outline before using it.',
    box: [largest.left, largest.top, boxW, boxH],
  }
}

// Optional photographic evidence. Ignore busy borders, cropped objects, low
// contrast and stray pixels. Never use a single picture to invent depth.
export type Span = { left: number; right: number }
export type Outline = {
  mask: Uint8Array
  width: number
  height: number
  rows: (Span | null)[]
  top: number
  left: number
  totalWidth: number
  totalHeight: number
}
export function outline(
  data: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
  contrast = 56,
): Outline | undefined {
  if (!Number.isFinite(contrast) || contrast < 38 || contrast > 155) return
  if (data.length !== w * h * 4 || w < 20 || h < 20) return
  const samples: number[][] = [[], [], []]
  const border = (i: number, j: number) => i < 2 || j < 2 || i >= w - 2 || j >= h - 2
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (border(x, y)) {
        for (let c = 0; c < 3; c++) samples[c].push(data[(y * w + x) * 4 + c])
      }
  const bg = samples.map((a) => a.sort((a, b) => a - b)[a.length >> 1])
  if (Math.min(...bg) < 195) return
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = i * 4
      const dist = Math.hypot(data[k] - bg[0], data[k + 1] - bg[1], data[k + 2] - bg[2])
      if (border(x, y) && dist > Math.max(34, contrast * 0.6)) return
      if (dist > contrast) mask[i] = 1
    }
  const rows: (Span | null)[] = []
  let top = h,
    bottom = -1,
    left = w,
    right = -1,
    count = 0
  for (let y = 0; y < h; y++) {
    let l = w,
      r = -1
    for (let x = 1; x < w - 1; x++) {
      const i = x + y * w
      if (!mask[i] || mask[i - 1] + mask[i + 1] + mask[i + w] + mask[i - w] < 2) continue
      l = Math.min(l, x)
      r = x
      count++
    }
    if (r - l < 1) {
      rows.push(null)
      continue
    }
    rows.push({ left: l, right: r })
    left = Math.min(left, l)
    right = Math.max(right, r)
    top = Math.min(top, y)
    bottom = y
  }
  const width = right - left + 1,
    height = bottom - top + 1
  if (
    height < h * 0.14 ||
    width < w * 0.14 ||
    count < w * h * 0.04 ||
    count < 0.22 * width * height ||
    rows.slice(top, bottom + 1).some((r) => !r)
  )
    return
  return { mask, rows: rows.slice(top, bottom + 1), width, height, top, left, totalWidth: w, totalHeight: h }
}
export function measureOutlines(front: Outline | undefined, side: Outline | undefined, mm: number) {
  if (!front) return ''
  const fw = front.width / front.height,
    depth = side ? side.width / side.height : 0
  if ([fw, ...(side ? [depth] : [])].some((n) => n < 0.18 || n > 5)) return ''
  const height = mm / Math.max(1, fw, depth)
  return (
    'Approximate full dimensions from the outline: height ' +
    Math.round(height) +
    ' mm, width ' +
    Math.round(fw * height) +
    ' mm' +
    (side ? ', depth ' + Math.round(depth * height) + ' mm.' : '. Depth unknown.')
  )
}
// Optional visible fill for highlights that look like through-holes. This works
// on a fresh mask and never changes the reference or the two-view workflow.
export function fillInside(o: Outline): Outline {
  const mask = o.mask.slice()
  const w = o.totalWidth,
    h = o.totalHeight
  const queue = [0]
  mask[0] = 2
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i],
      x = p % w
    for (const q of [p - w, p + w, x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
      if (mask[q] === 0) {
        mask[q] = 2
        queue.push(q)
      }
    }
  }
  for (let i = 0; i < w * h; i++) mask[i] = mask[i] === 2 ? 0 : 1
  return { ...o, mask }
}
export async function readOutline(src: string, contrast = 56, fill = false) {
  const image = new Image()
  image.src = src
  await image.decode()
  const canvas = document.createElement('canvas')
  const k = Math.min(1, 360 / Math.max(image.width, image.height))
  const w = (canvas.width = Math.max(1, Math.round(image.width * k))),
    h = (canvas.height = Math.max(1, Math.round(image.height * k)))
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0, w, h)
  const a = outline(ctx.getImageData(0, 0, w, h).data, w, h, contrast)
  return a && fill ? fillInside(a) : a
}
export async function imageGuidance(front: string, side: string | undefined, size: number) {
  const f = await readOutline(front),
    s = side ? await readOutline(side) : undefined
  return measureOutlines(f, s, size)
}

import { studioMask } from '../sculpt/studioMask'
import quantize from '@lokesh.dhakar/quantize'
import { extractPhotoMask } from '../sculpt/photoMask'

export const paletteSide = 144
const maxSamples = 4096
type RGB = [number, number, number]
export type SpoolColor = { label: string; hex: string }

function colorName([r, g, b]: RGB) {
  const hi = Math.max(r, g, b)
  const lo = Math.min(r, g, b)
  const spread = hi - lo
  if (hi < 53) return 'Black'
  if (spread < 26) return hi > 225 ? 'White' : 'Gray'
  const hue =
    ((hi === r ? (g - b) / spread : hi === g ? 2 + (b - r) / spread : 4 + (r - g) / spread) * 60 + 360) % 360
  if (hue < 57 && hue >= 12 && hi < 195 && spread >= 48) return 'Brown'
  if (hue < 57 && hue >= 15 && b / hi > 0.42)
    return hi >= 190 && spread < 65 ? 'Cream' : spread < 92 ? 'Tan' : 'Orange'
  if (hue < 15 || hue >= 345) return lo > 95 ? 'Pink' : 'Red'
  if (hue < 46) return 'Orange'
  if (hue < 70) return 'Yellow'
  if (hue < 163) return 'Green'
  if (hue < 193) return 'Teal'
  if (hue < 255) return 'Blue'
  return hue < 312 ? 'Purple' : 'Pink'
}

const distance = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2

// Gray backdrops can have shadows or reflections too strong for the normal
// mask. Try the same single-subject check after downweighting gray contrast.
function maskOnGrayBackdrop(data: Uint8Array | Uint8ClampedArray, width: number, height: number) {
  let edges = 0
  let vividEdges = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y !== 0 && y !== height - 1 && x !== 0 && x !== width - 1) continue
      const i = (y * width + x) * 4
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2]
      edges++
      if (Math.max(r, g, b) - Math.min(r, g, b) > 24) vividEdges++
    }
  }
  if (vividEdges > edges * 0.2) return undefined
  const contrast = new Uint8Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const offset = index * 4
      const r = data[offset],
        g = data[offset + 1],
        b = data[offset + 2]
      const chroma = Math.max(r, g, b) - Math.min(r, g, b)
      let difference = 0
      for (let c = 0; c < 3; c++) {
        const left = data[(y * width + 1) * 4 + c]
        const right = data[(y * width + width - 2) * 4 + c]
        const top = data[(width + x) * 4 + c]
        const bottom = data[((height - 2) * width + x) * 4 + c]
        const across = left + ((right - left) * x) / (width - 1)
        const down = top + ((bottom - top) * y) / (height - 1)
        difference += (data[offset + c] - (across + down) / 2) ** 2
      }
      const level = Math.min(255, Math.sqrt(difference) * Math.min(1, chroma / 20))
      contrast.fill(level, index * 3, index * 3 + 3)
    }
  }
  return extractPhotoMask(contrast, width, height, 40, true)?.mask
}

export function photoSpoolColors(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  slots: number,
): SpoolColor[] {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 8 ||
    height < 8 ||
    width > paletteSide ||
    height > paletteSide ||
    data.length !== width * height * 4 ||
    !Number.isInteger(slots) ||
    slots < 1
  )
    return []

  const length = width * height
  const transparent =
    data[3] < 16 &&
    data[(width - 1) * 4 + 3] < 16 &&
    data[(length - width) * 4 + 3] < 16 &&
    data[(length - 1) * 4 + 3] < 16
  const foreground = transparent
    ? Uint8Array.from({ length }, (_, i) => Number(data[i * 4 + 3] >= 235))
    : (extractPhotoMask(data, width, height, 50, true)?.mask ??
      studioMask(data, width, height)?.mask ??
      maskOnGrayBackdrop(data, width, height))
  if (!foreground) return []

  // Sample inside the silhouette to avoid the background-colored edge from resizing.
  const interior: number[] = []
  for (let i = width + 1; i < length - width - 1; i++) {
    if (i % width === 0 || i % width === width - 1) continue
    if (
      foreground[i] &&
      foreground[i - 1] &&
      foreground[i + 1] &&
      foreground[i - width] &&
      foreground[i + width]
    )
      interior.push(i)
  }
  if (interior.length < 16) return []
  const samples: RGB[] = []
  for (let i = 0, step = Math.ceil(interior.length / maxSamples); i < interior.length; i += step) {
    const offset = interior[i] * 4
    samples.push([data[offset], data[offset + 1], data[offset + 2]])
  }

  // Quantize the foreground. A working palette larger than the spool cap lets us
  // merge lighting variants and drop slivers while keeping real accent colors.
  const groups = new Map<number, RGB>()
  for (const rgb of samples) {
    const [r, g, b] = rgb
    groups.set(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3), rgb)
  }
  const target = Math.min(8, groups.size)
  const result = target > 1 && quantize(samples, target)
  const centers = result ? result.palette() : [...groups.values()].slice(0, 8)
  const bins = centers.map(() => ({ count: 0, r: 0, g: 0, b: 0 }))
  for (const rgb of samples) {
    let nearest = 0
    for (let i = 1; i < centers.length; i++) {
      if (distance(rgb, centers[i]) < distance(rgb, centers[nearest])) nearest = i
    }
    const bin = bins[nearest]
    bin.count++
    bin.r += rgb[0]
    bin.g += rgb[1]
    bin.b += rgb[2]
  }
  const palette: { hex: string; label: string; rgb: RGB }[] = []
  for (const bin of bins.sort((a, b) => b.count - a.count)) {
    if (bin.count < Math.max(4, samples.length * 0.045)) continue
    const rgb: RGB = [bin.r, bin.g, bin.b].map((c) => Math.round(c / bin.count)) as RGB
    const label = colorName(rgb)
    if (palette.some((color) => color.label === label || distance(color.rgb, rgb) <= 35 ** 2)) continue
    const hex =
      '#' +
      rgb
        .map((c) => c.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase()
    palette.push({ hex, label, rgb })
    if (palette.length >= Math.min(4, slots)) break
  }
  return palette.map(({ hex, label }) => ({ hex, label }))
}

export function withSpoolColors(brief: string, palette: SpoolColor[], limit: number): string {
  const newColors = palette.filter(({ hex }) => !brief.toUpperCase().includes(hex))
  if (!newColors.length) return brief
  const next =
    (brief ? brief + '\n' : '') +
    'Suggested spool colors: ' +
    newColors.map(({ label, hex }) => label + ' ' + hex).join(', ') +
    '.'
  return next.length <= limit ? next : brief
}

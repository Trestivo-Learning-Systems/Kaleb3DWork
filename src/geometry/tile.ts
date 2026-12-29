import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Design } from '../contracts'
import { validateModel, type Color, type Model } from './index'

// This is an explicitly chosen, flat picture tile. Full frame, picture top at
// +Y, no crop, base on Z=0. Pixel brightness sets relief, never inferred depth.
export type Raster = { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray }
export const tileDesign: Design = {
  kind: 'tile',
  name: 'Picture tile',
  color: '#21b8aa',
  accent: '#ffc64b',
  detail: 58,
  size: 80,
}
export function samplingSize(w: number, h: number, mm: number) {
  if (![w, h].every((x) => Number.isInteger(x) && x > 0) || Math.max(w, h) > 8 * Math.min(w, h))
    throw Error('Choose a picture less than eight times as long as it is wide.')
  if (!Number.isFinite(mm) || mm < 45 || mm > 180) throw Error('Choose a size from 45 to 180 mm.')
  const long = Math.min(112, Math.round(mm / 0.75))
  return [w, h].map((x) => Math.round((long * x) / Math.max(w, h)) + 1)
}
export async function buildPictureTile(design: Design, photo?: string) {
  if (!photo?.startsWith('data:image/jpeg;base64,')) throw Error('Choose your picture again.')
  const image = new Image()
  image.src = photo
  await image.decode()
  const [w, h] = samplingSize(image.width, image.height, design.size)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  return tileFromPixels(design, {
    width: image.width,
    height: image.height,
    rgba: ctx.getImageData(0, 0, w, h).data,
  })
}
export function tileFromPixels(d: Design, { width, height, rgba }: Raster): Model {
  if (d.kind !== 'tile' || !/^#[0-9a-f]{6}$/i.test(d.color) || !Number.isFinite(d.detail))
    throw Error('Choose a tile color and base.')
  const [w, h] = samplingSize(width, height, d.size)
  if (rgba.length !== w * h * 4) throw Error('Check the picture size.')
  const scale = d.size / Math.max(width, height),
    dx = width * scale,
    dy = height * scale
  const floor = d.detail! < 55 ? 1.6 : d.detail! < 80 ? 2 : 2.8
  const values = new Float32Array(w * h)
  let low = 255,
    high = 0
  for (let i = 0; i < w * h; i++) {
    const j = i * 4
    const shade = (values[i] =
      ((0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2]) * rgba[j + 3]) / 255 +
      (255 - rgba[j + 3]))
    low = Math.min(low, shade)
    high = Math.max(high, shade)
  }
  if (high - low < 12) throw Error('Try a drawing with darker lines and a lighter background.')
  const positions: number[] = [],
    triangles: number[] = [],
    n = w * h
  // The bottom uses the same grid as the top, giving a closed shell with
  // matching perimeter edges. Traversal along the top rim is counterclockwise.
  for (let layer = 0; layer < 2; layer++)
    for (let row = 0; row < h; row++)
      for (let col = 0; col < w; col++) {
        const z = layer ? 0 : floor + (2.4 * (high - values[row * w + col])) / (high - low)
        positions.push(dx * (col / (w - 1) - 0.5), dy * (0.5 - row / (h - 1)), z)
      }
  for (let row = 0; row < h - 1; row++)
    for (let col = 0; col < w - 1; col++) {
      const a = row * w + col,
        b = a + 1,
        c = a + w,
        e = c + 1
      triangles.push(a, c, b, b, c, e, a + n, b + n, c + n, b + n, e + n, c + n)
    }
  function edge(a: number, b: number) {
    triangles.push(a, b + n, b, a, a + n, b + n)
  }
  for (let x = 0; x < w - 1; x++) {
    edge(x + 1, x)
    edge(n - w + x, n - w + x + 1)
  }
  for (let y = 0; y < h - 1; y++) {
    edge(y * w, (y + 1) * w)
    edge((y + 2) * w - 1, (y + 1) * w - 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setIndex(triangles)
  g.computeVertexNormals()
  const model: Model = {
    name: d.name,
    design: d,
    dimensions: [dx, dy, floor + 2.4],
    parts: [{ geometry: g, color: d.color as Color, name: 'Solid picture tile' }],
    stlSolid: g,
    warnings: [],
  }
  if (!validateModel(model).valid) throw Error('Try a smaller picture.')
  return model
}

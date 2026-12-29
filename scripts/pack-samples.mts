// Build only from approved local geometry. Never bundle original slicer projects or their metadata.
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { readFile } from '../src/remix/readFile'
import { originalSize } from '../src/remix/mesh'
import type { ImportedPart } from '../src/remix/types'

// Orthographic CPU rasterizer for the gallery. Render the actual triangles,
// including raised lettering and negative space, with a depth buffer.
async function render(part: ImportedPart, color: string, id: string) {
  const w = 660,
    h = 438
  const theta = id.startsWith('arena-') ? 0.22 : -0.5
  const phi = id === 'arena-mech' ? 0.32 : id.startsWith('arena-') ? 0.77 : 0.96
  const co = Math.cos(theta),
    si = Math.sin(theta),
    cp = Math.cos(phi),
    sp = Math.sin(phi)
  const v = part.positions.slice(),
    tri = part.indices
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity
  for (let i = 0; i < v.length; i += 3) {
    const x = v[i] * co - v[i + 1] * si,
      t = v[i] * si + v[i + 1] * co,
      z = v[i + 2],
      y = -t * sp - z * cp
    v[i] = x
    v[i + 1] = y
    v[i + 2] = z * sp - t * cp
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const scale = 0.91 * Math.min(w / (x1 - x0), h / (y1 - y0))
  for (let i = 0; i < v.length; i += 3) {
    v[i] = (v[i] - (x0 + x1) / 2) * scale + w / 2
    v[i + 1] = (v[i + 1] - (y0 + y1) / 2) * scale + h / 2
    v[i + 2] *= scale
  }
  const buf = new Float32Array(w * h).fill(-Infinity),
    brightness = new Float32Array(w * h)
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3,
      b = tri[i + 1] * 3,
      c = tri[i + 2] * 3
    const x = v[a],
      y = v[a + 1],
      z = v[a + 2],
      dx = v[b] - x,
      dy = v[b + 1] - y,
      dz = v[b + 2] - z,
      ex = v[c] - x,
      ey = v[c + 1] - y,
      ez = v[c + 2] - z
    const det = dx * ey - dy * ex
    if (det >= -1e-9) continue
    const nx = dz * ey - dy * ez,
      ny = dx * ez - dz * ex,
      nz = -det
    const lum = 0.52 + 0.66 * Math.max(0, (-nx * 0.36 - ny * 0.62 + nz * 0.68) / Math.hypot(nx, ny, nz))
    const hi = Math.ceil(Math.max(x, x + dx, x + ex)),
      end = Math.ceil(Math.max(y, y + dy, y + ey))
    for (let j = Math.floor(Math.min(y, y + dy, y + ey)); j <= end; j++)
      for (let k = Math.floor(Math.min(x, x + dx, x + ex)); k <= hi; k++) {
        const r = ((k - x) * ey - (j - y) * ex) / det,
          s = ((j - y) * dx - (k - x) * dy) / det
        if (r < 0 || s < 0 || r + s > 1) continue
        const q = j * w + k,
          d = z + r * dz + s * ez
        if (d > buf[q]) {
          buf[q] = d
          brightness[q] = lum
        }
      }
  }
  const pixels = Buffer.alloc(w * h * 4),
    rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  let area = 0
  for (let q = 0; q < w * h; q++) {
    if (!brightness[q]) continue
    area++
    let shade = 0
    for (const radius of [4, 11, 22]) {
      for (const d of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1])
        if (buf[q + d * radius] - buf[q] > radius * 1.2) shade += 0.021
    }
    const lum = brightness[q] * (1 - shade)
    for (let c = 0; c < 3; c++)
      pixels[q * 4 + c] = Math.min(255, Math.round(rgb[c] * lum + Math.max(0, lum - 0.92) * 83))
    pixels[q * 4 + 3] = 255
  }
  assert(area > 400, id)
  return sharp(pixels, { raw: { width: w, height: h, channels: 4 } })
    .resize(264, 175)
    .png({ palette: true, quality: 92 })
    .toBuffer()
}

const samples = [],
  ids = new Set<string>()
for (const dir of process.argv.slice(2)) {
  const list = JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf-8'))
  for (const row of list) {
    const { id, name, family, note, material, color, axis, tuneRadius } = row
    assert(
      /^[a-z0-9-]+$/.test(id) &&
        !ids.has(id) &&
        name &&
        family &&
        note &&
        ['PLA', 'PETG', 'TPU'].includes(material) &&
        /^#[a-f0-9]{6}$/i.test(color),
      id,
    )
    ids.add(id)
    const bytes = fs.readFileSync(path.join(dir, 'parts', id + '.stl'))
    assert(bytes.length === 84 + bytes.readUInt32LE(80) * 50)
    bytes.fill(0, 0, 80)
    const result = await readFile({ name: id + '.stl', data: bytes })
    assert('objects' in result && result.objects.length === 1)
    const dimensions = originalSize(result.objects[0]).map((x) => +x.toFixed(2))
    assert(Math.max(...dimensions) <= 210, id)
    const image = await render(result.objects[0].parts[0], color, id)
    const pathBase = 'public/assets/sample-' + id
    fs.writeFileSync(pathBase + '.png', image)
    fs.writeFileSync(pathBase + '.gz', gzipSync(bytes, { level: 8 }))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    samples.push({
      id,
      name,
      family,
      note,
      material,
      color,
      dimensions,
      bytes: bytes.length,
      sha256,
      previewHash: createHash('sha256').update(image).digest('hex'),
      axis,
      tuneRadius,
    })
  }
}
fs.writeFileSync('src/samples/catalog.json', JSON.stringify(samples, null, 2) + '\n')
console.log(samples.length, 'models packed')

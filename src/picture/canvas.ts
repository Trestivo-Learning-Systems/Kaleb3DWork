import { checkArt, type Art } from './types'
const side = 1000
function paper() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  return canvas.getContext('2d', { willReadFrequently: true })!
}
async function paintPhoto(ctx: CanvasRenderingContext2D, src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  const k = side / Math.max(img.width, img.height),
    w = img.width * k,
    h = img.height * k
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, side, side)
  ctx.drawImage(img, (side - w) / 2, (side - h) / 2, w, h)
}
// Pad rather than stretch so the model sees the same coordinates as the tools.
export async function square(image: string) {
  const ctx = paper()
  await paintPhoto(ctx, image)
  return ctx.canvas.toDataURL('image/jpeg', 0.94)
}
const rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
function replace(ctx: CanvasRenderingContext2D, from: string, to: string, tolerance: number) {
  const pixels = ctx.getImageData(0, 0, side, side),
    d = pixels.data
  const [r, g, b] = rgb(from),
    [x, y, z] = rgb(to)
  const peak = Math.max(r, g, b),
    saturation = peak - Math.min(r, g, b)
  let changed = 0
  for (let i = 0; i < d.length; i += 4) {
    const dr = d[i] - r,
      dg = d[i + 1] - g,
      db = d[i + 2] - b
    const light = Math.max(d[i], d[i + 1], d[i + 2])
    // Use relative channel proportions across the lit and shaded faces of
    // saturated objects. Preserve neighboring tints and deep shadows.
    let dist = dr * dr + dg * dg + db * db
    if (saturation > 45 && peak > 65) {
      const gain = peak / Math.max(1, light)
      dist =
        3 * ((d[i] * gain - r) ** 2 + (d[i + 1] * gain - g) ** 2 + (d[i + 2] * gain - b) ** 2) +
        0.035 * (light - peak) ** 2
    }
    if (dist >= tolerance * tolerance) continue
    // Soften the edge of the range and retain luminance changes in the old paint.
    const t = Math.min(1, (1 - Math.sqrt(dist) / tolerance) * 3)
    const v = 0.3 * dr + 0.58 * dg + 0.12 * db
    d[i] += t * (x + v - d[i])
    d[i + 1] += t * (y + v - d[i + 1])
    d[i + 2] += t * (z + v - d[i + 2])
    changed++
  }
  ctx.putImageData(pixels, 0, 0)
  return changed
}
export async function paint(input: Art, photo?: string) {
  const art = checkArt(input, !!photo)
  const ctx = paper()
  if (photo) await paintPhoto(ctx, photo)
  else {
    ctx.fillStyle = art.background
    ctx.fillRect(0, 0, side, side)
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  let edits = 0
  for (const row of art.layers) {
    switch (row[0]) {
      case 'replace':
        edits += replace(ctx, row[1], row[2], row[3])
        continue
      case 'brightness': {
        const pixels = ctx.getImageData(0, 0, side, side)
        for (let i = 0; i < pixels.data.length; i++) if (i % 4 !== 3) pixels.data[i] += row[1]
        ctx.putImageData(pixels, 0, 0)
        edits++
        continue
      }
      case 'mirror':
      case 'turn': {
        const scratch = paper()
        scratch.drawImage(ctx.canvas, 0, 0)
        ctx.save()
        ctx.translate(side / 2, side / 2)
        if (row[0] === 'mirror') ctx.scale(-1, 1)
        else ctx.rotate((row[1] * Math.PI) / 2)
        ctx.drawImage(scratch.canvas, -side / 2, -side / 2)
        ctx.restore()
        edits++
        continue
      }
    }
    edits++
    ctx.beginPath()
    ctx.fillStyle = ctx.strokeStyle = row[1]
    const a = row.slice(2) as number[]
    switch (row[0]) {
      case 'oval':
        ctx.ellipse(a[0], a[1], a[2], a[3], (a[4] * Math.PI) / 180, 0, 2 * Math.PI)
        ctx.fill()
        break
      case 'rect':
        ctx.roundRect(a[0], a[1], a[2], a[3], a[4])
        ctx.fill()
        break
      case 'poly':
        ctx.moveTo(a[0], a[1])
        for (let j = 2; j < a.length; j += 2) ctx.lineTo(a[j], a[j + 1])
        ctx.closePath()
        ctx.fill()
        break
      case 'line':
        ctx.lineWidth = a[0]
        ctx.moveTo(a[1], a[2])
        for (let j = 3; j < a.length; j += 2) ctx.lineTo(a[j], a[j + 1])
        ctx.stroke()
        break
      case 'curve':
        ctx.lineWidth = a[0]
        ctx.moveTo(a[1], a[2])
        ctx.bezierCurveTo(a[3], a[4], a[5], a[6], a[7], a[8])
        ctx.stroke()
        break
    }
  }
  if (!edits) throw Error('I couldn’t find that color in the picture. Describe a more specific color.')
  return ctx.canvas.toDataURL('image/jpeg', 0.94)
}

// Turntable silhouettes define perspective cones. The common 3D volume is a
// visual hull. It constrains the outside shape, not texture or hidden dents.
import { BufferAttribute, BufferGeometry } from 'three'
import ManifoldModule from 'manifold-3d'
import type { Design } from '../contracts'
import { validateModel, exportStl, type Model, type Color } from '../geometry'
import { normalizedTarget, overlap, perspective, type Camera } from './registration'
import { spinMask, type SpinImage } from './spinMask'

export type ScanSet = {
  photos: string[]
  elevation: number
  distance: number
  reverse: boolean
  sensitivity: number
  cropped?: boolean
  trim?: number
}
export type Capture = Omit<ScanSet, 'photos'>
export async function readSpin(url: string, sensitivity = 50) {
  if (!url.startsWith('data:image/')) throw Error('Please select a local photo.')
  const img = new Image()
  img.src = url
  await img.decode()
  const c = document.createElement('canvas')
  const s = Math.min(1, 384 / Math.max(img.width, img.height))
  c.width = Math.round(img.width * s)
  c.height = Math.round(img.height * s)
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const pixels = ctx.getImageData(0, 0, c.width, c.height)
  return { pixels, c, mask: spinMask(pixels.data, c.width, c.height, sensitivity) }
}
export async function scanPhoto(url: string, sensitivity = 50) {
  const { pixels, c, mask } = await readSpin(url, sensitivity)
  const p = pixels.data
  for (let i = 0; i < mask.mask.length; i++) {
    if (mask.mask[i]) {
      p[i * 4] *= 0.45
      p[4 * i + 1] = p[4 * i + 1] * 0.55 + 102
      p[4 * i + 2] = p[4 * i + 2] * 0.55 + 88
    } else for (let j = 0; j < 3; j++) p[i * 4 + j] = p[i * 4 + j] * 0.34 + 157
  }
  c.getContext('2d')!.putImageData(pixels, 0, 0)
  return {
    overlay: c.toDataURL('image/jpeg', 0.85),
    warning: mask.confidence < 0.8 ? mask.reason : undefined,
  }
}
type Plane = {
  w: number
  h: number
  sdf: Float32Array
  cos: number
  sin: number
  px: number
  cx: number
  cy: number
  lens: number
  ce: number
  se: number
  camera: Camera
  mx: number
  my: number
  bw: number
  bh: number
}
const mean = (vs: number[]) => vs.reduce((s, v) => s + v, 0) / vs.length
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0))

// A narrow signed-distance transition retains curved outlines without
// sampling the JPEG staircase into every part of the surface.
function field(im: SpinImage) {
  const w = im.w + 4,
    h = im.h + 4,
    n = w * h
  const bits = new Uint8Array(n)
  for (let y = 0; y < im.h; y++) bits.set(im.mask.subarray(y * im.w, (y + 1) * im.w), (y + 2) * w + 2)
  const d = new Float32Array(n).fill(1000)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        m = bits[i]
      if (bits[i + 1] !== m || bits[i - 1] !== m || bits[i - w] !== m || bits[i + w] !== m) d[i] = 0.5
    }
  for (const k of [1, -1]) {
    for (let i = k > 0 ? w + 1 : n - w - 2; i > w && i < n - w - 1; i += k) {
      const j = i - k * w
      d[i] = Math.min(d[i], d[i - k] + 1, d[j] + 1, d[j - 1] + 1.4142, d[j + 1] + 1.4142)
    }
  }
  for (let i = 0; i < n; i++) if (!bits[i]) d[i] *= -1
  for (let pass = 0; pass < 2; pass++) {
    const q = d.slice()
    for (let i = w + 1; i < n - w - 1; i++) d[i] = (4 * q[i] + q[i + 1] + q[i - 1] + q[i - w] + q[i + w]) / 8
  }
  return d
}
export function scanCameras(c: Capture, n: number) {
  if (
    n < 4 ||
    n > 24 ||
    !Number.isInteger(n) ||
    !Number.isFinite(c.distance) ||
    c.distance < 2 ||
    c.distance > 20 ||
    !Number.isFinite(c.elevation) ||
    c.elevation < 0 ||
    c.elevation > 35
  )
    throw Error('Use 4 to 24 evenly spaced views and a camera angle from 0° to 35°.')
  return Array.from({ length: n }, (_, i) => ({
    azimuth: ((360 * i) / n) * (c.reverse ? -1 : 1),
    elevation: c.elevation,
    distance: c.distance,
  }))
}
function setup(masks: SpinImage[], capture: Capture) {
  const cameras = scanCameras(capture, masks.length)
  const se = Math.sin((capture.elevation * Math.PI) / 180),
    ce = Math.cos((capture.elevation * Math.PI) / 180)
  const centers = masks.map((m) => [
    (m.box[0] + (m.box[2] - 1) / 2) / m.w,
    (m.box[1] + (m.box[3] - 1) / 2) / m.h,
  ])
  const cx = mean(centers.map((v) => v[0])),
    cy = mean(centers.map((v) => v[1]))
  const width = masks.map((m) => m.box[2] / m.box[3])
  // When the framing changes, the projected height is a combination
  // of object height and the depth seen approximately a quarter turn away.
  let h = width.map(() => 1)
  if (capture.cropped) {
    for (let j = 0; j < 7; j++)
      h = width.map((_, i) => {
        const k = Math.round(i + masks.length / 4) % masks.length,
          l = Math.round(i + 0.75 * masks.length) % masks.length
        return 1 + (se * 0.86 * (width[k] * h[k] + width[l] * h[l])) / 2
      })
  }
  const unit = Math.max(
    ...masks.map((m, i) =>
      capture.cropped ? h[i] * Math.max(1, width[i]) : Math.max(m.box[2], m.box[3]) / m.w,
    ),
  )
  return masks.map((m, i) => {
    const camera = cameras[i],
      az = (camera.azimuth * Math.PI) / 180
    return {
      w: m.w + 4,
      h: m.h + 4,
      sdf: field(m),
      cos: Math.cos(az),
      sin: Math.sin(az),
      cx: 2 + (capture.cropped ? centers[i][0] : cx) * m.w,
      cy: 2 + (capture.cropped ? centers[i][1] : cy) * m.h,
      mx: 2 + centers[i][0] * m.w,
      my: 2 + centers[i][1] * m.h,
      bw: m.box[2],
      bh: m.box[3],
      px: unit * (capture.cropped ? m.box[3] / h[i] : m.w),
      lens: 1 / capture.distance,
      ce,
      se,
      camera,
    }
  })
}
function sample(p: Plane, x: number, y: number, z: number) {
  const away = -x * p.sin + y * p.cos,
    f = p.px / (1 + (away * p.ce - z * p.se) * p.lens)
  const u = p.cx + (x * p.cos + y * p.sin) * f,
    v = p.cy - (away * p.se + z * p.ce) * f
  const a = Math.max(1, Math.min(p.w - 2.01, u)),
    b = Math.max(1, Math.min(p.h - 2.01, v))
  const i = a | 0,
    j = b | 0,
    t = a - i,
    s = b - j,
    k = i + j * p.w,
    d = p.sdf
  const dist = ((1 - t) * d[k] + t * d[k + 1]) * (1 - s) + ((1 - t) * d[k + p.w] + t * d[k + p.w + 1]) * s
  return (dist - Math.abs(u - a) - Math.abs(v - b)) / f
}
function support(planes: Plane[], x: number, y: number, z: number, blend: number) {
  let a = 10,
    b = 10,
    c = 10
  for (let j = 0; j < planes.length; j++) {
    const v = sample(planes[j], x, y, z)
    if (v < a) {
      c = b
      b = a
      a = v
    } else if (v < b) {
      c = b
      b = v
    } else if (v < c) c = v
    if (a < -0.11 && b < -0.09 && c < -0.07) return -0.08
  }
  return a + blend * (0.7 * Math.min(0.06, b - a) + 0.3 * Math.min(0.08, c - a))
}
// Estimate each crop's optical center and scale from the shared volume.
// The lazy, coarse pass never enters export. No ground truth views are used.
function register(planes: Plane[], iterations: number) {
  const step = 1 / 40
  for (let pass = 0; pass < iterations; pass++) {
    const ext = planes.map(() => [Infinity, Infinity, -Infinity, -Infinity])
    for (let i = -24; i <= 24; i++)
      for (let j = -24; j <= 24; j++)
        for (let k = -23; k <= 23; k++) {
          const x = i * step,
            y = j * step,
            z = k * step
          if (support(planes, x, y, z, 0.8) < -0.005) continue
          for (let n = 0; n < planes.length; n++) {
            const p = planes[n],
              e = ext[n]
            const away = -x * p.sin + y * p.cos,
              f = p.px / (1 + (away * p.ce - z * p.se) * p.lens)
            const u = (x * p.cos + y * p.sin) * f,
              v = -(away * p.se + z * p.ce) * f
            e[0] = Math.min(e[0], u)
            e[1] = Math.min(e[1], v)
            e[2] = Math.max(e[2], u)
            e[3] = Math.max(e[3], v)
          }
        }
    const ratios = planes.map((p, i) => {
      const [l, t, r, b] = ext[i]
      if (!(r > l && b > t))
        throw Error('These views did not line up. Check their order, direction and camera height.')
      return Math.sqrt(
        (p.bw * p.bw + p.bh * p.bh) / ((r - l + step * p.px) ** 2 + (b - t + step * p.px) ** 2),
      )
    })
    const avg = mean(ratios)
    for (let i = 0; i < planes.length; i++) {
      const p = planes[i],
        [l, t, r, b] = ext[i]
      const factor = 1 + Math.max(-0.09, Math.min(0.09, (ratios[i] / avg - 1) * 0.72))
      p.px *= factor
      p.cx += 0.72 * (p.mx - p.cx - ((l + r) * factor) / 2)
      p.cy += 0.72 * (p.my - p.cy - ((t + b) * factor) / 2)
    }
  }
}
const init = async () => {
  const mod = await ManifoldModule()
  mod.setup()
  return mod
}
let instance: ReturnType<typeof init> | undefined
// Smooth the continuous field before surface extraction. Every component of
// the resulting solid is still checked. Never filter away detached shells.
function regularize(planes: Plane[], blend: number, offset: number) {
  const n = 121,
    nn = n * n,
    c = (n - 1) / 2,
    step = 0.012
  let a = new Float32Array(nn * n).fill(-0.06),
    b = a.slice()
  for (let k = 2; k < n - 2; k++)
    for (let j = 2; j < n - 2; j++)
      for (let i = 2; i < n - 2; i++) {
        const v = support(planes, (i - c) * step, (j - c) * step, (k - c) * step, blend)
        a[k * nn + j * n + i] = Math.max(-0.06, Math.min(0.06, v + offset))
      }
  for (let q = 0; q < (offset > 0.005 ? 6 : 3); q++) {
    for (let i = nn; i < a.length - nn; i++)
      b[i] = 0.4 * a[i] + 0.1 * (a[i - 1] + a[i + 1] + a[i - n] + a[i + n] + a[i - nn] + a[i + nn])
    const next = a
    a = b
    b = next
  }
  return (x: number, y: number, z: number) => {
    const u = x / step + c,
      v = y / step + c,
      f = z / step + c
    if (Math.min(u, v, f) < 1 || Math.max(u, v, f) > n - 2) return -0.06
    const i = u | 0,
      j = v | 0,
      k = f | 0,
      s = u - i,
      t = v - j,
      h = f - k,
      p = k * nn + j * n + i
    return (
      ((a[p] * (1 - s) + a[p + 1] * s) * (1 - t) + (a[p + n] * (1 - s) + a[p + n + 1] * s) * t) * (1 - h) +
      ((a[p + nn] * (1 - s) + a[p + nn + 1] * s) * (1 - t) +
        (a[p + n + nn] * (1 - s) + a[p + n + nn + 1] * s) * t) *
        h
    )
  }
}
async function surface(design: Design, planes: Plane[], blend: number, offset: number, trim: number) {
  const wasm = await (instance ??= init())
  const edge = 1 / 90
  const grid = regularize(planes, blend, offset)
  const raw = wasm.Manifold.levelSet(
    ([x, y, z]) => grid(x, y, z),
    { min: [-0.79, -0.79, -0.68], max: [0.787, 0.788, 0.686] },
    edge,
    0,
    -1,
  )
  const owned = [raw]
  try {
    if (raw.isEmpty() || raw.volume() < 0.001)
      throw Error('Not enough shared shape. Check photo order and backdrop.')
    const bounds = raw.boundingBox()
    if (
      bounds.min.some((v, i) => v < -(i === 2 ? 0.65 : 0.76)) ||
      bounds.max.some((v, i) => v > (i === 2 ? 0.65 : 0.76))
    )
      throw Error('These photos disagree on scale. Check the framing option.')
    const height = bounds.max[2] - bounds.min[2]
    const base = raw.trimByPlane(
      [0, 0, 1],
      bounds.min[2] + Math.max(Math.min(0.009, height * 0.022), (height * trim) / 100),
    )
    owned.push(base)
    const s = base.simplify(0.0009)
    owned.push(s)
    const clean = s.removeDegenerates()
    owned.push(clean)
    const bodies = clean.decompose()
    owned.push(...bodies)
    if (bodies.filter((b) => b.volume() > 0).length !== 1)
      throw Error('Some pieces are separate. Try a clearer outline or different angle.')
    const mesh = clean.getMesh()
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.vertProperties), 3))
    g.setIndex(new BufferAttribute(new Uint32Array(mesh.triVerts), 1))
    g.computeBoundingBox()
    const { min, max } = g.boundingBox!.clone()
    const scale = design.size / Math.max(max.x - min.x, max.y - min.y, max.z - min.z)
    g.translate(-(min.x + max.x) / 2, -(min.y + max.y) / 2, -min.z).scale(scale, scale, scale)
    g.computeVertexNormals()
    const model: Model = {
      name: design.name,
      design,
      dimensions: [(max.x - min.x) * scale, (max.y - min.y) * scale, (max.z - min.z) * scale],
      stlSolid: g,
      parts: [{ name: 'Photo spin', geometry: g, color: design.color as Color }],
      warnings: [
        'Photos show the outside only. Check the small flat contact, possible extra bridges, thin edges and supports in Flash Studio.',
      ],
    }
    const audit = validateModel(model)
    if (!audit.valid) throw Error(audit.errors.join(', '))
    exportStl(model)
    return model
  } finally {
    for (const m of owned.reverse()) m.delete()
  }
}
// Compare real triangle projections, using only the pictures in this project.
// A single bounded XYZ correction applies to the entire solid. Keep the size
// lock and the camera fixed. A poor angle counts alongside the average.
const grade = (scores: number[]) => mean(scores) * 0.8 + Math.min(...scores) * 0.2
async function improve(
  model: Model,
  planes: Plane[],
  targets: ReturnType<typeof normalizedTarget>[],
  stop: () => void,
) {
  const fit = (s: [number, number, number]) =>
    planes.map(({ camera }, i) => overlap(perspective(model, camera, s), targets[i].mask))
  let scale: [number, number, number] = [1, 1, 1],
    scores = fit(scale)
  const g = model.stlSolid!
  const size = Math.max(...model.dimensions),
    locked = model.dimensions.indexOf(size)
  for (const step of [0.045, 0.022, 0.011]) {
    const before = scale
    for (let axis = 0; axis < 3; axis++)
      if (axis !== locked) {
        for (const sign of [1, -1]) {
          const trial: [number, number, number] = [...before]
          trial[axis] += step * sign
          const next = fit(trial)
          if (grade(next) > grade(scores) + 0.0003) {
            scores = next
            scale = trial
          }
        }
      }
    await pause()
    stop()
  }
  if (scale.some((v) => v !== 1)) {
    const adjust = size / Math.max(...model.dimensions.map((v, i) => v * scale[i]))
    for (let j = 0; j < 3; j++) {
      scale[j] *= adjust
      model.dimensions[j] *= scale[j]
    }
    g.scale(...scale)
    g.computeVertexNormals()
    const audit = validateModel(model)
    if (!audit.valid) throw Error(audit.errors.join(', '))
    exportStl(model)
    scores = fit([1, 1, 1])
  }
  return { model, scores }
}
export async function buildSpin(
  design: Design,
  masks: SpinImage[],
  c: Capture,
  progress: (line: string) => void = () => {},
  stop: () => void = () => {},
) {
  if (
    design.kind !== 'custom' ||
    !Number.isFinite(design.size) ||
    design.size < 40 ||
    design.size > 180 ||
    !/^#[0-9a-f]{6}$/i.test(design.color)
  )
    throw Error('Choose a model size from 40 to 180 mm and one color.')
  const trim = c.trim ?? 0
  if (!Number.isFinite(trim) || trim < 0 || trim > 30)
    throw Error('Keep the bottom cut between 0 and 30 percent.')
  if (!c.cropped && masks.some((m) => Math.abs(m.w / m.h / (masks[0].w / masks[0].h) - 1) > 0.035))
    throw Error('Some photos are a different shape. Use Cropped pictures in Advanced options.')
  // Opposite views have the same horizontal extent under orthographic
  // projection. Allow perspective expansion, noise and small framing error.
  // A fixed-zoom claim is unreliable when the observed change exceeds both.
  if (!c.cropped && masks.length % 2 === 0) {
    const maximumRatio = (1.08 * (c.distance + 0.7)) / (c.distance - 0.7)
    for (let i = 0; i < masks.length / 2; i++) {
      const j = i + masks.length / 2,
        a = masks[i],
        b = masks[j]
      const ratio = a.box[2] / a.w / (b.box[2] / b.w)
      if (Math.max(ratio, 1 / ratio) > maximumRatio)
        throw Error(
          'Photos ' +
            (i + 1) +
            ' and ' +
            (j + 1) +
            ' disagree on zoom. Check their order or try Cropped pictures in Advanced options.',
        )
    }
  }
  const planes = setup(masks, c)
  progress('Lining up the pictures…')
  await pause()
  stop()
  if (c.cropped) register(planes, 4)
  progress('Joining the outlines in 3D…')
  await pause()
  stop()
  const targets = masks.map((m) => normalizedTarget(m, m.w, m.h))
  let last: unknown, best: Awaited<ReturnType<typeof improve>> | undefined
  for (const [blend, offset] of [
    [0.65, 0.0015],
    [0.86, 0.003],
    [0.45, 0.0055],
    [0.39, 0.0085],
  ]) {
    stop()
    try {
      const model = await surface(design, planes, blend, offset, trim)
      progress('Checking the fit from every side…')
      const { scores } = await improve(model, planes, targets, stop)
      if (mean(scores) < 0.64 || Math.min(...scores) < 0.38)
        throw Error('The pictures disagree. Check the order, angle and background.')
      if (!best || grade(scores) > grade(best.scores)) best = { model, scores }
      if ((mean(best.scores) > 0.935 && Math.min(...best.scores) > 0.9) || offset >= 0.003) break
    } catch (e) {
      last = e
    }
    progress('Checking the joins again…')
    await pause()
  }
  stop()
  if (best) return best
  throw last
}
export async function buildScan(
  design: Design,
  scan: ScanSet,
  progress?: (line: string) => void,
  stop: () => void = () => {},
) {
  scanCameras(scan, scan.photos.length)
  if (new Set(scan.photos).size !== scan.photos.length)
    throw Error('Replace the duplicate photo with another angle.')
  const masks = []
  for (const url of scan.photos) {
    stop()
    masks.push((await readSpin(url, scan.sensitivity)).mask)
  }
  return buildSpin(design, masks, scan, progress, stop)
}

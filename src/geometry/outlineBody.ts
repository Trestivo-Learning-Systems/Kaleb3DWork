import { BufferGeometry, BufferAttribute } from 'three'
import ManifoldModule from 'manifold-3d'
import type { Design } from '../contracts'
import { readOutline, type Outline } from '../sculpt/outline'
import { validateModel, validateStlRoundtrip, exportSTL, type Model, type Color } from './index'

// Two photos intersect as a visual hull. With a single photo, the user explicitly
// chooses the thickness of a symmetrical, rounded body. No depth is measured.
export function oneSubject(o: Outline) {
  const w = o.totalWidth,
    h = o.totalHeight
  const first = o.mask.indexOf(1)
  if (first < 0 || w * h !== o.mask.length || w * h > 360 * 360) return false
  const open = [first],
    remaining = o.mask.slice()
  remaining[first] = 0
  for (let p = 0; p < open.length; p++) {
    const i = open[p]
    for (const j of [i - 1, i + 1, i + w, i - w])
      if (remaining[j]) {
        open.push(j)
        remaining[j] = 0
      }
  }
  return !remaining.includes(1)
}
function distanceField(o: Outline, height: number, rounded = false) {
  const w = o.totalWidth,
    h = o.totalHeight,
    mask = o.mask
  const dist = new Float32Array(w * h)
  dist.fill(1e4)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (
        mask[i - 1] !== mask[i] ||
        mask[i + 1] !== mask[i] ||
        mask[i - w] !== mask[i] ||
        mask[i + w] !== mask[i]
      )
        dist[i] = 0.5
    }
  for (const direction of [1, -1]) {
    let i = direction === 1 ? w + 1 : w * (h - 1) - 2
    for (let n = 0; n < (h - 2) * w - 2; n++, i += direction) {
      const above = i - w * direction
      dist[i] = Math.min(
        dist[i],
        dist[i - direction] + 1,
        dist[above] + 1,
        dist[above - 1] + 1.4142,
        dist[above + 1] + 1.4142,
      )
    }
  }
  const mm = height / o.height
  for (let i = 0; i < dist.length; i++) dist[i] *= mask[i] ? mm : -mm
  // Suppress single-pixel changes in the boundary before sampling a printable surface.
  for (let pass = 0; pass < 5; pass++) {
    const prev = dist.slice()
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x
        dist[i] = (4 * prev[i] + prev[i - 1] + prev[i + 1] + prev[i + w] + prev[i - w]) / 8
      }
  }
  if (rounded) {
    // Diffuse ridges inside the mask while retaining the original zero contour.
    for (let pass = 0; pass < 36; pass++) {
      const prev = dist.slice()
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x
          if (prev[i] <= mm) continue
          const weight = Math.min(1, (prev[i] - mm) / (mm * 4))
          dist[i] += weight * (prev[i + 1] + prev[i - 1] + prev[i + w] + prev[i - w] - 4 * prev[i]) * 0.2
        }
    }
  }
  const cx = o.left + (o.width - 1) * 0.5,
    base = o.top + o.height - 0.5
  const sample = (u: number, z: number) => {
    const x = u / mm + cx,
      y = base - z / mm
    const x0 = Math.floor(x),
      y0 = Math.floor(y)
    if (x0 < 0 || x0 >= w - 1 || y0 < 0 || y0 >= h - 1) return -4
    const ax = x - x0,
      ay = y - y0,
      i = y0 * w + x0
    return (
      (dist[i] * (1 - ax) + dist[i + 1] * ax) * (1 - ay) +
      (dist[i + w] * (1 - ax) + dist[i + w + 1] * ax) * ay
    )
  }
  let maximum = 0
  for (const v of dist) maximum = Math.max(maximum, v)
  return { sample, maximum }
}
export async function buildOutlines(
  d: Design,
  front?: Outline,
  side?: Outline,
  depth?: number,
): Promise<Model> {
  const single = depth !== undefined
  if (single && (side || !Number.isFinite(depth) || depth < 15 || depth > 65))
    throw Error('Choose a depth from 15 to 65 percent.')
  if (single && (!front || !oneSubject(front)))
    throw Error('Try a single outline against white. Leave space around it.')
  if (!front || !oneSubject(front) || (!single && (!side || !oneSubject(side))))
    throw Error('Use one connected shape on plain white in both pictures. Leave room around the edges.')
  if (!Number.isFinite(d.size) || d.size < 40 || d.size > 180 || !/^#[0-9a-f]{6}$/i.test(d.color))
    throw Error('Choose a size between 40 and 180 mm and a color.')
  const ratioX = front.width / front.height,
    ratioY = side ? side.width / side.height : (Math.max(1, ratioX) * depth!) / 100
  if (Math.min(ratioX, ratioY) < 0.12 || Math.max(ratioX, ratioY) > 5)
    throw Error('Try a more compact shape.')
  const height = d.size / Math.max(1, ratioX, ratioY),
    hw = (height * ratioX) / 2,
    hd = single ? d.size * 0.089 : (height * ratioY) / 2
  const { sample: frontD, maximum } = distanceField(front, height, single),
    sideD = side ? distanceField(side, height).sample : undefined
  if (!(maximum > 0)) throw Error('Use a thicker outline.')
  const round = d.size * 0.085
  const field = ([x, y, z]: [number, number, number]) => {
    const a = frontD(x, z)
    if (!sideD) {
      // An elliptical arc measured inward from every contour, including holes.
      // Sample at a consistent depth so changing the depth slider preserves the
      // face topology. Stretch this axis to the requested dimension after meshing.
      return maximum * (1 - Math.hypot(Math.max(0, 1 - a / maximum), y / hd))
    }
    const b = sideD(y, z)
    const r = round * 0.44
    const t = Math.max(0, r - Math.abs(a - b))
    return Math.min(a, b) - (0.25 * t * t) / r
  }
  const wasm = await ManifoldModule()
  wasm.setup()
  const edge = d.size / (single ? 86 : 78),
    margin = edge * 3.113
  const raw = wasm.Manifold.levelSet(
    field,
    {
      min: [-hw - margin, -hd - margin, -margin],
      max: [hw + margin * 1.04, hd + margin * 1.03, height + margin * 1.056],
    },
    edge,
    0,
    single ? 0.008 : -1,
  )
  const owned = [raw]
  try {
    const trimmed = raw.trimByPlane([0, 0, 1], Math.min(1.1, height * 0.018))
    owned.push(trimmed)
    const surface = trimmed.simplify(single ? 0.025 : 0.009)
    owned.push(surface)
    const clean = surface.removeDegenerates()
    owned.push(clean)
    if (clean.isEmpty() || clean.volume() <= 0) throw Error('The outlines did not meet. Try another pair.')
    const pieces = clean.decompose()
    owned.push(...pieces)
    if (pieces.filter((m) => m.volume() > 1e-6).length !== 1)
      throw Error('This would make separate pieces. Try a simpler subject without loose parts.')
    const mesh = clean.getMesh()
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.vertProperties), 3))
    g.setIndex(new BufferAttribute(new Uint32Array(mesh.triVerts), 1))
    g.computeBoundingBox()
    const { min, max } = g.boundingBox!
    const scale = d.size / Math.max(max.x - min.x, single ? 0 : max.y - min.y, max.z - min.z)
    const scaleY = single ? (d.size * depth) / (100 * (max.y - min.y)) : scale
    const dimensions: [number, number, number] = [
      (max.x - min.x) * scale,
      (max.y - min.y) * scaleY,
      (max.z - min.z) * scale,
    ]
    g.translate(-(max.x + min.x) / 2, -(max.y + min.y) / 2, -min.z).scale(scale, scaleY, scale)
    g.computeVertexNormals()
    const model: Model = {
      name: d.name,
      design: d,
      parts: [
        { name: single ? 'Rounded silhouette' : 'Two-view body', geometry: g, color: d.color as Color },
      ],
      dimensions,
      stlSolid: g,
      warnings: [
        single
          ? 'The back repeats the front. Check thin tips, the bottom contact and supports in the slicer.'
          : 'Two outlines can hide gaps and dents. Check for extra bridges and thin edges in the slice.',
      ],
    }
    const audit = validateModel(model)
    if (!audit.valid) throw Error(audit.errors.join(', '))
    validateStlRoundtrip(exportSTL(model))
    return model
  } finally {
    owned.forEach((s) => s.delete())
  }
}
export async function tracePhotos(
  d: Design,
  front: string,
  side?: string,
  rounded?: { depth: number; contrast: number; fill?: boolean },
) {
  if (rounded && !side)
    return buildOutlines(
      d,
      await readOutline(front, rounded.contrast, rounded.fill),
      undefined,
      rounded.depth,
    )
  return buildOutlines(d, await readOutline(front), side ? await readOutline(side) : undefined)
}

import * as T from 'three'
import ManifoldModule, { type Vec3 } from 'manifold-3d'
import { measureMesh } from '../analysis'
import { buildModel, defaultDesign, exportStl, fromManifold, toManifold, type Model } from '../geometry'
import { checkSize, type Printer } from './profiles'
import { finSize, placements, type Fin } from './finPlacement'

export const poses = {
  flat: 'As designed',
  left: 'Left 45°',
  right: 'Right 45°',
  front: 'Forward 45°',
  back: 'Back 45°',
}
export type Pose = keyof typeof poses
function center(g: T.BufferGeometry) {
  g.computeBoundingBox()
  const b = g.boundingBox!,
    c = b.getCenter(new T.Vector3())
  const dims = b.getSize(new T.Vector3()).toArray()
  if (!dims.every((d) => d > 0 && Number.isFinite(d) && d <= 2000))
    throw Error('Check the size of this model in mm.')
  g.translate(-c.x, -c.y, -b.min.z)
  return dims
}

export function printPose(g: T.BufferGeometry, pose: Pose): Model {
  if (!Object.hasOwn(poses, pose)) throw Error('Choose a print direction.')
  if (!g.index || g.index.count > 300_000)
    throw Error('Try a simpler single solid with up to 100,000 triangles.')
  const solid = g.clone()
  if (pose === 'front' || pose === 'back') solid.rotateX(((pose === 'front' ? 1 : -1) * Math.PI) / 4)
  if (pose === 'left' || pose === 'right') solid.rotateY(((pose === 'left' ? -1 : 1) * Math.PI) / 4)
  return {
    name: 'Fin trial',
    design: { ...defaultDesign('custom'), name: 'Fin trial', color: '#317898' },
    dimensions: center(solid),
    warnings: [],
    stlSolid: solid,
    parts: [{ name: 'Your model', color: '#317898', geometry: solid }],
  }
}
function stats(model: Model) {
  const { footprint, balance, overhang } = measureMesh(model)
  return { footprint, margin: balance?.margin ?? null, overhang }
}
export type FinStats = ReturnType<typeof stats>
export function compareFinPoses(g: T.BufferGeometry, pose: Pose, p: Printer) {
  const model = printPose(g, pose)
  if (!checkSize(p, model.dimensions).fits)
    throw Error('That angle goes outside this printer. Try another angle.')
  const bare = stats(model)
  return { model, bare, finished: pose === 'flat' ? bare : stats(printPose(g, 'flat')) }
}

export async function finTrial(g: T.BufferGeometry, pose: Pose, printer: Printer) {
  const nozzle = printer.nozzle,
    size = finSize(nozzle)
  const { model, bare, finished } = compareFinPoses(g, pose, printer)
  const candidates = placements(model.stlSolid!, nozzle)
  const none = { model, finished, bare, withFins: null, fins: [] as Fin[], size }
  if (!candidates.length) return none
  const wasm = await ManifoldModule()
  wasm.setup()
  type Solid = InstanceType<typeof wasm.Manifold>
  const owned = new Set<Solid>()
  const keep = (s: Solid) => {
    owned.add(s)
    return s
  }
  const block = (x: number, y: number, dx: number, dy: number, h: number) =>
    keep(keep(wasm.Manifold.cube([dx, dy, h])).translate([x - dx / 2, y - dy / 2, 0]))
  const fins: Fin[] = [],
    geometry: Solid[] = []
  try {
    const part = keep(toManifold(wasm, model.parts[0]))
    const bounds = part.boundingBox()
    let tries = 0
    for (const fin of candidates) {
      if (fins.length >= 10 || tries >= 32) break
      const { pad, alongX, wallLength, height, teeth } = fin
      const { x, y, dx, dy } = pad
      if (
        fins.some(
          (f) =>
            Math.abs(f.pad.x - x) < (dx + f.pad.dx) / 2 + 2 &&
            Math.abs(f.pad.y - y) < (dy + f.pad.dy) / 2 + 2,
        )
      )
        continue
      // Keep the original plate center even when the feet stick out.
      const envelope = [
        2 * Math.max(Math.abs(bounds.min[0]), Math.abs(bounds.max[0]), Math.abs(x) + dx / 2),
        2 * Math.max(Math.abs(bounds.min[1]), Math.abs(bounds.max[1]), Math.abs(y) + dy / 2),
        bounds.max[2],
      ]
      if (!checkSize(printer, envelope).fits) continue
      tries++
      // Reject collisions with even small details missed by the sampling grid.
      const base = block(x, y, dx, dy, size.base)
      const wall = block(x, y, alongX ? wallLength : size.wall, alongX ? size.wall : wallLength, height)
      const clearance = nozzle * 0.8
      if (base.minGap(part, clearance * 2) < clearance || wall.minGap(part, clearance * 2) < clearance)
        continue
      const tips: Solid[] = []
      for (const tooth of teeth) {
        const corners: Vec3[] = []
        for (const top of [false, true]) {
          const a = (top ? size.tip : 4 * nozzle) / 2,
            b = (top ? size.tip : size.wall) / 2
          for (const sx of [-1, 1])
            for (const sy of [-1, 1])
              corners.push([
                tooth.x + sx * (alongX ? a : b),
                tooth.y + sy * (alongX ? b : a),
                top ? tooth.z + size.bite : height - nozzle / 2,
              ])
        }
        const tine = keep(wasm.Manifold.hull(corners))
        const contact = keep(tine.intersect(part))
        // A missing or deeply buried tip would be loose or weld a long seam.
        if (
          contact.isEmpty() ||
          contact.volume() < size.tip ** 2 * size.bite * 0.2 ||
          contact.boundingBox().min[2] < tooth.z - 1.3 * nozzle
        )
          break
        tips.push(tine)
      }
      if (tips.length !== teeth.length) continue
      geometry.push(keep(wasm.Manifold.union([wall, base, ...tips])))
      fins.push(fin)
    }
    if (!fins.length) return none
    const support = keep(wasm.Manifold.union(geometry))
    const joined = keep(keep(part.add(support)).removeDegenerates())
    const expected = part.volume() + support.volume() - keep(part.intersect(support)).volume()
    if (
      !(joined.volume() > part.volume()) ||
      Math.abs(joined.volume() - expected) > Math.max(0.001, expected * 1e-5)
    )
      throw Error('This copy changed too much. Try another angle.')
    const fused = fromManifold(joined, '#317898', 'Print copy').geometry
    const outside = fromManifold(
      keep(keep(support.subtract(part)).removeDegenerates()),
      '#fa842c',
      'Temporary fins',
    )
    const dims = new T.Box3()
      .setFromBufferAttribute(fused.getAttribute('position') as T.BufferAttribute)
      .getSize(new T.Vector3())
      .toArray()
    if (!checkSize(printer, dims).fits) throw Error('The feet need more room on this plate.')
    const trial: Model = { ...model, dimensions: dims, stlSolid: fused, parts: [...model.parts, outside] }
    const withFins = stats(trial) // includes a validated, single-body binary STL round trip
    return { model: trial, finished, bare, withFins, fins, size }
  } finally {
    for (const s of owned) s.delete()
  }
}

export type FinTrial = Awaited<ReturnType<typeof finTrial>>
export function trialAllowed(r: Pick<FinTrial, 'withFins' | 'fins'>) {
  return r.fins.length > 0 && (r.withFins?.margin ?? 0) > 0 && (r.withFins?.footprint ?? 0) > 0
}
export function trialStl(r: FinTrial) {
  if (!trialAllowed(r)) throw Error('This copy needs more support. Try another angle or use your slicer.')
  return exportStl(r.model)
}

// A short ledge for comparing the same settings before trying a large print.
export function finCoupon() {
  return buildModel({
    ...defaultDesign('custom'),
    name: 'Fin test ledge',
    size: 32,
    parts: [
      { shape: 'box', size: [12, 16, 20], center: [-10, 0, 10], color: 0 },
      { shape: 'box', size: [32, 16, 4], center: [0, 0, 19], color: 0 },
    ],
  })
}

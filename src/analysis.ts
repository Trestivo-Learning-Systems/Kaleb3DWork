import type { Design } from './contracts'
import type { Model } from './geometry'
import { exportStl } from './geometry'

export const upgrades: Record<Design['kind'], [string, string, string]> = {
  robot: [
    'Protect the arms',
    'Hands and antennas can catch on things. A wide collar spreads bumps where the antenna meets the head. Try Extra details to thicken the stem.',
    'Move both hands closer to the body and give the antenna a thicker stem for play.',
  ],
  rocket: [
    'Keep it upright',
    'A taller rocket tips more easily. Widen the feet and keep their bottoms level.',
    'Give my rocket a wide launch pad and sturdy fins that all touch the ground.',
  ],
  tag: [
    'Protect the loop',
    'A backpack pulls on the ring. Leave plenty of material between the hole and the edge.',
    'How thick should I make the area around the key ring for a backpack?',
  ],
  top: [
    'Balance the spin',
    'Keep both sides equal and the handle centered. A thicker stem helps it survive a drop.',
    'How can I test whether my spinning top is balanced?',
  ],
  vase: [
    'Make it steady',
    'Flowers add weight up high. Give the vase a broad foot and use dry flowers until it passes a leak test.',
    'How can I keep my vase steady with tall flowers?',
  ],
  tray: [
    'Strengthen the corners',
    'Corners take bumps. Round them and make the floor thicker if the tray will carry heavy things.',
    'How can I make the corners of this tray tougher?',
  ],
  tile: [
    'Keep it flat',
    'This tile has a flat back. A thicker base resists bending, especially on a long picture. Fine details can disappear in the slice.',
    'How does base thickness change how easily a picture tile can bend?',
  ],
  custom: [
    'Find weak spots',
    'Imagine dropping it. Thin sticks and tiny joints are easy to break. Give them wider connections.',
    'Show a tougher version with thicker joints, big overlaps and a broad flat base. Keep the same style.',
  ],
}
type Point = [number, number]
const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
// Convex hull of the outer contact points, including multiple feet.
function supportPolygon(points: Point[]) {
  const half = (sorted: Point[]) => {
    const hull: Point[] = []
    for (const p of sorted) {
      while (hull.length > 1 && cross(hull.at(-2)!, hull.at(-1)!, p) <= 0) hull.pop()
      hull.push(p)
    }
    return hull.slice(0, -1)
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  return [...half(points), ...half(points.reverse())]
}
// Treat the object as a uniform solid resting on a rigid horizontal surface.
// A printed object's infill, purge, supports and contents will change this.
function estimateBalance(points: Point[], moments: number[], volume: number) {
  const hull = supportPolygon(points)
  const [cx, cy, height] = moments.map((m) => m / volume)
  if (hull.length < 3 || height <= 0 || !Number.isFinite(height)) return null
  let margin = Infinity
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]
    margin = Math.min(margin, cross(a, b, [cx, cy]) / Math.hypot(b[0] - a[0], b[1] - a[1]))
  })
  if (!Number.isFinite(margin)) return null
  return { cx, cy, height, margin, hull }
}
// Measure the exterior STL. Bed/contact and downward area are approximate checks,
// independent of slicer support paths, actual adhesion or mechanical load testing.
export function measureMesh(model: Model) {
  const data = exportStl(model)
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength),
    count = view.getUint32(80, true)
  let footprint = 0,
    overhang = 0,
    volume = 0
  const moments = [0, 0, 0],
    contacts: Point[] = []
  for (let i = 0; i < count; i++) {
    const f = (j: number) => view.getFloat32(96 + i * 50 + 4 * j, true)
    const x = f(0),
      y = f(1),
      z = f(2),
      u = f(3) - x,
      v = f(4) - y,
      w = f(5) - z,
      a = f(6) - x,
      b = f(7) - y,
      c = f(8) - z
    const nx = v * c - w * b,
      ny = w * a - u * c,
      nz = u * b - v * a
    const tetra = (x * nx + y * ny + z * nz) / 6
    volume += tetra
    moments[0] += (tetra * (3 * x + u + a)) / 4
    moments[1] += (tetra * (3 * y + v + b)) / 4
    moments[2] += (tetra * (3 * z + w + c)) / 4
    if (nz >= 0) continue
    if (Math.max(z, z + w, z + c) < 0.04) {
      footprint -= nz / 2
      contacts.push([x, y], [x + u, y + v], [x + a, y + b])
    } else if (nz < -0.7071 * Math.hypot(nx, ny, nz)) overhang -= nz / 2
  }
  const [x, y] = model.dimensions
  const tiny = footprint < 0.08 * x * y
  const balance = estimateBalance(contacts, moments, volume)
  return {
    footprint,
    overhang,
    volume,
    count,
    tiny,
    balance,
    summary: [
      ...(balance && balance.margin <= 0
        ? ['The weight looks off to one side. Widen the base or move the heavy part closer to the middle.']
        : []),
      tiny
        ? 'Only a small patch touches the plate. Check the orientation and brim with an adult.'
        : 'Look for a solid first layer under the whole base.',
      overhang > 10
        ? 'Some surfaces face down. Check for islands and supports in the sliced preview.'
        : 'Step through the layers in Flash Studio and look for unsupported starts.',
      upgrades[model.design.kind][1],
      ...model.warnings,
    ],
  }
}

import { Vector3, Matrix4 } from 'three'
import type { PrecisionFeature } from './types'
type XYZ = [number, number, number]

export function faceAxes(normal: XYZ) {
  if (!Array.isArray(normal) || normal.length !== 3 || !normal.every(Number.isFinite))
    throw Error('Choose another face for this detail.')
  const outward = new Vector3(...normal)
  if (Math.abs(outward.length() - 1) > 0.001) throw Error('Pick a flat face for this detail.')
  outward.normalize()
  // Side labels read upright when viewed from outside. Near the poles, keep
  // over-the-top lettering aligned to the bed instead of spinning with tiny slopes.
  const up = Math.abs(outward.z) > 0.85 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)
  const right = up.clone().cross(outward).normalize()
  up.crossVectors(outward, right)
  return new Matrix4().makeBasis(right, up, outward)
}

function bite({ height, operation }: PrecisionFeature) {
  // Clearing a number field briefly produces NaN. Preserve the anchor until the next digit.
  if (!Number.isFinite(height) || height <= 0) return 0
  const overlap = Math.min(0.2, height / 2)
  return operation === 'add' ? overlap : height - overlap
}

function offset(f: PrecisionFeature, normal: XYZ, point: XYZ, delta: number) {
  const [x, y, z] = point.map((v, i) => Math.round((v + normal[i] * delta) * 10000) / 10000)
  return { ...f, normal, x, y, z }
}

export function placeDetail(f: PrecisionFeature, point: XYZ, normal: XYZ, target: number) {
  faceAxes(normal)
  return offset({ ...f, target }, normal, point, -bite(f))
}

/** A change from raised to engraved keeps the contact point on the clicked face. */
export function resizeDetail(
  f: PrecisionFeature,
  change: Partial<Pick<PrecisionFeature, 'operation' | 'height'>>,
) {
  const next = { ...f, ...change }
  return f.normal ? offset(next, f.normal, [f.x, f.y, f.z], bite(f) - bite(next)) : next
}

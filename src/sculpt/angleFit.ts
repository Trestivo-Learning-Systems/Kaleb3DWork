import { BufferAttribute, BufferGeometry } from 'three'
import type { Model } from '../geometry'
import { maskSide, overlap, perspective, type Camera, type PhotoTarget } from './projection'

const limits = { azimuth: 24, elevation: 16, minDistance: 2.4, maxDistance: 10 }
const grid = 36

// Collapse nearby surface vertices into cells for the search only. Rasterizing
// those triangles still leaves gaps between parts and preserves the outline's
// concavities better than a hull or a sparse point cloud.
function silhouetteProxy(model: Model) {
  const solid = model.stlSolid!
  const positions = solid.getAttribute('position')
  const indices = solid.index
  const count = indices?.count ?? positions.count
  if (count < 9000) return

  const cellSize = Math.max(...model.dimensions) / (grid - 1)
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity
  for (let i = 0; i < positions.count; i++) {
    minX = Math.min(minX, positions.getX(i))
    minY = Math.min(minY, positions.getY(i))
    minZ = Math.min(minZ, positions.getZ(i))
  }

  const cells = new Int32Array(grid ** 3).fill(-1)
  const points: number[] = []
  const weights: number[] = []
  const remap = new Uint32Array(positions.count)
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i)
    const a = Math.min(grid - 1, Math.floor((x - minX) / cellSize))
    const b = Math.min(grid - 1, Math.floor((y - minY) / cellSize))
    const c = Math.min(grid - 1, Math.floor((z - minZ) / cellSize))
    const cell = (a * grid + b) * grid + c
    let index = cells[cell]
    if (index === -1) {
      index = cells[cell] = weights.length
      points.push(x, y, z)
      weights.push(1)
    } else {
      points[index * 3] += x
      points[index * 3 + 1] += y
      points[index * 3 + 2] += z
      weights[index]++
    }
    remap[i] = index
  }
  for (let i = 0; i < points.length; i++) points[i] /= weights[Math.floor(i / 3)]

  const triangles: number[] = []
  const seen = new Set<number>()
  for (let i = 0; i < count; i += 3) {
    const a = remap[indices ? indices.getX(i) : i]
    const b = remap[indices ? indices.getX(i + 1) : i + 1]
    const c = remap[indices ? indices.getX(i + 2) : i + 2]
    if (a === b || b === c || a === c) continue
    const low = Math.min(a, b, c)
    const high = Math.max(a, b, c)
    const key = (low * weights.length + a + b + c - low - high) * weights.length + high
    if (seen.has(key)) continue
    triangles.push(a, b, c)
    seen.add(key)
  }
  if (!triangles.length || triangles.length >= count / 2) return
  const proxy = new BufferGeometry()
  proxy.setAttribute('position', new BufferAttribute(Float32Array.from(points), 3))
  proxy.setIndex(new BufferAttribute(Uint32Array.from(triangles), 1))
  return proxy
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
type Match = { camera: Camera; merit: number; score: number }

/**
 * Refine a coarse angled-photo camera against the normalized silhouette.
 * Angles stay near the seed and distance changes only perspective strength.
 * Retain the seed when a measured full-mesh gain is too small to trust.
 */
export function fitAngleCamera(model: Model, front: PhotoTarget, seed: Camera): Camera {
  const solid = model.stlSolid
  const position = solid?.getAttribute('position')
  const count = solid?.index?.count ?? position?.count ?? 0
  if (
    !position ||
    !count ||
    count % 3 ||
    count > 750_000 ||
    position.count > 750_000 ||
    !model.dimensions.every((n) => Number.isFinite(n) && n > 0) ||
    ![seed.azimuth, seed.elevation, seed.distance].every(Number.isFinite) ||
    seed.elevation < -10 ||
    seed.elevation > 45 ||
    seed.distance < limits.minDistance ||
    seed.distance > limits.maxDistance ||
    front.mask.length !== maskSide ** 2
  )
    return seed
  let targetArea = 0
  for (const pixel of front.mask) {
    if (pixel > 1) return seed
    targetArea += pixel
  }
  if (targetArea < 220 || targetArea > 18_000) return seed

  const full = (camera: Camera) => overlap(perspective(model, camera), front.mask)
  const baseline = full(seed)
  if (baseline < 0.36 || baseline > 0.98) return seed

  const proxy = silhouetteProxy(model)
  const search = proxy ? { ...model, stlSolid: proxy } : model
  const candidates = new Map<string, Match>()
  const penalty = (camera: Camera) =>
    0.00012 * Math.abs(camera.azimuth - seed.azimuth) +
    0.00025 * Math.abs(camera.elevation - seed.elevation) +
    0.004 * Math.abs(Math.log(camera.distance / seed.distance))

  function visit(azimuth: number, elevation: number, distance: number) {
    const camera = {
      azimuth:
        Math.round(clamp(azimuth, seed.azimuth - limits.azimuth, seed.azimuth + limits.azimuth) * 10) / 10,
      elevation:
        Math.round(
          clamp(
            elevation,
            Math.max(-10, seed.elevation - limits.elevation),
            Math.min(45, seed.elevation + limits.elevation),
          ) * 10,
        ) / 10,
      distance:
        Math.round(
          clamp(
            distance,
            Math.max(limits.minDistance, seed.distance * 0.4),
            Math.min(limits.maxDistance, seed.distance * 1.4),
          ) * 100,
        ) / 100,
    }
    const key = [camera.azimuth, camera.elevation, camera.distance].join('/')
    const existing = candidates.get(key)
    if (existing) return existing
    const score = overlap(perspective(search, camera), front.mask)
    const match = { camera, score, merit: score - penalty(camera) }
    candidates.set(key, match)
    return match
  }

  let best = visit(seed.azimuth, seed.elevation, seed.distance)
  for (const yaw of [0, -12, 12, -24, 24])
    for (const pitch of [0, -10, 10])
      for (const factor of [1, 0.48, 0.72, 1.35]) {
        const match = visit(seed.azimuth + yaw, seed.elevation + pitch, seed.distance * factor)
        if (match.merit > best.merit) best = match
      }

  // Near a good match, a few degrees change which leg or handle is visible.
  // Search small yaw and tilt changes together with perspective, even if
  // none of the coarse steps alone improved the score.
  if (baseline > 0.65 && !front.warning) {
    for (const yaw of [-3, 0, 3])
      for (const pitch of [-3, 0, 3])
        for (const zoom of [0.75, 1, 1.25]) {
          const match = visit(seed.azimuth + yaw, seed.elevation + pitch, seed.distance * zoom)
          if (match.merit > best.merit) best = match
        }
  }
  for (const [angle, zoom] of [
    [5, 0.16],
    [2, 0.07],
  ]) {
    const { azimuth, elevation, distance } = best.camera
    for (const [yaw, pitch, shift] of [
      [-1, 0, 0],
      [1, 0, 0],
      [0, -1, 0],
      [0, 1, 0],
      [-1, -1, 0],
      [-1, 1, 0],
      [1, -1, 0],
      [1, 1, 0],
      [0, 0, -1],
      [0, 0, 1],
    ]) {
      const match = visit(azimuth + yaw * angle, elevation + pitch * angle, distance * (1 + shift * zoom))
      if (match.merit > best.merit) best = match
    }
  }
  proxy?.dispose()

  const minimumGain = front.warning ? 0.025 : 0.012
  const strongest = [...candidates.values()].sort((a, b) => b.merit - a.merit).slice(0, 6)
  let accepted = seed
  let merit = baseline + 0.005
  for (const match of strongest) {
    const score = proxy ? full(match.camera) : match.score
    const improvement = score - penalty(match.camera)
    if (score >= baseline + minimumGain && improvement > merit) {
      accepted = match.camera
      merit = improvement
    }
  }
  // The proxy can merge toes and shift the optimum by a degree. Polish on
  // the actual triangles only for a promising, reasonably sized sculpture.
  if (accepted !== seed && merit > 0.75 && count <= 450_000) {
    for (const [angle, zoom] of [
      [1, 0.2],
      [0.5, 0.09],
    ]) {
      for (const key of ['azimuth', 'elevation', 'distance'] as const) {
        const start = accepted
        for (const sign of [-1, 1]) {
          const value = key === 'distance' ? start.distance * (1 + sign * zoom) : start[key] + sign * angle
          if (
            key === 'distance' &&
            (value < Math.max(limits.minDistance, seed.distance * 0.4) ||
              value > Math.min(limits.maxDistance, seed.distance * 1.4))
          )
            continue
          if (
            key === 'elevation' &&
            (value < -10 || value > 45 || Math.abs(value - seed.elevation) > limits.elevation)
          )
            continue
          if (key === 'azimuth' && Math.abs(value - seed.azimuth) > limits.azimuth) continue
          const camera = { ...start, [key]: value }
          const score = full(camera)
          const adjusted = score - penalty(camera)
          if (score >= baseline + minimumGain && adjusted > merit) {
            accepted = camera
            merit = adjusted
          }
        }
      }
    }
  }
  return accepted
}

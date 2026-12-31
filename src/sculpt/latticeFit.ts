import type { XYZ } from '../contracts'
import type { Model } from '../geometry'
import type { PhotoLattice } from '../geometry/photoLattice'
import { maskSide, maskSpan, overlap, type Camera, type Mask } from './projection'
import type { Registration } from './registration'

const side = maskSide
const radians = Math.PI / 180
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))
const sampleLimit = 440
const tile = 12
const tileSide = Math.ceil(side / tile)

type Edge = { x: number; y: number; nx: number; ny: number; pixel: number }
type Projection = {
  x: Float64Array
  y: Float64Array
  depth: Float64Array
  mask: Mask
  owner: Int32Array
  right: XYZ
  down: XYZ
  away: XYZ
  focus: number
  scale: number
  centerX: number
  centerY: number
  extrema: [number, number, number, number]
  widthDominates: boolean
}
type Stencil = { base: Int32Array; weights: Float32Array }
type Term = { cells: Int32Array; weights: Float32Array; direction: XYZ }
type Row = Term & { residual: number; framing: Term[]; coeff: number[] }

function bounds(points: Float64Array) {
  const low: XYZ = [Infinity, Infinity, Infinity],
    high: XYZ = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < points.length; i += 3) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], points[i + axis])
      high[axis] = Math.max(high[axis], points[i + axis])
    }
  }
  return { low, high }
}

function cubic(t: number, out: Float32Array, i: number) {
  const u = 1 - t
  out[i] = u ** 3 / 6
  out[i + 1] = (4 - 6 * t ** 2 + 3 * t ** 3) / 6
  out[i + 2] = (4 - 6 * u ** 2 + 3 * u ** 3) / 6
  out[i + 3] = t ** 3 / 6
}

async function stencils(points: Float64Array, grid: PhotoLattice, stop: () => void): Promise<Stencil> {
  const strideX = grid.shape[1] * grid.shape[2],
    strideY = grid.shape[2]
  const base = new Int32Array(points.length / 3),
    weights = new Float32Array(base.length * 12)
  for (let vertex = 0; vertex < base.length; vertex++) {
    if (!(vertex % 8192)) {
      await pause()
      stop()
    }
    const coordinates = [0, 1, 2].map(
      (axis) => (points[vertex * 3 + axis] - grid.origin[axis]) / grid.spacing,
    )
    const cell = coordinates.map(Math.floor)
    base[vertex] = (cell[0] - 1) * strideX + (cell[1] - 1) * strideY + cell[2] - 1
    for (let axis = 0; axis < 3; axis++)
      cubic(coordinates[axis] - cell[axis], weights, vertex * 12 + axis * 4)
  }
  return { base, weights }
}

async function deform(
  points: Float64Array,
  s: Stencil,
  g: PhotoLattice,
  controls: Float64Array,
  stop: () => void,
) {
  const out = new Float64Array(points.length),
    strideX = g.shape[1] * g.shape[2],
    strideY = g.shape[2]
  const { base, weights } = s
  for (let vertex = 0; vertex < base.length; vertex++) {
    if (!(vertex % 4096)) {
      await pause()
      stop()
    }
    const w = vertex * 12,
      p = vertex * 3
    let dx = 0,
      dy = 0,
      dz = 0
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const at = (base[vertex] + i * strideX + j * strideY) * 3
        const ij = weights[w + i] * weights[w + j + 4]
        for (let k = 0; k < 4; k++) {
          const f = ij * weights[w + 8 + k],
            n = at + k * 3
          dx += f * controls[n]
          dy += f * controls[n + 1]
          dz += f * controls[n + 2]
        }
      }
    out[p] = points[p] + dx
    out[p + 1] = points[p + 1] + dy
    out[p + 2] = points[p + 2] + dz * clamp(points[p + 2] / g.fadeMM, 0, 1)
  }
  return out
}

// The framing matches the application's outline comparison. Retain a nearest
// visible face for each covered pixel so hidden parts don't supply edge matches.
async function project(
  points: Float64Array,
  triangles: Uint32Array,
  c: Camera,
  stop: () => void,
): Promise<Projection> {
  const cs = Math.cos(c.azimuth * radians),
    sn = Math.sin(c.azimuth * radians)
  const ce = Math.cos(c.elevation * radians),
    se = Math.sin(c.elevation * radians)
  const right: XYZ = [cs, sn, 0],
    down: XYZ = [sn * se, -cs * se, -ce],
    away: XYZ = [-sn * ce, cs * ce, -se]
  const { low, high } = bounds(points)
  const focus = c.distance * Math.max(...high.map((v, axis) => v - low[axis]))
  const centerZ = (high[2] + low[2]) / 2,
    count = points.length / 3
  const x = new Float64Array(count),
    y = new Float64Array(count),
    depth = new Float64Array(count)
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  const extrema: Projection['extrema'] = [0, 0, 0, 0]
  for (let i = 0; i < count; i++) {
    const a = points[3 * i],
      b = points[3 * i + 1],
      z = points[3 * i + 2] - centerZ
    const d = a * away[0] + b * away[1] + z * away[2],
      lens = 1 / (1 + d / focus)
    const u = (x[i] = (a * right[0] + b * right[1]) * lens)
    const v = (y[i] = (a * down[0] + b * down[1] + z * down[2]) * lens)
    depth[i] = d
    if (u < minX) {
      minX = u
      extrema[0] = i
    }
    if (u > maxX) {
      maxX = u
      extrema[1] = i
    }
    if (v < minY) {
      minY = v
      extrema[2] = i
    }
    if (v > maxY) {
      maxY = v
      extrema[3] = i
    }
  }
  const scale = maskSpan / Math.max(maxX - minX, maxY - minY)
  const centerX = (minX + maxX) / 2,
    centerY = (minY + maxY) / 2
  for (let i = 0; i < count; i++) {
    x[i] = (x[i] - centerX) * scale + side / 2
    y[i] = (y[i] - centerY) * scale + side / 2
  }
  const mask = new Uint8Array(side ** 2),
    owner = new Int32Array(side ** 2).fill(-1)
  const nearest = new Float64Array(side ** 2).fill(Infinity)
  for (let i = 0; i < triangles.length; i += 3) {
    if (!(i % 49152)) {
      await pause()
      stop()
    }
    let a = triangles[i],
      b = triangles[i + 1],
      z = triangles[i + 2]
    if (y[a] > y[b]) [a, b] = [b, a]
    if (y[b] > y[z]) [b, z] = [z, b]
    if (y[a] > y[b]) [a, b] = [b, a]
    const h = y[z] - y[a]
    if (h <= 1e-9) continue
    const det = (x[b] - x[a]) * (y[z] - y[a]) - (y[b] - y[a]) * (x[z] - x[a])
    if (Math.abs(det) <= 1e-9) continue
    const depthB = ((y[z] - y[a]) * (depth[b] - depth[a]) - (y[b] - y[a]) * (depth[z] - depth[a])) / det
    const depthC = ((x[b] - x[a]) * (depth[z] - depth[a]) - (x[z] - x[a]) * (depth[b] - depth[a])) / det
    for (let row = Math.max(0, Math.ceil(y[a] - 0.5)); row < side && row + 0.5 < y[z]; row++) {
      const py = row + 0.5,
        p = py < y[b] ? a : b,
        q = py < y[b] ? b : z
      const left = x[a] + ((py - y[a]) * (x[z] - x[a])) / h
      const corner = x[p] + ((py - y[p]) * (x[q] - x[p])) / (y[q] - y[p])
      const l = Math.max(0, Math.ceil(Math.min(left, corner) - 0.5))
      const r = Math.min(side - 1, Math.floor(Math.max(left, corner) - 0.5))
      const startDepth = depth[a] + (py - y[a]) * depthC + (l + 0.5 - x[a]) * depthB
      for (let column = l; column <= r; column++) {
        const pixel = side * row + column,
          d = startDepth + (column - l) * depthB
        mask[pixel] = 1
        if (d < nearest[pixel]) {
          nearest[pixel] = d
          owner[pixel] = i
        }
      }
    }
  }
  return {
    x,
    y,
    depth,
    mask,
    owner,
    right,
    down,
    away,
    focus,
    scale,
    centerX,
    centerY,
    extrema,
    widthDominates: maxX - minX >= maxY - minY,
  }
}

function outline(mask: Mask) {
  const edges: Edge[] = []
  for (let y = 2; y < side - 2; y++)
    for (let x = 2; x < side - 2; x++) {
      const pixel = y * side + x
      if (!mask[pixel]) continue
      const dx = mask[pixel - 1] - mask[pixel + 1],
        dy = mask[pixel - side] - mask[pixel + side]
      if (!dx && !dy) continue
      let nx = dx,
        ny = dy
      for (let k = -2; k <= 2; k++) {
        nx += mask[pixel + k * side - 2] - mask[pixel + k * side + 2]
        ny += mask[pixel - 2 * side + k] - mask[pixel + 2 * side + k]
      }
      const length = Math.hypot(nx, ny)
      if (length)
        edges.push({ x: x + 0.5 + 0.5 * dx, y: y + 0.5 + 0.5 * dy, nx: nx / length, ny: ny / length, pixel })
    }
  return edges
}

function edgeSearch(edges: Edge[]) {
  const buckets = Array.from({ length: tileSide ** 2 }, (): Edge[] => [])
  for (const e of edges) buckets[Math.floor(e.y / tile) * tileSide + Math.floor(e.x / tile)].push(e)
  return (e: Edge, radius: number) => {
    let best: Edge | undefined,
      cost = radius ** 2
    for (
      let y = Math.max(0, Math.floor((e.y - radius) / tile));
      y <= Math.min(tileSide - 1, Math.floor((e.y + radius) / tile));
      y++
    )
      for (
        let x = Math.max(0, Math.floor((e.x - radius) / tile));
        x <= Math.min(tileSide - 1, Math.floor((e.x + radius) / tile));
        x++
      )
        for (const neighbor of buckets[y * tileSide + x]) {
          const align = e.nx * neighbor.nx + e.ny * neighbor.ny
          if (align < 0.35) continue
          const error = (neighbor.x - e.x) ** 2 + (neighbor.y - e.y) ** 2 + 8 * (1 - align)
          if (error < cost) {
            best = neighbor
            cost = error
          }
        }
    return best
  }
}

function term(anchor: number[], direction: XYZ, grid: PhotoLattice): Term {
  const coords = anchor.map((mm, i) => (mm - grid.origin[i]) / grid.spacing),
    index = coords.map(Math.floor)
  const cells = new Int32Array(64),
    weights = new Float32Array(64),
    basis = new Float32Array(12)
  for (let i = 0; i < 3; i++) cubic(coords[i] - index[i], basis, i * 4)
  const strideX = grid.shape[1] * grid.shape[2],
    strideY = grid.shape[2]
  const start = (index[0] - 1) * strideX + (index[1] - 1) * strideY + index[2] - 1
  let n = 0
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      for (let k = 0; k < 4; k++) {
        cells[n] = start + i * strideX + j * strideY + k
        weights[n++] = basis[i] * basis[j + 4] * basis[k + 8]
      }
  return { cells, weights, direction }
}

function matchRows(
  points: Float64Array,
  triangles: Uint32Array,
  p: Projection,
  target: Edge[],
  grid: PhotoLattice,
  single: boolean,
  priority: number,
) {
  const current = outline(p.mask),
    nearest = edgeSearch(target),
    reverse = edgeSearch(current)
  const rows: Row[] = []
  const radius = single ? 12 : 16
  // The outline renderer recenters and uniformly scales each projection.
  // Include the derivatives of its four framing extrema so the optimizer
  // doesn't spend the displacement budget on canceled translation or scale.
  const framing = p.extrema.map((vertex, i) => {
    const xAxis = i < 2,
      screen = xAxis ? p.x[vertex] : p.y[vertex]
    const coord = (screen - side / 2) / p.scale + (xAxis ? p.centerX : p.centerY)
    const axis = xAxis ? p.right : p.down
    const lens = 1 / (1 + p.depth[vertex] / p.focus)
    const direction = axis.map((v, k) => lens * (v - (coord * p.away[k]) / p.focus)) as XYZ
    const anchor = [0, 1, 2].map((k) => points[vertex * 3 + k])
    direction[2] *= clamp(anchor[2] / grid.fadeMM, 0, 1)
    return term(anchor, direction, grid)
  })
  function row(edge: Edge, to: Edge, inverse: boolean) {
    const error = (to.x - edge.x) * edge.nx + (to.y - edge.y) * edge.ny
    if (Math.abs(error) < 0.18) return
    const at = p.owner[edge.pixel]
    if (at < 0) return
    const a = triangles[at],
      b = triangles[at + 1],
      c = triangles[at + 2]
    const bx = p.x[b] - p.x[a],
      by = p.y[b] - p.y[a],
      cx = p.x[c] - p.x[a],
      cy = p.y[c] - p.y[a]
    const x = (edge.pixel % side) + 0.5 - p.x[a],
      y = Math.floor(edge.pixel / side) + 0.5 - p.y[a]
    const det = bx * cy - by * cx
    if (Math.abs(det) < 1e-8) return
    const v = clamp((x * cy - y * cx) / det, 0, 1),
      w = clamp((bx * y - by * x) / det, 0, 1 - v)
    const u = 1 - v - w
    // Correct screen barycentrics for perspective before locating the sample in 3D.
    const pa = u / (1 + p.depth[a] / p.focus),
      pb = v / (1 + p.depth[b] / p.focus),
      pc = w / (1 + p.depth[c] / p.focus)
    const weight = pa + pb + pc
    const anchor = [0, 1, 2].map(
      (k) => (pa * points[a * 3 + k] + pb * points[b * 3 + k] + pc * points[c * 3 + k]) / weight,
    )
    const align = edge.nx * to.nx + edge.ny * to.ny
    const tone = Math.sqrt(((inverse ? 0.62 : 1) * priority * align) / (1 + (error / 7) ** 2))
    const projX = edge.x - side / 2,
      projY = edge.y - side / 2
    const depthCorrection =
      (edge.nx * (projX / p.scale + p.centerX) + edge.ny * (projY / p.scale + p.centerY)) / p.focus
    const direction = p.right.map(
      (right, k) => tone * weight * (edge.nx * right + edge.ny * p.down[k] - depthCorrection * p.away[k]),
    ) as XYZ
    direction[2] *= clamp(anchor[2] / grid.fadeMM, 0, 1)
    const frameScale = (tone * (projX * edge.nx + projY * edge.ny)) / maskSpan
    const coeff = [(-tone * edge.nx) / 2, (-tone * edge.nx) / 2, (-tone * edge.ny) / 2, (-tone * edge.ny) / 2]
    const dominant = p.widthDominates ? 0 : 2
    coeff[dominant] += frameScale
    coeff[dominant + 1] -= frameScale
    const limit = single ? 1.8 : 2.8
    rows.push({
      ...term(anchor, direction, grid),
      framing,
      coeff,
      residual: tone * clamp(error / p.scale, -limit, limit),
    })
  }
  const stride = Math.max(1, Math.ceil(current.length / sampleLimit))
  for (let i = 0; i < current.length; i += stride) {
    const match = nearest(current[i], radius)
    if (match) row(current[i], match, false)
  }
  const otherStride = Math.max(1, Math.ceil(target.length / sampleLimit))
  for (let i = 0; i < target.length; i += otherStride) {
    const match = reverse(target[i], radius)
    if (match) row(match, target[i], true)
  }
  return rows
}

function neighbors(g: PhotoLattice) {
  const [nx, ny, nz] = g.shape,
    edges: Array<[number, number]> = []
  for (let x = 0; x < nx; x++)
    for (let y = 0; y < ny; y++)
      for (let z = 0; z < nz; z++) {
        const at = (x * ny + y) * nz + z
        if (x + 1 < nx) edges.push([at * 3, (at + ny * nz) * 3])
        if (y + 1 < ny) edges.push([at * 3, (at + nz) * 3])
        if (z + 1 < nz) edges.push([at * 3, (at + 1) * 3])
      }
  return edges
}

function projectTerm({ cells, weights, direction: [dx, dy, dz] }: Term, vector: Float64Array) {
  let projected = 0
  for (let k = 0; k < 64; k++) {
    const i = cells[k] * 3
    projected += weights[k] * (vector[i] * dx + vector[i + 1] * dy + vector[i + 2] * dz)
  }
  return projected
}

function transposeTerm(
  { cells, weights, direction: [dx, dy, dz] }: Term,
  amount: number,
  vector: Float64Array,
) {
  for (let k = 0; k < 64; k++) {
    const i = cells[k] * 3,
      value = amount * weights[k]
    vector[i] += value * dx
    vector[i + 1] += value * dy
    vector[i + 2] += value * dz
  }
}

// Sparse damped least squares with a Laplacian on the shared control grid.
// Solve the normal equations without constructing either a dense matrix or
// an independent deformation for each view.
async function solve(
  rows: Row[],
  controls: Float64Array,
  edges: Array<[number, number]>,
  single: boolean,
  stop: () => void,
) {
  const size = controls.length,
    damp = single ? 0.135 : 0.065,
    smooth = single ? 0.135 : 0.085
  const rhs = new Float64Array(size),
    diagonal = new Float64Array(size).fill(damp)
  const anchors = [...new Set(rows.flatMap((row) => row.framing))]
  const rhsFraming = new Map<Term, number>()
  const diagonalFraming = new Map<Term, number>()
  for (const row of rows) {
    transposeTerm(row, row.residual, rhs)
    for (let i = 0; i < 64; i++) {
      const p = row.cells[i] * 3
      for (let axis = 0; axis < 3; axis++) {
        const v = row.weights[i] * row.direction[axis]
        diagonal[p + axis] += v * v
      }
    }
    row.framing.forEach((frame, i) => {
      rhsFraming.set(frame, (rhsFraming.get(frame) ?? 0) + row.coeff[i] * row.residual)
      diagonalFraming.set(frame, (diagonalFraming.get(frame) ?? 0) + row.coeff[i] ** 2)
    })
  }
  for (const anchor of anchors) {
    transposeTerm(anchor, rhsFraming.get(anchor)!, rhs)
    const weight = diagonalFraming.get(anchor)!
    for (let i = 0; i < 64; i++)
      for (let j = 0; j < 3; j++)
        diagonal[anchor.cells[i] * 3 + j] += weight * (anchor.weights[i] * anchor.direction[j]) ** 2
  }
  for (const [a, b] of edges)
    for (let i = 0; i < 3; i++) {
      diagonal[a + i] += smooth
      diagonal[b + i] += smooth
      const roughness = smooth * (controls[a + i] - controls[b + i])
      rhs[a + i] -= roughness
      rhs[b + i] += roughness
    }
  for (let i = 0; i < size; i++) rhs[i] -= damp * 0.28 * controls[i]
  const x = new Float64Array(size),
    r = rhs,
    d = r.map((v, i) => v / diagonal[i]),
    q = new Float64Array(size)
  const dot = (a: Float64Array, b: Float64Array) => a.reduce((sum, value, i) => sum + value * b[i], 0)
  let residual = dot(r, d)
  const startingResidual = residual
  for (
    let iteration = 0;
    iteration < 16 && residual > Math.max(1e-10, startingResidual * 0.0006);
    iteration++
  ) {
    if (!(iteration % 3)) {
      await pause()
      stop()
    }
    for (let i = 0; i < size; i++) q[i] = damp * d[i]
    for (const [a, b] of edges)
      for (let i = 0; i < 3; i++) {
        const diff = smooth * (d[a + i] - d[b + i])
        q[a + i] += diff
        q[b + i] -= diff
      }
    const projectAnchors = new Map(anchors.map((frame) => [frame, projectTerm(frame, d)]))
    const transposeAnchors = new Map(anchors.map((frame) => [frame, 0]))
    for (const row of rows) {
      let projected = projectTerm(row, d)
      row.framing.forEach((frame, i) => {
        projected += row.coeff[i] * projectAnchors.get(frame)!
      })
      transposeTerm(row, projected, q)
      row.framing.forEach((frame, i) => {
        transposeAnchors.set(frame, transposeAnchors.get(frame)! + row.coeff[i] * projected)
      })
    }
    for (const frame of anchors) transposeTerm(frame, transposeAnchors.get(frame)!, q)
    const denominator = dot(d, q)
    if (denominator <= 1e-12 || !Number.isFinite(denominator)) break
    const alpha = residual / denominator
    let nextResidual = 0
    for (let i = 0; i < size; i++) {
      x[i] += alpha * d[i]
      r[i] -= alpha * q[i]
      nextResidual += (r[i] * r[i]) / diagonal[i]
    }
    const beta = nextResidual / residual
    for (let i = 0; i < size; i++) d[i] = r[i] / diagonal[i] + beta * d[i]
    residual = nextResidual
  }
  return x
}

function capControls(
  controls: Float64Array,
  edges: Array<[number, number]>,
  grid: PhotoLattice,
  limit: number,
  focus: boolean,
  hidden?: XYZ,
) {
  for (let i = 0; i < controls.length; i += 3) {
    let x = controls[i],
      y = controls[i + 1],
      z = controls[i + 2]
    if (hidden) {
      const dot = x * hidden[0] + y * hidden[1] + z * hidden[2]
      x -= dot * hidden[0]
      y -= dot * hidden[1]
      z -= dot * hidden[2]
    }
    const mm = grid.origin[2] + ((i / 3) % grid.shape[2]) * grid.spacing
    const cap = limit * (0.5 + 0.5 * clamp(mm / grid.fadeMM, 0, 1))
    const length = Math.hypot(x, y, z),
      factor = length > cap ? cap / length : 1
    controls[i] = x * factor
    controls[i + 1] = y * factor
    controls[i + 2] = z * factor
  }
  // Soften a local crease without shrinking an unrelated correction across
  // the object. Each adjustment is a convex blend of two bounded controls.
  const localLimit = grid.spacing * (hidden ? 0.12 : focus ? 0.245 : 0.19)
  for (let pass = 0; pass < 3; pass++) {
    for (const [a, b] of edges) {
      const dx = controls[a] - controls[b],
        dy = controls[a + 1] - controls[b + 1],
        dz = controls[a + 2] - controls[b + 2]
      const length = Math.hypot(dx, dy, dz)
      if (length <= localLimit) continue
      const fraction = (1 - localLimit / length) * 0.5
      controls[a] -= dx * fraction
      controls[b] += dx * fraction
      controls[a + 1] -= dy * fraction
      controls[b + 1] += dy * fraction
      controls[a + 2] -= dz * fraction
      controls[b + 2] += dz * fraction
    }
  }
  let change = 0
  for (const [a, b] of edges)
    change = Math.max(
      change,
      Math.hypot(
        controls[a] - controls[b],
        controls[a + 1] - controls[b + 1],
        controls[a + 2] - controls[b + 2],
      ),
    )
  // Limit the spatial gradient as well as absolute displacement. This keeps
  // neighboring features from pinching and the unobserved volume conservative.
  const maxGradient = grid.spacing * (hidden ? 0.17 : 0.26)
  if (change > maxGradient)
    controls.forEach((value, i) => {
      controls[i] = (value * maxGradient) / change
    })
}

/** Fit a bounded correction to an already registered, unwarped mesh. The
 * caller still validates and compares the fully rebuilt material partitions. */
export async function fitPhotoLattice(
  model: Model,
  registration: Registration,
  stop: () => void,
  mode: 'balanced' | 'weakest' = 'balanced',
): Promise<PhotoLattice | undefined> {
  stop()
  const geometry = model.stlSolid,
    { targets, cameras } = registration
  if (
    !geometry ||
    model.design.heading ||
    model.design.photoFit ||
    targets.length < 1 ||
    targets.length > 4 ||
    targets.length !== cameras.length
  )
    return
  if (cameras.some((c) => ![c.azimuth, c.elevation, c.distance].every(Number.isFinite) || c.distance < 1.5))
    return
  if (
    targets.some(
      ({ mask, warning, reducedShadows }) =>
        (warning && !reducedShadows) || mask.length !== side ** 2 || mask.some((value) => value > 1),
    )
  )
    return
  const targetEdges = targets.map(({ mask }) => outline(mask))
  if (targetEdges.some((edges) => edges.length < 30)) return
  const positions = geometry.getAttribute('position'),
    index = geometry.getIndex(),
    count = index?.count ?? positions?.count
  if (!positions || !count || positions.count > 130_000 || count > 660_000 || count % 3) return
  const points = new Float64Array(positions.count * 3),
    triangles = new Uint32Array(count)
  for (let i = 0; i < positions.count; i++) {
    points[i * 3] = positions.getX(i)
    points[i * 3 + 1] = positions.getY(i)
    points[i * 3 + 2] = positions.getZ(i)
  }
  if (points.some((value) => !Number.isFinite(value))) return
  for (let i = 0; i < count; i++) triangles[i] = index ? index.getX(i) : i
  if (triangles.some((value) => value >= positions.count)) return
  const { low, high } = bounds(points),
    longest = Math.max(...high.map((value, i) => value - low[i]))
  if (
    low[2] < -0.05 ||
    low[2] > 0.05 ||
    longest < 12 ||
    longest > 250 ||
    high.some((v, axis) => v <= low[axis])
  )
    return
  // A fresh, slightly finer lattice lets the difficult view move small contours
  // without moving an entire neighboring part. Both solves start at the source.
  const focus = mode === 'weakest' && targets.length >= 3
  const spacing = clamp(longest / (focus ? 12.5 : 11.5), 6.5, 23),
    origin = low.map((mm) => (Math.floor(mm / spacing) - 3) * spacing) as XYZ
  const shape = high.map((mm, i) => Math.ceil((mm - origin[i]) / spacing) + 4) as XYZ
  const fadeMM = clamp(longest / 10, 6, 14)
  const grid: PhotoLattice = { spacing, origin, shape, fadeMM, control: [] }
  const latticeEdges = neighbors(grid),
    single = targets.length === 1
  // Three or more views constrain depth. A second pass may let corners move
  // more independently, with the same hard displacement and gradient caps.
  const limit = Math.min(single ? 2.7 : 4.5, longest * (single ? 0.036 : 0.055))
  let controls = new Float64Array(shape[0] * shape[1] * shape[2] * 3)
  async function projections(v: Float64Array) {
    const out: Projection[] = []
    for (const camera of cameras) out.push(await project(v, triangles, camera, stop))
    return out
  }
  const scores = (items: Projection[]) => items.map((p, i) => overlap(p.mask, targets[i].mask))
  const average = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  const merit = (xs: number[]) => 0.47 * average(xs) + 0.53 * Math.min(...xs)
  let projected = await projections(points)
  const original = scores(projected)
  if (Math.min(...original) < 0.46 || original.every((v) => v >= 0.995)) return
  const basis = await stencils(points, grid, stop)
  const baseline = average(original)
  let current = original
  for (let iteration = 0; iteration < (single ? 12 : 18); iteration++) {
    await pause()
    stop()
    const mean = average(current)
    const rows = projected.flatMap((p, i) => {
      // A shared fit should spend more of its correction on the most
      // mismatched views, without erasing agreement already established.
      const priority = 1 + (focus ? 12 : 5) * clamp((mean - current[i]) / 0.075, 0, 1)
      return matchRows(points, triangles, p, targetEdges[i], grid, single, priority)
    })
    if (rows.length < 20) break
    const update = await solve(rows, controls, latticeEdges, single, stop)
    let accepted = false
    for (const weight of [1.06, 0.59, 0.28]) {
      const next = controls.map((value, i) => value + weight * update[i])
      capControls(next, latticeEdges, grid, limit, focus, single ? projected[0].away : undefined)
      const candidate = await projections(await deform(points, basis, grid, next, stop))
      const fit = scores(candidate)
      if (
        merit(fit) <= merit(current) + 0.00016 ||
        average(fit) < baseline ||
        fit.some((score, i) => score < original[i] - 0.002)
      )
        continue
      controls = next
      projected = candidate
      current = fit
      accepted = true
      break
    }
    if (!accepted) break
  }
  stop()
  if (average(current) <= baseline + 0.0025) return
  grid.control = Array.from({ length: controls.length / 3 }, (_, i) => [
    controls[i * 3],
    controls[i * 3 + 1],
    controls[i * 3 + 2],
  ])
  return grid
}

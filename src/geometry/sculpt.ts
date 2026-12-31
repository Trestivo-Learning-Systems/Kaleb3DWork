import { photoWarp, type PhotoLattice } from './photoLattice'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import ManifoldModule from 'manifold-3d'
import type { Design, SculptForm } from '../contracts'
import type { Model, Part } from './index'

type Wasm = Awaited<ReturnType<typeof ManifoldModule>>
type Solid = InstanceType<Wasm['Manifold']>
const wasmPromise: Promise<Wasm> = ManifoldModule().then((wasm) => {
  wasm.setup()
  return wasm
})
const EPS = 1e-6

/** Build a sculpture from bounded SubQ geometry values only. No returned field is evaluated as code. */
export async function buildSculpt(
  design: Design,
  calibration?: { grid: PhotoLattice; frame: NonNullable<Model['planFrame']> },
): Promise<Model> {
  const sculpt = design.sculpt
  if (!sculpt) throw new Error('Sculpture design is missing its geometry recipe.')
  if (!Array.isArray(sculpt.forms) || sculpt.forms.length < 1 || sculpt.forms.length > 32)
    throw new Error('A sculpture needs 1–32 labeled geometry forms.')
  if (!Array.isArray(sculpt.palette) || sculpt.palette.length !== 4)
    throw new Error('A sculpture needs exactly four palette colors.')
  const palette = [...sculpt.palette] as string[]
  if (!/^#[\da-f]{6}$/i.test(design.color) || !/^#[\da-f]{6}$/i.test(design.accent))
    throw new Error('Sculpture colors must be six-digit hexadecimal values.')
  palette[0] = design.color
  palette[1] = design.accent
  if (palette.some((color) => !/^#[\da-f]{6}$/i.test(color)))
    throw new Error('Every sculpture palette color must be six-digit hexadecimal.')

  const size = Number.isFinite(design.size) ? Math.max(20, Math.min(180, design.size)) : 70
  const fineCurves = design.smoothCurves === true
  const forms = sculpt.forms.flatMap((form) => {
    validateForm(form)
    const copies: Array<{
      label: string
      color: number
      cut: boolean
      sourceForm: SculptForm
      mirror: boolean
    }> = [
      {
        label: form.label.trim(),
        color: form.color,
        cut: form.cut ?? false,
        sourceForm: form,
        mirror: false,
      },
    ]
    if (form.mirrorX)
      copies.push({
        label: `${form.label.trim()} (mirror)`,
        color: form.color,
        cut: form.cut ?? false,
        sourceForm: form,
        mirror: true,
      })
    return copies
  })

  const wasm = await wasmPromise
  const owned = new Set<Solid>()
  try {
    const entries = forms.map((entry) => {
      let solid: Solid
      try {
        solid =
          entry.sourceForm.shape === 'tube'
            ? makeTubeSolid(wasm, entry.sourceForm.path, owned, fineCurves)
            : toManifold(wasm, makeFormGeometry(entry.sourceForm, fineCurves))
      } catch (error) {
        throw new Error(`Form “${entry.label}” is not a closed solid. ${errorText(error)}`)
      }
      owned.add(solid)
      if (solid.isEmpty() || solid.volume() <= EPS)
        throw new Error(`Form “${entry.label}” has no positive printable volume.`)
      if (entry.mirror) {
        const reflected = solid.mirror([1, 0, 0])
        owned.add(reflected)
        solid = reflected
      }
      return { ...entry, solid }
    })

    const positives = entries.filter((entry) => !entry.cut)
    const cutters = entries.filter((entry) => entry.cut)
    if (!positives.length) throw new Error('A sculpture needs at least one positive form.')
    const below = makeBelowPlaneClip(
      wasm,
      entries.map((entry) => entry.solid),
      owned,
    )
    const warp = calibration && photoWarp(calibration.grid, calibration.frame)
    const clipped = entries.map((entry) => {
      const solid = entry.solid.subtract(below)
      owned.add(solid)
      if (solid.isEmpty() || solid.volume() <= EPS)
        throw new Error(`Form “${entry.label}” is entirely below the Z=0 build plane.`)
      if (warp) {
        const adjusted = solid.warp(warp)
        owned.add(adjusted)
        if (adjusted.isEmpty() || adjusted.volume() <= EPS) throw Error('The photo fit collapsed a form.')
        return { ...entry, solid: adjusted }
      }
      return { ...entry, solid }
    })
    const positiveSolids = clipped.filter((entry) => !entry.cut)
    const cutSolids = clipped.filter((entry) => entry.cut)
    const positiveUnion = union(
      wasm,
      positiveSolids.map((entry) => entry.solid),
      owned,
    )
    let cutUnion: Solid | undefined
    if (cutSolids.length) {
      for (const cutter of cutSolids) {
        const overlap = positiveUnion.intersect(cutter.solid)
        owned.add(overlap)
        if (overlap.volume() <= EPS)
          throw new Error(`Cut form “${cutter.label}” does not cross any positive form.`)
      }
      cutUnion = union(
        wasm,
        cutSolids.map((entry) => entry.solid),
        owned,
      )
    }
    let rawSolid = cutUnion ? positiveUnion.subtract(cutUnion) : positiveUnion
    owned.add(rawSolid)
    if (rawSolid.isEmpty() || rawSolid.volume() <= EPS)
      throw new Error('The sculpture cutters remove all positive geometry.')

    const rawGeometry = fromManifold(rawSolid, '#777777', 'sculpture bounds').geometry
    const box = geometryBounds(rawGeometry)
    const extent = box.getSize(new THREE.Vector3())
    const longest = Math.max(extent.x, extent.y, extent.z)
    if (!Number.isFinite(longest) || longest <= EPS) throw new Error('The sculpture has no usable size.')
    const scale = size / longest
    for (const entry of clipped) {
      const minFeature = minFeatureOf(entry.sourceForm) * scale
      if (minFeature < 1)
        throw new Error(
          `Form “${entry.label}” would have a feature under 1 mm after scaling. Increase the size or widen it.`,
        )
    }

    const dx = -(box.min.x + box.max.x) / 2
    const dy = -(box.min.y + box.max.y) / 2
    const dz = -box.min.z
    const transformed = clipped.map((entry) => {
      const resized = entry.solid.scale(scale)
      owned.add(resized)
      const scaled = resized.translate(dx * scale, dy * scale, dz * scale)
      owned.add(scaled)
      return { ...entry, solid: scaled }
    })
    const transformedPositive = transformed.filter((entry) => !entry.cut)
    const transformedCuts = transformed.filter((entry) => entry.cut)
    const printBody = union(
      wasm,
      transformedPositive.map((entry) => entry.solid),
      owned,
    )
    const allCuts = transformedCuts.length
      ? union(
          wasm,
          transformedCuts.map((entry) => entry.solid),
          owned,
        )
      : undefined
    let full = allCuts ? printBody.subtract(allCuts) : printBody
    owned.add(full)
    if (full.isEmpty() || full.volume() <= EPS)
      throw new Error('The sculpture has no positive volume after cuts.')

    const fullPart = fromManifold(full, '#777777', 'single fused sculpture')
    const shells = signedShellVolumes(fullPart.geometry)
    const positiveShells = shells.filter((volume) => volume > EPS)
    if (positiveShells.length !== 1) {
      const components = await disconnectedLabelGroups(wasm, transformedPositive, allCuts, owned)
      const details = components.map((labels, i) => `component ${i + 1} (${labels.join(', ')})`).join('; ')
      const cuttersText = transformedCuts.length
        ? ` Cut forms: ${transformedCuts.map((entry) => entry.label).join(', ')}.`
        : ''
      throw new Error(
        `Sculpture has ${positiveShells.length} detached positive solids. Check ${details || 'the positive form labels'}.${cuttersText}`,
      )
    }

    let higher: Solid | undefined
    const colored: Part[] = []
    for (let color = 3; color >= 0; color--) {
      const sources = transformedPositive.filter((entry) => entry.color === color)
      if (!sources.length) continue
      let visible = union(
        wasm,
        sources.map((entry) => entry.solid),
        owned,
      )
      if (allCuts) {
        visible = visible.subtract(allCuts)
        owned.add(visible)
      }
      if (higher) {
        visible = visible.subtract(higher)
        owned.add(visible)
      }
      if (visible.isEmpty() || visible.volume() <= EPS) continue
      colored.push(fromManifold(visible, palette[color], sources.map((entry) => entry.label).join(' + ')))
      higher = higher ? higher.add(visible) : visible
      owned.add(higher)
    }
    if (!colored.length) throw new Error('Sculpture color partitioning produced no printable geometry.')
    const dimensions: [number, number, number] = [extent.x * scale, extent.y * scale, extent.z * scale]
    const fine = [
      ...new Set(
        transformedPositive
          .filter((entry) => minFeatureOf(entry.sourceForm) * scale < 2.4)
          .map((entry) => entry.sourceForm.label.replace(/_/g, ' ')),
      ),
    ]
    const model: Model = {
      name: design.name || 'Photo Sculpture',
      parts: colored,
      dimensions,
      warnings: fine.length
        ? [
            'Small detail check — ' +
              fine.slice(0, 3).join(', ') +
              '. These shapes narrow below 2.4 mm. Zoom in and try making the tips thicker.',
          ]
        : [],
      design: { ...design, size },
      planFrame: { cx: -dx, cy: -dy, floor: -dz, scale },
      stlSolid: fullPart.geometry,
    }
    return model
  } finally {
    for (const solid of owned) {
      try {
        solid.delete()
      } catch {
        /* Release every tracked WASM object. */
      }
    }
  }
}

export function validateForm(form: SculptForm): void {
  if (!form || typeof form !== 'object') throw new Error('Sculpture form is missing.')
  if (typeof form.label !== 'string' || form.label.trim().length < 1 || form.label.length > 60)
    throw new Error('Every sculpture form needs a short label (1–60 characters).')
  if (!Number.isInteger(form.color) || form.color < 0 || form.color > 3)
    throw new Error(`Form “${form.label}” needs a palette index from 0 to 3.`)
  if (form.mirrorX !== undefined && typeof form.mirrorX !== 'boolean')
    throw new Error(`Form “${form.label}” mirrorX must be true or false.`)
  if (form.cut !== undefined && typeof form.cut !== 'boolean')
    throw new Error(`Form “${form.label}” cut must be true or false.`)
  const finiteRange = (values: number[], lo: number, hi: number) =>
    values.length > 0 && values.every((value) => Number.isFinite(value) && value >= lo && value <= hi)
  if (form.shape === 'ball' || form.shape === 'box' || form.shape === 'cylinder') {
    if (
      !Array.isArray(form.center) ||
      form.center.length !== 3 ||
      !Array.isArray(form.size) ||
      form.size.length !== 3 ||
      !finiteRange(form.center, -200, 200) ||
      !finiteRange(form.size, 1, 200)
    )
      throw new Error(`Form “${form.label}” has invalid center or dimensions.`)
    if (
      form.rotation !== undefined &&
      (!Array.isArray(form.rotation) || form.rotation.length !== 3 || !finiteRange(form.rotation, -360, 360))
    )
      throw new Error(`Form “${form.label}” rotation must be between -360 and 360 degrees.`)
    if (
      form.round !== undefined &&
      (!Number.isFinite(form.round) || form.round < 0 || form.round > Math.min(...form.size) / 2)
    )
      throw new Error(`Form “${form.label}” has an invalid corner radius.`)
  } else if (form.shape === 'tube') {
    if (!Array.isArray(form.path) || form.path.length < 2 || form.path.length > 8)
      throw new Error(`Tube “${form.label}” needs 2–8 points.`)
    for (const point of form.path) {
      if (
        !Array.isArray(point) ||
        point.length !== 4 ||
        !finiteRange(point.slice(0, 3), -200, 200) ||
        !Number.isFinite(point[3]) ||
        point[3] < 0.5 ||
        point[3] > 100
      )
        throw new Error(`Tube “${form.label}” has an invalid point or radius.`)
    }
    for (let i = 1; i < form.path.length; i++) {
      if (
        Math.hypot(
          form.path[i][0] - form.path[i - 1][0],
          form.path[i][1] - form.path[i - 1][1],
          form.path[i][2] - form.path[i - 1][2],
        ) < 0.01
      )
        throw new Error(`Tube “${form.label}” has two consecutive points in the same place.`)
    }
  } else if (form.shape === 'loft') {
    if (!Array.isArray(form.sections) || form.sections.length < 2 || form.sections.length > 12)
      throw new Error(`Loft “${form.label}” needs 2–12 cross-sections.`)
    for (let i = 0; i < form.sections.length; i++) {
      const [z, cx, cy, rx, ry] = form.sections[i]
      if (
        ![z, cx, cy, rx, ry].every(Number.isFinite) ||
        Math.abs(z) > 200 ||
        Math.abs(cx) > 200 ||
        Math.abs(cy) > 200 ||
        rx < 0.5 ||
        ry < 0.5 ||
        rx > 100 ||
        ry > 100
      )
        throw new Error(`Loft “${form.label}” has an invalid cross-section.`)
      if (i > 0 && z <= form.sections[i - 1][0])
        throw new Error(`Loft “${form.label}” cross-sections must rise in strictly increasing Z.`)
    }
  } else {
    throw new Error(`Form “${form.label}” uses an unsupported shape.`)
  }
}

// Keep the original tessellation for saved work until the maker opts in.
// The finer mesh uses more segments on broad curves, bounded for laptop CPUs.
function curveSides(span: number, minimum = 32, maximum = 80) {
  return Math.max(
    minimum,
    Math.min(maximum, 4 * Math.ceil(Math.PI / Math.acos(1 - 0.08 / Math.max(1, span)) / 4)),
  )
}
function makeFormGeometry(form: SculptForm, fine: boolean): THREE.BufferGeometry {
  if (form.shape === 'tube') throw new Error('Tube forms require their variable-radius curve builder.')
  if (form.shape === 'loft') return loftGeometry(form.sections, fine)
  const [x, y, z] = form.size
  const sides = fine ? curveSides(Math.max(x, y, form.shape === 'ball' ? z : 0), 40) : 32
  let geometry: THREE.BufferGeometry
  if (form.shape === 'ball')
    geometry = new THREE.SphereGeometry(1, sides, fine ? Math.max(28, sides / 2) : 24).scale(
      x / 2,
      y / 2,
      z / 2,
    )
  else if (form.shape === 'box') {
    geometry =
      form.round && form.round > 0
        ? new RoundedBoxGeometry(x, y, z, fine ? 8 : 5, form.round)
        : new THREE.BoxGeometry(x, y, z)
  } else {
    geometry = new THREE.CylinderGeometry(1, 1, z, sides)
    geometry.scale(x / 2, 1, y / 2)
    geometry.rotateX(Math.PI / 2)
  }
  if (form.rotation) {
    geometry.rotateX(THREE.MathUtils.degToRad(form.rotation[0]))
    geometry.rotateY(THREE.MathUtils.degToRad(form.rotation[1]))
    geometry.rotateZ(THREE.MathUtils.degToRad(form.rotation[2]))
  }
  geometry.translate(...form.center)
  return geometry
}

function makeTubeSolid(
  wasm: Wasm,
  path: Array<[number, number, number, number]>,
  owned: Set<Solid>,
  fine: boolean,
): Solid {
  const joints = path.map(([x, y, z, radius]) => {
    const raw = wasm.Manifold.sphere(radius, fine ? curveSides(radius * 2, 32, 48) : 24)
    owned.add(raw)
    const sphere = raw.translate(x, y, z)
    owned.add(sphere)
    return sphere
  })
  const segments: Solid[] = []
  for (let i = 0; i < joints.length - 1; i++) {
    const hull = wasm.Manifold.hull([joints[i], joints[i + 1]])
    owned.add(hull)
    segments.push(hull)
  }
  return union(wasm, segments, owned)
}

function loftGeometry(
  sections: Array<[number, number, number, number, number]>,
  fine: boolean,
): THREE.BufferGeometry {
  const samples = 24
  const rows: Array<[number, number, number, number, number]> = []
  for (let i = 0; i < sections.length - 1; i++) {
    for (let step = 0; step < samples; step++) {
      const t = step / samples
      rows.push(
        [0, 1, 2, 3, 4].map((field) => interpolatePchip(sections, field, i, t)) as [
          number,
          number,
          number,
          number,
          number,
        ],
      )
    }
  }
  rows.push(sections[sections.length - 1])
  const radial = fine ? curveSides(2 * Math.max(...sections.flatMap((r) => r.slice(3))), 40, 64) : 32
  const vertices: number[] = []
  const indices: number[] = []
  for (const [z, cx, cy, rx, ry] of rows) {
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2
      vertices.push(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry, z)
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j
      const b = i * radial + ((j + 1) % radial)
      const c = (i + 1) * radial + ((j + 1) % radial)
      const d = (i + 1) * radial + j
      indices.push(a, b, c, a, c, d)
    }
  }
  const bottom = vertices.length / 3
  vertices.push(rows[0][1], rows[0][2], rows[0][0])
  const top = vertices.length / 3
  vertices.push(rows.at(-1)![1], rows.at(-1)![2], rows.at(-1)![0])
  for (let j = 0; j < radial; j++) {
    const next = (j + 1) % radial
    indices.push(bottom, next, j)
    const topBase = (rows.length - 1) * radial
    indices.push(top, topBase + j, topBase + next)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  return geometry
}

function interpolatePchip(
  rows: Array<[number, number, number, number, number]>,
  field: number,
  segment: number,
  t: number,
): number {
  const x0 = rows[segment][0],
    x1 = rows[segment + 1][0],
    h = x1 - x0
  const y0 = rows[segment][field],
    y1 = rows[segment + 1][field]
  const delta = (y1 - y0) / h
  const slopeAt = (i: number): number => {
    if (i === 0) return secantEndpoint(rows, field, 0)
    if (i === rows.length - 1) return secantEndpoint(rows, field, rows.length - 2)
    const h0 = rows[i][0] - rows[i - 1][0],
      h1 = rows[i + 1][0] - rows[i][0]
    const d0 = (rows[i][field] - rows[i - 1][field]) / h0
    const d1 = (rows[i + 1][field] - rows[i][field]) / h1
    if (d0 === 0 || d1 === 0 || Math.sign(d0) !== Math.sign(d1)) return 0
    const w0 = 2 * h1 + h0,
      w1 = h1 + 2 * h0
    return (w0 + w1) / (w0 / d0 + w1 / d1)
  }
  const m0 = slopeAt(segment),
    m1 = slopeAt(segment + 1)
  const t2 = t * t,
    t3 = t2 * t
  return (
    (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1
  )
}

function secantEndpoint(
  rows: Array<[number, number, number, number, number]>,
  field: number,
  segment: number,
): number {
  return (rows[segment + 1][field] - rows[segment][field]) / (rows[segment + 1][0] - rows[segment][0])
}

function toManifold(wasm: Wasm, geometry: THREE.BufferGeometry): Solid {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const count = index?.count ?? position.count
  const vertices: number[] = [],
    remap: number[] = [],
    keyToIndex = new Map<string, number>()
  for (let i = 0; i < position.count; i++) {
    const xyz = [position.getX(i), position.getY(i), position.getZ(i)]
    const key = xyz.map((value) => Math.round(value * 100_000)).join(':')
    let vertex = keyToIndex.get(key)
    if (vertex === undefined) {
      vertex = keyToIndex.size
      keyToIndex.set(key, vertex)
      vertices.push(...xyz)
    }
    remap.push(vertex)
  }
  const triangles: number[] = []
  for (let i = 0; i + 2 < count; i += 3) {
    const triangle = [0, 1, 2].map((corner) => remap[index ? index.getX(i + corner) : i + corner])
    if (new Set(triangle).size === 3) triangles.push(...triangle)
  }
  if (triangles.length < 12) throw new Error('Shape has too few nondegenerate triangles.')
  return new wasm.Manifold(
    new wasm.Mesh({
      numProp: 3,
      vertProperties: Float32Array.from(vertices),
      triVerts: Uint32Array.from(triangles),
    }),
  )
}

function union(wasm: Wasm, solids: Solid[], owned: Set<Solid>): Solid {
  if (!solids.length) throw new Error('Cannot union an empty set of forms.')
  if (solids.length === 1) return solids[0]
  const result = wasm.Manifold.union(solids)
  owned.add(result)
  return result
}

function makeBelowPlaneClip(wasm: Wasm, solids: Solid[], owned: Set<Solid>): Solid {
  const boxes = solids.map((solid) => {
    const geometry = fromManifold(solid, '#777777', 'bounds').geometry
    return geometryBounds(geometry)
  })
  const bounds = boxes.reduce((acc, box) => acc.union(box), new THREE.Box3())
  const span = bounds.getSize(new THREE.Vector3())
  const depth = Math.max(span.z + 2, 2)
  const slab = wasm.Manifold.cube([span.x + 2, span.y + 2, depth], true)
  owned.add(slab)
  const clip = slab.translate(
    (bounds.min.x + bounds.max.x) / 2,
    (bounds.min.y + bounds.max.y) / 2,
    -depth / 2,
  )
  owned.add(clip)
  return clip
}

function fromManifold(solid: Solid, color: string, name: string): Part {
  const mesh = solid.getMesh(),
    position = new Float32Array((mesh.vertProperties.length / mesh.numProp) * 3)
  for (let i = 0; i < position.length / 3; i++) {
    position[i * 3] = mesh.vertProperties[i * mesh.numProp]
    position[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1]
    position[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2]
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(mesh.triVerts), 1))
  geometry.computeVertexNormals()
  return { name, color: color as `#${string}`, geometry }
}

function geometryBounds(geometry: THREE.BufferGeometry): THREE.Box3 {
  const position = geometry.getAttribute('position'),
    bounds = new THREE.Box3()
  for (let i = 0; i < position.count; i++)
    bounds.expandByPoint(new THREE.Vector3(position.getX(i), position.getY(i), position.getZ(i)))
  return bounds
}

function signedShellVolumes(geometry: THREE.BufferGeometry): number[] {
  const position = geometry.getAttribute('position'),
    index = geometry.index
  if (!index) return []
  const count = index.count / 3,
    parent = Array.from({ length: count }, (_, i) => i)
  const root = (n: number): number => (parent[n] === n ? n : (parent[n] = root(parent[n])))
  const firstTriangle = new Map<string, number>()
  for (let t = 0; t < count; t++)
    for (let corner = 0; corner < 3; corner++) {
      const vertex = index.getX(t * 3 + corner)
      const key = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
        .map((n) => Math.round(n * 100_000))
        .join(':')
      const prior = firstTriangle.get(key)
      if (prior === undefined) firstTriangle.set(key, t)
      else parent[root(t)] = root(prior)
    }
  const volumes = new Map<number, number>()
  for (let t = 0; t < count; t++) {
    const ids = [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]
    const a = new THREE.Vector3(position.getX(ids[0]), position.getY(ids[0]), position.getZ(ids[0]))
    const b = new THREE.Vector3(position.getX(ids[1]), position.getY(ids[1]), position.getZ(ids[1]))
    const c = new THREE.Vector3(position.getX(ids[2]), position.getY(ids[2]), position.getZ(ids[2]))
    const volume = a.dot(new THREE.Vector3().crossVectors(b, c)) / 6
    const component = root(t)
    volumes.set(component, (volumes.get(component) ?? 0) + volume)
  }
  return [...volumes.values()]
}

async function disconnectedLabelGroups(
  wasm: Wasm,
  positives: Array<{ label: string; solid: Solid }>,
  cutters: Solid | undefined,
  owned: Set<Solid>,
): Promise<string[][]> {
  const visible = positives
    .map((entry) => {
      const solid = cutters ? entry.solid.subtract(cutters) : entry.solid
      owned.add(solid)
      return { label: entry.label, solid }
    })
    .filter((entry) => !entry.solid.isEmpty() && entry.solid.volume() > EPS)
  const parent = Array.from({ length: visible.length }, (_, i) => i)
  const root = (n: number): number => (parent[n] === n ? n : (parent[n] = root(parent[n])))
  const bounds = visible.map((entry) =>
    geometryBounds(fromManifold(entry.solid, '#777777', entry.label).geometry),
  )
  for (let i = 0; i < visible.length; i++)
    for (let j = i + 1; j < visible.length; j++) {
      if (!bounds[i].intersectsBox(bounds[j])) continue
      const overlap = visible[i].solid.intersect(visible[j].solid)
      owned.add(overlap)
      if (overlap.volume() > EPS) parent[root(i)] = root(j)
    }
  const groups = new Map<number, string[]>()
  for (let i = 0; i < visible.length; i++) {
    const group = root(i)
    const labels = groups.get(group) ?? []
    if (!labels.includes(visible[i].label)) labels.push(visible[i].label)
    groups.set(group, labels)
  }
  return [...groups.values()]
}

function minFeatureOf(form: SculptForm): number {
  if (form.shape === 'tube') return Math.min(...form.path.map((point) => point[3] * 2))
  if (form.shape === 'loft')
    return Math.min(...form.sections.flatMap((section) => [section[3] * 2, section[4] * 2]))
  return Math.min(...form.size)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

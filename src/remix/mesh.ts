import { faceAxes } from './placement'
import { checkStamp, stampSolid } from '../geometry/stamp'
import { changedFit, tunePart } from '../samples/library'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import ManifoldModule from 'manifold-3d'
import { validateModel, type Color, type Model, type Part } from '../geometry'
import { letterSolid } from '../geometry/lettering'
import type { Design } from '../contracts'
import type { ImportedObject, ImportedPart, MeshEdit, PrecisionFeature } from './types'

type Wasm = Awaited<ReturnType<typeof ManifoldModule>>
type Solid = InstanceType<Wasm['Manifold']>
let wasmPromise: Promise<Wasm> | undefined

function manifold(): Promise<Wasm> {
  wasmPromise ||= ManifoldModule().then((wasm) => {
    wasm.setup()
    return wasm
  })
  return wasmPromise
}

const finite = (n: number) => Number.isFinite(n)
const EPS = 1e-6

function boundsOfObject(object: ImportedObject): THREE.Box3 {
  if (!object || !Array.isArray(object.parts) || !object.parts.length)
    throw new Error('The uploaded model has no editable mesh parts.')
  const bounds = new THREE.Box3()
  for (const part of object.parts) {
    validateSourcePart(part)
    const pos = part.positions
    for (let i = 0; i < pos.length; i += 3)
      bounds.expandByPoint(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]))
  }
  if (bounds.isEmpty()) throw new Error('The uploaded model has no finite mesh bounds.')
  const size = bounds.getSize(new THREE.Vector3())
  if (size.toArray().some((v) => !finite(v) || v <= EPS))
    throw new Error('The uploaded model is flat or has a collapsed dimension.')
  return bounds
}

/** Returns the unedited XYZ extent of all uploaded mesh parts, in their imported millimetres. */
export function originalSize(object: ImportedObject): [number, number, number] {
  const size = boundsOfObject(object).getSize(new THREE.Vector3())
  return [size.x, size.y, size.z]
}

function validateSourcePart(part: ImportedPart) {
  if (!part || typeof part.name !== 'string' || !(part.positions instanceof Float32Array))
    throw new Error('An uploaded model part has invalid position data.')
  if (!(part.indices instanceof Uint32Array) || part.positions.length < 9 || part.positions.length % 3)
    throw new Error(`${part.name || 'A model part'} has incomplete triangle data.`)
  if (!part.indices.length || part.indices.length % 3)
    throw new Error(`${part.name || 'A model part'} has no complete triangles.`)
  for (const value of part.positions)
    if (!finite(value)) throw new Error(`${part.name} contains a non-finite vertex.`)
  const vertexCount = part.positions.length / 3
  for (const index of part.indices)
    if (index >= vertexCount) throw new Error(`${part.name} contains an out-of-range triangle index.`)
}

function checkEdit(object: ImportedObject, edit: MeshEdit) {
  if (!edit || typeof edit.name !== 'string' || !edit.name.trim())
    throw new Error('Give the edited model a name.')
  if (edit.name.trim().length > 100) throw new Error('Model names can be up to 100 characters.')
  if (!finite(edit.size) || edit.size < 1 || edit.size > 210)
    throw new Error('Model size must be from 1 to 210 mm.')
  if (
    !Array.isArray(edit.stretch) ||
    edit.stretch.length !== 3 ||
    edit.stretch.some((x) => !finite(x) || x < 0.1 || x > 10)
  )
    throw new Error('Stretch values must each be from 0.1× to 10×.')
  if (
    !Array.isArray(edit.turns) ||
    edit.turns.length !== 3 ||
    edit.turns.some((x) => !Number.isInteger(x) || Math.abs(x) > 3)
  )
    throw new Error('Each turn must be a whole number of quarter-turns from −3 to 3.')
  if (typeof edit.mirror !== 'boolean') throw new Error('Mirror setting is invalid.')
  if (!Array.isArray(edit.colors) || edit.colors.length !== object.parts.length)
    throw new Error('Choose one color for each imported mesh part.')
  const normalizedColors = edit.colors.map((value, index) => normalizeColor(value, object.parts[index].name))
  if (new Set(normalizedColors).size > 4) throw new Error('Use no more than four different colors.')
  if (!finite(edit.bottomCut) || edit.bottomCut < 0 || edit.bottomCut > 209)
    throw new Error('Bottom cut must be from 0 to 209 mm.')
  if (!finite(edit.base) || edit.base < 0 || edit.base > 30)
    throw new Error('Display base thickness must be from 0 to 30 mm.')
  if (edit.hole) {
    const { diameter, x, y } = edit.hole
    if (![diameter, x, y].every(finite) || diameter < 0.1 || diameter > 210)
      throw new Error('Through-hole diameter must be from 0.1 to 210 mm, with a finite position.')
    if (Math.abs(x) > 105 || Math.abs(y) > 105)
      throw new Error('Through-hole center must stay within 105 mm of the centered model.')
  }
  if (edit.features !== undefined) {
    if (!Array.isArray(edit.features) || edit.features.length > 32)
      throw new Error('Use up to 32 saved precision features.')
    const palette = new Set(normalizedColors)
    const ids = new Set<string>()
    for (const [i, f] of edit.features.entries()) {
      if (
        !f ||
        typeof f.id !== 'string' ||
        !f.id ||
        f.id.length > 80 ||
        typeof f.name !== 'string' ||
        f.name.length > 48
      )
        throw new Error(`Feature ${i + 1} has an invalid name or ID.`)
      if (ids.has(f.id)) throw Error('Two features have the same ID. Duplicate one of them again.')
      ids.add(f.id)
      if (f.operation === 'add' && f.color !== undefined) {
        palette.add(normalizeColor(f.color, f.name))
        if (palette.size > 4)
          throw Error('That detail would need a fifth color. Choose one already on your model.')
      }
      if (
        !['add', 'cut'].includes(f.operation) ||
        !['cylinder', 'rounded-box', 'lettering', 'stamp'].includes(f.shape)
      )
        throw new Error(`Feature ${i + 1} has an unsupported operation or shape.`)
      if (
        ![f.x, f.y, f.z, f.width, f.depth, f.height, f.radius].every(finite) ||
        Math.abs(f.x) > 210 ||
        Math.abs(f.y) > 210 ||
        f.z < -210 ||
        f.z > 210 ||
        f.width < 0.2 ||
        f.width > 210 ||
        f.depth < 0.2 ||
        f.depth > 210 ||
        f.height < 0.2 ||
        f.height > 210 ||
        f.radius < 0 ||
        f.radius > Math.min(f.width, f.depth) / 2 ||
        (f.angle !== undefined && (!finite(f.angle) || f.angle < -360 || f.angle > 360))
      )
        throw new Error(`Feature ${i + 1} dimensions must be finite and fit within the 210 mm workspace.`)
      if (f.normal !== undefined) faceAxes(f.normal)
      if (f.shape === 'stamp') checkStamp(f.mask)
      if (
        f.shape === 'lettering' &&
        (typeof f.text !== 'string' ||
          f.text.length > 18 ||
          !/^(?=.*\S)[A-Za-z0-9 .+!?-]{1,18}$/.test(f.text))
      )
        throw new Error(
          `Feature ${i + 1} lettering must be 1–18 allowed characters and include a letter or number.`,
        )
      if (
        !Number.isInteger(f.target) ||
        f.target < 0 ||
        f.target >= object.parts.length + (edit.base > 0 ? 1 : 0)
      )
        throw new Error(`Feature ${i + 1} points to a missing mesh part.`)
      if (f.operation === 'add' && f.z < -EPS)
        throw new Error(`${f.name} would start below the build plate. Raise its bottom Z to 0 mm or higher.`)
    }
  }
  return normalizedColors
}

function normalizeColor(color: string, partName: string): Color {
  if (typeof color !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color))
    throw new Error(`${partName} has an invalid color. Choose a standard hex color.`)
  const value = color.toLowerCase()
  return (
    value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value
  ) as Color
}

function turnPoint(point: THREE.Vector3, turns: MeshEdit['turns']) {
  const out = point.clone()
  for (let i = 0; i < ((turns[0] % 4) + 4) % 4; i++) [out.y, out.z] = [-out.z, out.y]
  for (let i = 0; i < ((turns[1] % 4) + 4) % 4; i++) [out.x, out.z] = [out.z, -out.x]
  for (let i = 0; i < ((turns[2] % 4) + 4) % 4; i++) [out.x, out.y] = [-out.y, out.x]
  return out
}

function transformedParts(object: ImportedObject, edit: MeshEdit, colors: Color[]): Part[] {
  const rotatedBounds = new THREE.Box3()
  for (const part of object.parts) {
    for (let i = 0; i < part.positions.length; i += 3) {
      const v = turnPoint(
        new THREE.Vector3(part.positions[i], part.positions[i + 1], part.positions[i + 2]),
        edit.turns,
      )
      if (edit.mirror) v.x = -v.x
      rotatedBounds.expandByPoint(v)
    }
  }
  const rotatedSize = rotatedBounds.getSize(new THREE.Vector3())
  const longest = Math.max(rotatedSize.x, rotatedSize.y, rotatedSize.z)
  if (!finite(longest) || longest <= EPS) throw new Error('These turns collapse the imported model bounds.')
  const scale = edit.size / (edit.tune ? Math.max(...originalSize(object)) : longest)
  const stretch = new THREE.Vector3(...edit.stretch)
  const center = rotatedBounds.getCenter(new THREE.Vector3())
  const transformed: Part[] = []
  let transformedBounds = new THREE.Box3()

  const adjusted = edit.tune ? tunePart(object, edit.tune) : object
  adjusted.parts.forEach((source, partIndex) => {
    const position = new Float32Array(source.positions.length)
    for (let i = 0; i < source.positions.length; i += 3) {
      const v = turnPoint(
        new THREE.Vector3(source.positions[i], source.positions[i + 1], source.positions[i + 2]),
        edit.turns,
      )
      if (edit.mirror) v.x = -v.x
      v.sub(center).multiplyScalar(scale).multiply(stretch)
      position[i] = v.x
      position[i + 1] = v.y
      position[i + 2] = v.z
      transformedBounds.expandByPoint(v)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
    const indices = source.indices.slice()
    if (edit.mirror)
      for (let i = 0; i < indices.length; i += 3)
        [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.computeVertexNormals()
    transformed.push({ name: source.name, geometry, color: colors[partIndex] })
  })

  const floor = transformedBounds.min.z
  for (const part of transformed) part.geometry.translate(0, 0, -floor)
  transformedBounds.translate(new THREE.Vector3(0, 0, -floor))
  const height = transformedBounds.max.z
  if (edit.bottomCut >= height - 0.1)
    throw new Error('That bottom cut would remove the whole model or leave a paper-thin shape.')
  return transformed
}

function geometryBounds(geometry: THREE.BufferGeometry): THREE.Box3 {
  geometry.computeBoundingBox()
  if (!geometry.boundingBox || geometry.boundingBox.isEmpty())
    throw new Error('A mesh part has no usable bounds.')
  return geometry.boundingBox.clone()
}

function toManifold(wasm: Wasm, geometry: THREE.BufferGeometry, name: string): Solid {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  if (!position || (index?.count ?? position.count) < 12)
    throw new Error(`${name} does not have enough triangles for a safe solid edit.`)
  let vertices: Float32Array
  let triangles: Uint32Array
  if (index) {
    // Importers provide welded, indexed source meshes. Keep this path linear and compact for large STLs.
    vertices = Float32Array.from(position.array as ArrayLike<number>)
    triangles = Uint32Array.from(index.array as ArrayLike<number>)
  } else {
    // Built-in primitives such as RoundedBoxGeometry are non-indexed and need exact welding for Manifold.
    const table = new Map<string, number>()
    const welded: number[] = []
    const remap = new Uint32Array(position.count)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      const key = `${x.toPrecision(9)}:${y.toPrecision(9)}:${z.toPrecision(9)}`
      let vertex = table.get(key)
      if (vertex === undefined) {
        vertex = table.size
        table.set(key, vertex)
        welded.push(x, y, z)
      }
      remap[i] = vertex
    }
    const raw = position.count
    const ids: number[] = []
    for (let i = 0; i + 2 < raw; i += 3) ids.push(remap[i], remap[i + 1], remap[i + 2])
    vertices = Float32Array.from(welded)
    triangles = Uint32Array.from(ids)
  }
  const solid = new wasm.Manifold(
    new wasm.Mesh({
      numProp: 3,
      vertProperties: vertices,
      triVerts: triangles,
    }),
  )
  const status = solid.status()
  if (status !== 'NoError' || solid.isEmpty() || !finite(solid.volume()) || solid.volume() <= EPS) {
    solid.delete()
    throw new Error(
      `${name} is open, non-manifold, or has no positive volume (${status}). Boolean edits need a closed, welded solid.`,
    )
  }
  return solid
}

function fromManifold(solid: Solid, color: Color, name: string): Part {
  const mesh = solid.getMesh()
  const positions = new Float32Array((mesh.vertProperties.length / mesh.numProp) * 3)
  for (let i = 0; i < positions.length / 3; i++) {
    positions[i * 3] = mesh.vertProperties[i * mesh.numProp]
    positions[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1]
    positions[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2]
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(mesh.triVerts), 1))
  geometry.computeVertexNormals()
  return { name, geometry, color }
}

// The translucent placement tool and the final boolean use the same geometry.
function detailSolid(wasm: Wasm, input: PrecisionFeature): Solid {
  const { normal, x, y, z } = input
  const tilted = normal && (normal[0] !== 0 || normal[1] !== 0 || normal[2] !== 1)
  const feature = tilted ? { ...input, x: 0, y: 0, z: 0 } : input
  let tool: Solid
  const angle = feature.angle ?? 0
  if (feature.shape === 'stamp') {
    tool = stampSolid(wasm, feature)
  } else if (feature.shape === 'lettering') {
    tool = letterSolid(wasm, { ...feature, angle })
  } else if (feature.shape === 'cylinder') {
    const cylinder = wasm.Manifold.cylinder(feature.height, feature.width / 2, feature.width / 2, 64, true)
    try {
      tool = cylinder.translate(feature.x, feature.y, feature.z + feature.height / 2)
    } finally {
      cylinder.delete()
    }
  } else {
    const geom = new RoundedBoxGeometry(
      feature.width,
      feature.depth,
      feature.height,
      4,
      Math.max(0.001, Math.min(feature.radius, feature.width / 2 - 0.001, feature.depth / 2 - 0.001)),
    )
    geom.rotateZ((angle * Math.PI) / 180)
    geom.translate(feature.x, feature.y, feature.z + feature.height / 2)
    try {
      tool = toManifold(wasm, geom, feature.name || 'Feature')
    } finally {
      geom.dispose()
    }
  }

  if (!tilted) return tool
  try {
    const frame = faceAxes(normal).setPosition(x, y, z)
    return tool.transform(frame.elements)
  } finally {
    tool.delete()
  }
}

export async function previewDetail(feature: PrecisionFeature) {
  if (
    ![feature.width, feature.depth, feature.height].every(
      (v) => Number.isFinite(v) && v >= 0.2 && v <= 210,
    ) ||
    ![feature.x, feature.y, feature.z, feature.angle ?? 0, feature.radius].every(
      (v) => Number.isFinite(v) && Math.abs(v) <= 360,
    )
  )
    throw Error('Check the size and position.')
  const tool = detailSolid(await manifold(), feature)
  try {
    return fromManifold(tool, '#777777', feature.name).geometry
  } finally {
    tool.delete()
  }
}

async function applyBooleanEdits(
  parts: Part[],
  edit: MeshEdit,
  colors: Color[],
): Promise<{ parts: Part[]; stlSolid?: THREE.BufferGeometry }> {
  const wasm = await manifold()
  const owned = new Set<Solid>()
  let basePart: Part | undefined
  try {
    const solids: Solid[] = parts.map((part) => {
      const solid = toManifold(wasm, part.geometry, part.name)
      owned.add(solid)
      return solid
    })

    if (edit.bottomCut > 0) {
      for (let i = 0; i < solids.length; i++) {
        const bounds = geometryBounds(parts[i].geometry)
        const top = bounds.max.z
        const cut = edit.bottomCut
        if (cut >= top - 0.1)
          throw new Error(`${parts[i].name} would be completely removed by this bottom cut.`)
        const clip = wasm.Manifold.cube(
          [bounds.max.x - bounds.min.x + 2, bounds.max.y - bounds.min.y + 2, top - cut + 2],
          true,
        ).translate((bounds.min.x + bounds.max.x) / 2, (bounds.min.y + bounds.max.y) / 2, (top + cut) / 2 + 1)
        owned.add(clip)
        const clipped = solids[i].intersect(clip)
        owned.add(clipped)
        if (clipped.isEmpty() || clipped.volume() <= EPS)
          throw new Error(`${parts[i].name} would be lost by this bottom cut.`)
        const grounded = clipped.translate(0, 0, -cut)
        owned.add(grounded)
        solids[i] = grounded
      }
    }

    if (edit.base > 0) {
      const allBounds = parts.reduce(
        (bounds, part) => bounds.union(geometryBounds(part.geometry)),
        new THREE.Box3(),
      )
      allBounds.min.z -= edit.bottomCut
      allBounds.max.z -= edit.bottomCut
      const overlap = Math.min(0.4, edit.base * 0.45)
      for (let i = 0; i < solids.length; i++) {
        const raised = solids[i].translate(0, 0, edit.base - overlap)
        owned.add(raised)
        solids[i] = raised
      }
      const width = allBounds.max.x - allBounds.min.x
      const depth = allBounds.max.y - allBounds.min.y
      const radius = Math.min(2, edit.base * 0.25, width * 0.12, depth * 0.12)
      const baseGeometry = new RoundedBoxGeometry(
        width + 1.4,
        depth + 1.4,
        edit.base,
        4,
        Math.max(0.15, radius),
      )
      baseGeometry.translate(
        (allBounds.min.x + allBounds.max.x) / 2,
        (allBounds.min.y + allBounds.max.y) / 2,
        edit.base / 2,
      )
      basePart = { name: `${edit.name} display base`, geometry: baseGeometry, color: colors[0] }
      const baseSolid = toManifold(wasm, baseGeometry, basePart.name)
      baseGeometry.dispose()
      owned.add(baseSolid)
      const bodyUnion = wasm.Manifold.union(solids)
      owned.add(bodyUnion)
      const trimmedBase = baseSolid.subtract(bodyUnion)
      owned.add(trimmedBase)
      if (trimmedBase.isEmpty() || trimmedBase.volume() <= EPS)
        throw new Error(
          'The model fills the whole display base. Increase the base footprint or remove the base.',
        )
      solids.push(trimmedBase)
    }

    if (edit.hole) {
      const allBounds = parts.reduce(
        (bounds, part) => bounds.union(geometryBounds(part.geometry)),
        new THREE.Box3(),
      )
      const radius = edit.hole.diameter / 2
      if (
        edit.hole.x + radius <= allBounds.min.x ||
        edit.hole.x - radius >= allBounds.max.x ||
        edit.hole.y + radius <= allBounds.min.y ||
        edit.hole.y - radius >= allBounds.max.y
      )
        throw new Error('The through-hole does not cross the model footprint. Move it over the model.')
      const lowZ = edit.base > 0 ? -1 : 0
      const overlap = Math.min(0.4, edit.base * 0.45)
      const highZ =
        Math.max(allBounds.max.z - edit.bottomCut + (edit.base > 0 ? edit.base - overlap : 0), edit.base) + 1
      const cutter = wasm.Manifold.cylinder(highZ - lowZ, radius, radius, 48, true).translate(
        edit.hole.x,
        edit.hole.y,
        (lowZ + highZ) / 2,
      )
      owned.add(cutter)
      let before = 0
      let after = 0
      for (let i = 0; i < solids.length; i++) {
        before += solids[i].volume()
        const cut = solids[i].subtract(cutter)
        owned.add(cut)
        if (cut.isEmpty() || cut.volume() <= EPS)
          throw new Error(
            'The hole would remove an entire mesh part. Choose a smaller hole or a different position.',
          )
        after += cut.volume()
        solids[i] = cut
      }
      if (before - after <= Math.max(EPS, before * 1e-8))
        throw new Error('The through-hole does not intersect any solid at that position.')
    }

    // Keep color regions separately from the working union. Cuts operate on
    // the whole target. Only the exposed addition receives a new filament.
    const paint: { target: number; solid: Solid; color: Color; name: string }[] = []
    for (const feature of edit.features || []) {
      const tool = detailSolid(wasm, feature)
      owned.add(tool)
      if (feature.operation === 'add' && tool.boundingBox().min[2] < -EPS)
        throw Error(feature.name + ' would stick out below the build plate. Move it up or make it smaller.')
      if (feature.operation === 'cut') {
        let removed = 0
        for (let i = 0; i < solids.length; i++) {
          const before = solids[i].volume()
          const cut = solids[i].subtract(tool)
          owned.add(cut)
          if (cut.isEmpty() || cut.volume() <= EPS)
            throw new Error(`${feature.name} would remove an entire mesh part. Reduce its size or move it.`)
          removed += before - cut.volume()
          solids[i] = cut
        }
        if (removed <= Math.max(EPS, solids.reduce((n, solid) => n + solid.volume(), 0) * 1e-8))
          throw new Error(`${feature.name} misses the model. Move it over the part you want to cut.`)
      } else {
        const target = feature.target
        const before = solids[target].volume()
        const countShells = (solid: Solid) => {
          const components = solid.decompose()
          for (const component of components) owned.add(component)
          return {
            positive: components.filter((component) => component.volume() > EPS).length,
            negative: components.filter((component) => component.volume() < -EPS).length,
          }
        }
        const beforeTargetShells = countShells(solids[target])
        const assemblyBefore = wasm.Manifold.union(solids)
        owned.add(assemblyBefore)
        const beforeAssemblyShells = countShells(assemblyBefore)
        const added = solids[target].add(tool)
        owned.add(added)
        if (added.volume() <= before + EPS)
          throw new Error(
            `${feature.name} is hidden inside the selected mesh part. Move it so some of it sticks out.`,
          )
        const afterTargetShells = countShells(added)
        if (afterTargetShells.positive > beforeTargetShells.positive)
          throw new Error(`${feature.name} would float free. Move its base into the selected mesh part.`)
        if (afterTargetShells.negative < beforeTargetShells.negative)
          throw new Error(
            `${feature.name} would fill or damage a cavity shell. Move it onto an outside surface.`,
          )
        for (let i = 0; i < solids.length; i++) {
          if (i === target) continue
          const beforeOverlap = solids[target].intersect(solids[i])
          owned.add(beforeOverlap)
          const afterOverlap = added.intersect(solids[i])
          owned.add(afterOverlap)
          const tolerance = Math.max(EPS, solids[i].volume() * 1e-8)
          if (afterOverlap.volume() > beforeOverlap.volume() + tolerance)
            throw new Error(
              `${feature.name} would overlap another color part. Move it onto an exposed area of the selected part.`,
            )
        }
        const assemblyParts = solids.slice()
        assemblyParts[target] = added
        const assemblyAfter = wasm.Manifold.union(assemblyParts)
        owned.add(assemblyAfter)
        const afterAssemblyShells = countShells(assemblyAfter)
        if (afterAssemblyShells.positive > beforeAssemblyShells.positive)
          throw new Error(
            `${feature.name} would add a loose shell to the whole model. Move it into the chosen part.`,
          )
        if (afterAssemblyShells.negative < beforeAssemblyShells.negative)
          throw new Error(
            `${feature.name} would damage a cavity shell in the model. Move it onto an exposed surface.`,
          )
        const color = feature.color && normalizeColor(feature.color, feature.name)
        if (color && color !== (colors[target] ?? colors[0])) {
          const visible = tool.subtract(assemblyBefore)
          owned.add(visible)
          if (visible.isEmpty() || visible.volume() <= EPS)
            throw Error('Move the detail onto the outside of the model.')
          paint.push({ target, name: feature.name, solid: visible, color })
        }
        solids[target] = added
      }
    }

    const cores = solids.slice()
    const layers: Part[] = []
    for (const layer of paint) {
      const { target } = layer
      const ink = cores[target].intersect(layer.solid)
      owned.add(ink)
      if (ink.isEmpty() || ink.volume() <= EPS)
        throw Error('A later cut removes the entire ' + layer.name + ' detail. Move or remove that detail.')
      const remaining = cores[target].subtract(ink)
      owned.add(remaining)
      if (remaining.isEmpty() || remaining.volume() <= EPS)
        throw Error('A new color covers the original part. Try less overlap.')
      cores[target] = remaining
      layers.push({ ...fromManifold(ink, layer.color, layer.name), featureTarget: target })
    }
    const result = parts.map((part, i) => {
      const resultPart = fromManifold(cores[i], part.color, part.name)
      if (!resultPart.geometry.getAttribute('position').count)
        throw new Error(`${part.name} was lost during the solid edit.`)
      return resultPart
    })
    if (basePart) result.push(fromManifold(cores[cores.length - 1], basePart.color, basePart.name))
    result.push(...layers)
    const combined = wasm.Manifold.union(solids)
    owned.add(combined)
    const components = combined.decompose()
    const singleSolid =
      components.filter((component) => component.volume() > EPS).length === 1 &&
      !combined.isEmpty() &&
      combined.volume() > EPS
    for (const component of components) owned.add(component)
    const stlSolid = singleSolid ? fromManifold(combined, '#777777', 'fused STL solid').geometry : undefined
    return { parts: result, stlSolid }
  } finally {
    for (const solid of owned) {
      try {
        solid.delete()
      } catch {
        /* Dispose every owned WASM object. */
      }
    }
  }
}

/** Applies mesh-preserving edits. Expensive Manifold booleans are only used for cuts, holes, and bases. */
export async function editMesh(object: ImportedObject, edit: MeshEdit): Promise<Model> {
  const colors = checkEdit(object, edit)
  boundsOfObject(object)
  const preflight = transformedParts(object, edit, colors)
  let parts = preflight
  let stlSolid: THREE.BufferGeometry | undefined
  const needsBoolean =
    edit.bottomCut > 0 || edit.base > 0 || Boolean(edit.hole) || Boolean(edit.features?.length)
  if (needsBoolean) {
    const result = await applyBooleanEdits(preflight, edit, colors)
    parts = result.parts
    stlSolid = result.stlSolid
  } else if (parts.length === 1) {
    stlSolid = parts[0].geometry
  }

  const dimensionsBox = parts.reduce(
    (bounds, part) => bounds.union(geometryBounds(part.geometry)),
    new THREE.Box3(),
  )
  const size = dimensionsBox.getSize(new THREE.Vector3())
  if (size.toArray().some((v) => !finite(v) || v <= EPS))
    throw new Error('The edited model has collapsed dimensions.')
  if (size.toArray().some((v) => v > 210 + 1e-5))
    throw new Error(
      'The finished model exceeds the 210 mm limit. Reduce size, stretch, or display base thickness.',
    )
  const warnings = [...(object.warnings || [])]
  if (object.sampleId && changedFit(edit, originalSize(object)))
    warnings.push('Changed joint sizes or threads may no longer fit. Try a single test piece first.')
  if (edit.tune)
    warnings.push('This is an experiment. Check the new shape, balance and fit with a grown-up before use.')
  if (parts.length > 1)
    warnings.push(
      'Imported mesh parts stay separate and keep their selected colors. Check that each piece is supported before printing.',
    )
  if (size.x < 1 || size.y < 1 || size.z < 1)
    warnings.push(
      'One or more finished dimensions are under 1 mm. Thin walls and small clearances may not print reliably.',
    )
  if (edit.stretch.some((value) => value > 3))
    warnings.push(
      'Large stretch values can make thin walls or gaps weaker. Inspect the model before printing.',
    )

  if (!stlSolid)
    warnings.push(
      'This edit contains separate shells. The colored 3MF parts are retained, but single-solid STL export is unavailable until the pieces are joined.',
    )
  const design: Design = {
    kind: 'custom',
    name: edit.name.trim(),
    size: Math.max(size.x, size.y, size.z),
    color: colors[0],
    accent: colors[1] || colors[0],
    detail: 50,
  }
  const model: Model = {
    name: edit.name.trim(),
    parts,
    dimensions: [size.x, size.y, size.z],
    warnings: [...new Set(warnings)],
    design,
    stlSolid,
  }

  const report = validateModel(model)
  if (!report.valid)
    throw new Error('This model needs a mesh repair in Flash Studio. ' + report.errors.slice(0, 3).join('. '))
  return model
}

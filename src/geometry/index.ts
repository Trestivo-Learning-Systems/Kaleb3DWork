import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { zipSync } from 'fflate'
import ManifoldModule from 'manifold-3d'
import { buildSculpt } from './sculpt'
import { validPhotoFit, type PhotoFit } from './photoLattice'
import { minimumSize, type Design, type Kind, type Primitive } from '../contracts'

export type Color = `#${string}`
export interface Part {
  name: string
  geometry: THREE.BufferGeometry
  color: Color
  subtract?: boolean
  // Added filament in a remix is still attached to its original target.
  featureTarget?: number
}
export interface Model {
  name: string
  parts: Part[]
  dimensions: [number, number, number]
  warnings: string[]
  design: Design
  planFrame?: { cx: number; cy: number; floor: number; scale: number }
  stlSolid?: THREE.BufferGeometry
}
type Built = { name: string; parts: Part[] }
export type Recipe = 'robot' | 'rocket' | 'name-tag' | 'spinning-top' | 'vase' | 'tray'
export type RecipeOptions = {
  name?: string
  text?: string
  width?: number
  height?: number
  depth?: number
  color?: Color
  accent?: Color
  detail?: number
}

const matColor = (color: Color) => color.toLowerCase()
function rounded(
  name: string,
  size: [number, number, number],
  radius: number,
  color: Color,
  at: [number, number, number],
): Part {
  const g = new RoundedBoxGeometry(...size, name.startsWith('text ') ? 1 : 5, radius)
  g.translate(...at)
  return { name, geometry: g, color }
}
function sphere(
  name: string,
  radius: number,
  color: Color,
  at: [number, number, number],
  scale: [number, number, number] = [1, 1, 1],
): Part {
  const g = new THREE.SphereGeometry(radius, 24, 16)
  g.scale(...scale)
  g.translate(...at)
  return { name, geometry: g, color }
}
function cylinder(
  name: string,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  color: Color,
  at: [number, number, number],
  radialSegments = 24,
): Part {
  const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments)
  g.rotateX(Math.PI / 2) // cylinder's local Y axis becomes world Z
  g.translate(...at)
  return { name, geometry: g, color }
}

/** Friendly toy robot, built from individually colored printable solids (millimeters). */
export function createRobot(options: RecipeOptions = {}): Built {
  const teal = options.color ?? '#24a99b',
    navy = '#102d47',
    mint = '#b9ffe5',
    orange = options.accent ?? '#ff9b38',
    gold = orange,
    dark = navy
  const detail = bounded(options.detail, 58, 0, 100),
    antenna = 4.5 + detail * 0.035
  const parts: Part[] = [
    rounded('left foot', [18, 22, 9], 3.5, dark, [-13, 0, 4.5]),
    rounded('right foot', [18, 22, 9], 3.5, dark, [13, 0, 4.5]),
    rounded('left shin', [11, 12, 17], 4, teal, [-13, 0, 17]),
    rounded('right shin', [11, 12, 17], 4, teal, [13, 0, 17]),
    sphere('left knee', 5, gold, [-12, -0.2, 25]),
    sphere('right knee', 5, gold, [12, -0.2, 25]),
    rounded('torso', [37, 22, 36], 5, teal, [0, 0, 47]),
    rounded('chest badge', [12, 2.8, 8], 2, orange, [0, -11.7, 47]),
    sphere('badge light', 2, mint, [0, -13.1, 47]),
    sphere('left shoulder', 7, orange, [-23, 0, 58]),
    sphere('right shoulder', 7, orange, [23, 0, 58]),
    rounded('left arm', [9, 11, 22], 3.5, teal, [-24, 0, 43]),
    rounded('right arm', [9, 11, 22], 3.5, teal, [24, 0, 43]),
    sphere('left hand', 5.5, gold, [-24, -0.5, 30]),
    sphere('right hand', 5.5, gold, [24, -0.5, 30]),
    rounded('neck', [13, 12, 6], 2, dark, [0, 0, 66]),
    rounded('head', [58, 35, 42], 9, teal, [0, 0, 89]),
    // Raised bezel and recessed-looking screen are broad, shallow solids for reliable color changes.
    rounded('visor bezel', [50, 3.8, 25], 5.5, navy, [0, -17.05, 91]),
    rounded('visor glass', [44, 2.5, 19], 4.5, navy, [0, -19.8, 91]),
    sphere('left happy eye', 2.8, mint, [-10, -21.2, 94], [1, 0.5, 1.35]),
    sphere('right happy eye', 2.8, mint, [10, -21.2, 94], [1, 0.5, 1.35]),
    // Smile made from a tube arc with generous 2.2 mm width.
    ...smileParts(mint),
    sphere('left ear cup', 9, orange, [-31, 0, 91], [0.75, 1, 1]),
    sphere('right ear cup', 9, orange, [31, 0, 91], [0.75, 1, 1]),
    cylinder('antenna collar', antenna * 0.65, antenna * 1.1, 4, gold, [0, 0, 111]),
    rounded('antenna stem', [antenna, antenna, 12], 2.2, gold, [0, 0, 114.5]),
    sphere('antenna ball', 6.15, orange, [0, 0, 123.5]),
    sphere('left temple light', 2.8, mint, [-23, -17, 105]),
    sphere('right temple light', 2.8, mint, [23, -17, 105]),
  ]
  if (detail >= 20) parts.push(rounded('forehead crest', [10, 2, 3], 1.2, gold, [0, -16.9, 105]))
  if (detail >= 55)
    parts.push(
      rounded('left chest stripe', [2, 1.5, 13], 0.7, mint, [-13, -11.6, 46]),
      rounded('right chest stripe', [2, 1.5, 13], 0.7, mint, [13, -11.6, 46]),
    )
  if (detail >= 80)
    parts.push(
      sphere('left cheek bolt', 1.7, gold, [-18, -20.8, 84]),
      sphere('right cheek bolt', 1.7, gold, [18, -20.8, 84]),
    )
  return { name: options.name ?? 'Sunny Robot', parts }
}
function smileParts(color: Color): Part[] {
  const points = [
    [-5, 86.8],
    [-2.5, 85.3],
    [0, 84.8],
    [2.5, 85.3],
    [5, 86.8],
  ]
  return points.slice(0, -1).map(([x, z], i) => {
    const [nx, nz] = points[i + 1],
      dx = nx - x,
      dz = nz - z,
      length = Math.hypot(dx, dz) + 1.2,
      g = new RoundedBoxGeometry(length, 2.1, 2.1, 4, 0.9)
    g.rotateY(Math.atan2(-dz, dx))
    g.translate((x + nx) / 2, -21.6, (z + nz) / 2)
    return { name: `smile curve ${i + 1}`, geometry: g, color }
  })
}

export function createRecipe(recipe: Recipe, options: RecipeOptions = {}): Built {
  const w = bounded(options.width, 48, 20, 180),
    h = bounded(options.height, 70, 20, 180),
    d = bounded(options.depth, 18, 4, 80),
    c = options.color ?? '#4b9de8'
  const detail = bounded(options.detail, 58, 0, 100)
  if (recipe === 'robot') return { name: options.name ?? 'Sunny Robot', parts: createRobot(options).parts }
  if (recipe === 'rocket') {
    const secondary = options.accent ?? '#ff6b4e'
    // Body, landing feet and nozzle share a build plane. The nose overlaps the
    // body and the window overlaps the curved shell, including its outer trim.
    return {
      name: options.name ?? 'Rocket',
      parts: [
        cylinder('rocket body', 18, 18, 66, c, [0, 0, 45], 48),
        cone(18.2, 29, secondary, [0, 0, 90]),
        ...[-1, 1].map((k) =>
          rounded('landing fin ' + k, [16, 6 + detail * 0.105, 34], 3.4, secondary, [20 * k, 0, 17]),
        ),
        cylinder('belt', 18.8, 18.8, 4.5, secondary, [0, 0, 19], 48),
        ...(detail >= 50 ? [cylinder('collar', 18.75, 18.75, 3, secondary, [0, 0, 72], 48)] : []),
        cylinder('engine', 14, 14, 14, '#102d47', [0, 0, 7], 36),
        sphere('window rim', 9.5, '#102d47', [0, -17, 57], [1, 0.34, 1]),
        sphere('blue glass', 6.5, '#8bdcff', [0, -20.1, 57], [1, 0.27, 1]),
      ],
    }
  }
  if (recipe === 'name-tag')
    return {
      name: options.name ?? 'Name Tag',
      parts: nameTag(
        w,
        h * 0.55,
        2.8 + detail * 0.012,
        options.text?.trim() || 'MY NAME',
        c,
        options.accent ?? '#ff9b38',
      ),
    }
  if (recipe === 'spinning-top') {
    const handle = w * (0.08 + detail * 0.001)
    return {
      name: options.name ?? 'Spinning Top',
      parts: [
        cylinder('top body', w * 0.45, w * 0.08, h * 0.68, c, [0, 0, h * 0.38]),
        sphere('rounded crown', w * 0.4, options.accent ?? '#ff9b38', [0, 0, h * 0.69], [1, 1, 0.45]),
        cylinder('finger knob', handle, handle, h * (0.18 + detail * 0.001), '#ff9b38', [0, 0, h * 0.88]),
      ],
    }
  }
  if (recipe === 'vase') return { name: options.name ?? 'Vase', parts: latheVase(w, h, c, detail) }
  if (recipe === 'tray')
    return { name: options.name ?? 'Tray', parts: tray(w, h * 0.48, h * 0.13, c, 2.4 + detail * 0.02) }
  throw new Error(`Unknown recipe: ${recipe}`)
}
function bounded(v: number | undefined, fallback: number, min: number, max: number) {
  return Number.isFinite(v) ? Math.max(min, Math.min(max, v!)) : fallback
}
function nameTag(w: number, d: number, t: number, label: string, color: Color, accent: Color): Part[] {
  const shape = new THREE.Shape(),
    r = Math.min(3, t / 2)
  shape.moveTo(-w / 2 + r, -d / 2)
  shape.lineTo(w / 2 - r, -d / 2)
  shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r)
  shape.lineTo(w / 2, d / 2 - r)
  shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2)
  shape.lineTo(-w / 2 + r, d / 2)
  shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r)
  shape.lineTo(-w / 2, -d / 2 + r)
  shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2)
  const hole = new THREE.Path()
  hole.absellipse(-w * 0.39, 0, 3.8, 3.8, 0, Math.PI * 2, true, 0)
  shape.holes.push(hole)
  const body = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 12 })
  body.translate(0, 0, 0)
  const parts: Part[] = [{ name: 'rounded tag with keyring hole', geometry: body, color }]
  const glyphs: Record<string, string[]> = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
    J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
    '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  }
  Object.assign(glyphs, {
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  })
  const text = Array.from(label.toUpperCase())
  if (text.length > 7 || text.some((x) => !glyphs[x] && x !== ' '))
    throw new Error('Name tags support up to 7 letters, digits, and spaces')
  const unit = Math.min(d * 0.072, (w * 0.69) / Math.max(1, text.length * 6)),
    total = text.length * 6 * unit,
    start = -total / 2 + w * 0.12 + unit * 0.5
  for (let li = 0; li < text.length; li++) {
    const rows = glyphs[text[li]]
    if (!rows) continue
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 5; x++)
        if (rows[y][x] === '1')
          parts.push(
            rounded(`text ${li}-${x}-${y}`, [unit * 0.97, unit * 0.97, 1.4], 0.12, accent, [
              start + (li * 6 + x) * unit,
              (3 - y) * unit,
              t + 0.5,
            ]),
          )
  }
  const ring = new THREE.TorusGeometry(4.7, 0.8, 8, 28)
  ring.translate(-w * 0.39, 0, t + 0.15)
  parts.push({ name: 'keyring eyelet', geometry: ring, color: accent })
  return parts
}
function cone(radius: number, height: number, color: Color, at: [number, number, number]): Part {
  const g = new THREE.ConeGeometry(radius, height, 32)
  g.rotateX(Math.PI / 2)
  g.translate(...at)
  return { name: 'nose cone', geometry: g, color }
}
function latheVase(width: number, height: number, color: Color, detail: number): Part[] {
  const wall = width * (0.025 + detail * 0.00015),
    outer = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(width * 0.22, 0),
      new THREE.Vector2(width * 0.34, height * 0.08),
      new THREE.Vector2(width * 0.42, height * 0.35),
      new THREE.Vector2(width * 0.3, height * 0.68),
      new THREE.Vector2(width * 0.25, height * 0.88),
      new THREE.Vector2(width * 0.31, height * 0.92),
      new THREE.Vector2(0, height * 0.92),
    ]
  const inner = [
    new THREE.Vector2(0, height * 0.1),
    new THREE.Vector2(width * 0.22 - wall, height * 0.1),
    new THREE.Vector2(width * 0.31 - wall, height * 0.35),
    new THREE.Vector2(width * 0.27 - wall, height * 0.66),
    new THREE.Vector2(width * 0.22 - wall, height * 0.86),
    new THREE.Vector2(width * 0.31 - wall, height * 0.92),
    new THREE.Vector2(width * 0.36, height * 1.15),
    new THREE.Vector2(0, height * 1.15),
  ]
  const shell = new THREE.LatheGeometry(outer, 48),
    cavity = new THREE.LatheGeometry(inner, 48)
  shell.rotateX(Math.PI / 2)
  cavity.rotateX(Math.PI / 2)
  return [
    { name: 'vase outer shell', geometry: shell, color },
    { name: 'vase hollow cavity', geometry: cavity, color, subtract: true },
  ]
}
function tray(width: number, depth: number, height: number, color: Color, wall: number): Part[] {
  const floor = Math.max(2.4, wall),
    outer = rounded('open tray body', [width, depth, height + floor], 2.5, color, [
      0,
      0,
      (height + floor) / 2,
    ]),
    cavity = rounded('open tray cavity', [width - 2 * wall, depth - 2 * wall, height * 1.5], 1.5, color, [
      0,
      0,
      floor + height * 0.75,
    ])
  return [outer, { ...cavity, name: 'open tray cavity', subtract: true }]
}
function mergeParts(name: string, parts: Part[]): Part {
  const g = new THREE.BufferGeometry()
  const pos: number[] = [],
    index: number[] = []
  for (const p of parts) {
    const a = p.geometry.getAttribute('position')
    const base = pos.length / 3
    for (let i = 0; i < a.count; i++) pos.push(a.getX(i), a.getY(i), a.getZ(i))
    const ix = p.geometry.index
    if (ix) for (let i = 0; i < ix.count; i++) index.push(base + ix.getX(i))
    else for (let i = 0; i < a.count; i++) index.push(base + i)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return { name, geometry: g, color: parts[0].color }
}

export interface MeshReport {
  valid: boolean
  parts: Array<{
    name: string
    vertices: number
    triangles: number
    bounds: [number, number, number, number, number, number]
    closed: boolean
  }>
  errors: string[]
}
/** Checks finite coordinates, nonzero triangle area, and two-face edge incidence per part. */
export function validateModel(model: Model): MeshReport {
  const errors: string[] = [],
    reports: MeshReport['parts'] = []
  for (const p of model.parts) {
    const pos = p.geometry.getAttribute('position'),
      idx = p.geometry.index
    let min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity],
      bad = false
    for (let i = 0; i < pos.count; i++) {
      const q = [pos.getX(i), pos.getY(i), pos.getZ(i)]
      for (let j = 0; j < 3; j++) {
        if (!Number.isFinite(q[j])) bad = true
        min[j] = Math.min(min[j], q[j])
        max[j] = Math.max(max[j], q[j])
      }
    }
    const n = idx?.count ?? pos.count,
      canonical = new Map<string, number>(),
      welded: number[] = []
    for (let i = 0; i < pos.count; i++) {
      const q = [pos.getX(i), pos.getY(i), pos.getZ(i)],
        key = q.map((x) => Math.round(x * 100000)).join(':')
      let id = canonical.get(key)
      if (id === undefined) {
        id = canonical.size
        canonical.set(key, id)
      }
      welded.push(id)
    }
    const edges = new Map<string, number>()
    let degenerate = 0,
      triangles = 0
    for (let i = 0; i + 2 < n; i += 3) {
      const ids = [0, 1, 2].map((k) => welded[idx ? idx.getX(i + k) : i + k])
      if (new Set(ids).size < 3) continue
      const a = new THREE.Vector3(
          pos.getX(idx ? idx.getX(i) : i),
          pos.getY(idx ? idx.getX(i) : i),
          pos.getZ(idx ? idx.getX(i) : i),
        ),
        b = new THREE.Vector3(
          pos.getX(idx ? idx.getX(i + 1) : i + 1),
          pos.getY(idx ? idx.getX(i + 1) : i + 1),
          pos.getZ(idx ? idx.getX(i + 1) : i + 1),
        ),
        c = new THREE.Vector3(
          pos.getX(idx ? idx.getX(i + 2) : i + 2),
          pos.getY(idx ? idx.getX(i + 2) : i + 2),
          pos.getZ(idx ? idx.getX(i + 2) : i + 2),
        )
      if (new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).lengthSq() < 1e-20) degenerate++
      triangles++
      for (const [u, v] of [
        [ids[0], ids[1]],
        [ids[1], ids[2]],
        [ids[2], ids[0]],
      ]) {
        const key = `${Math.min(u, v)}:${Math.max(u, v)}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    const closed = edges.size > 0 && [...edges.values()].every((x) => x === 2)
    if (bad || degenerate || !closed)
      errors.push(
        `${p.name}: ${bad ? 'non-finite coordinates ' : ''}${degenerate ? `${degenerate} degenerate triangles ` : ''}${!closed ? 'open/nonmanifold triangle edges' : ''}`,
      )
    reports.push({
      name: p.name,
      vertices: pos.count,
      triangles,
      bounds: [...min, ...max] as [number, number, number, number, number, number],
      closed,
    })
  }
  if (!model.parts.length) errors.push('Model contains no parts')
  return { valid: errors.length === 0, parts: reports, errors }
}

/** Binary STL export. Parts are tessellated together while retaining their validated shells. */
export function exportSTL(model: Model): Uint8Array {
  const triangles: Array<number[]> = []
  for (const p of model.parts) {
    const pos = p.geometry.getAttribute('position'),
      ix = p.geometry.index,
      n = ix?.count ?? pos.count
    for (let i = 0; i + 2 < n; i += 3) {
      const ids = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)),
        v = ids.map((k) => [pos.getX(k), pos.getY(k), pos.getZ(k)]),
        a = new THREE.Vector3(...v[0]),
        b = new THREE.Vector3(...v[1]),
        c = new THREE.Vector3(...v[2]),
        normal = new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).normalize()
      triangles.push([...normal.toArray(), ...v.flat()])
    }
  }
  const out = new Uint8Array(84 + triangles.length * 50),
    view = new DataView(out.buffer)
  new TextEncoder().encode(model.name.slice(0, 80)).forEach((x, i) => (out[i] = x))
  view.setUint32(80, triangles.length, true)
  let o = 84
  for (const t of triangles) {
    for (const x of t) {
      view.setFloat32(o, x, true)
      o += 4
    }
    view.setUint16(o, 0, true)
    o += 2
  }
  return out
}

/** Minimal 3MF core package with separate per-color mesh objects and a build assembly. */
export function export3MF(model: Model, partColors = false): Uint8Array {
  const colors = [...new Set(model.parts.map((p) => matColor(p.color)))],
    colorIndex = new Map(colors.map((c, i) => [c, i]))
  const objects = model.parts
    .map((p, i) => {
      const pos = p.geometry.getAttribute('position'),
        ix = p.geometry.index,
        n = ix?.count ?? pos.count,
        vertices: string[] = [],
        triangles: string[] = []
      for (let k = 0; k < pos.count; k++)
        vertices.push(`<vertex x="${num(pos.getX(k))}" y="${num(pos.getY(k))}" z="${num(pos.getZ(k))}"/>`)
      for (let k = 0; k + 2 < n; k += 3) {
        const ids = [0, 1, 2].map((j) => (ix ? ix.getX(k + j) : k + j))
        triangles.push(
          `<triangle v1="${ids[0]}" v2="${ids[1]}" v3="${ids[2]}" pid="1" p1="${colorIndex.get(matColor(p.color))}"/>`,
        )
      }
      // Some slicers only read part-level colors. Keep the verified AD5X payload unchanged.
      const material = partColors ? ` pid="1" pindex="${colorIndex.get(matColor(p.color))}"` : ''
      return `<object id="${i + 2}" name="${xml(p.name)}" type="model"${material}><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`
    })
    .join('')
  const baseColors = colors
    .map((c) => `<base name="${xml(c)}" displaycolor="${c.toUpperCase()}FF"/>`)
    .join('')
  const assemblyId = model.parts.length + 2,
    components = model.parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')
  const assembly = `<object id="${assemblyId}" name="${xml(model.name)}" type="model"><components>${components}</components></object>`
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${baseColors}</basematerials>${objects}${assembly}</resources><build><item objectid="${assemblyId}"/></build></model>`
  const files: { [k: string]: Uint8Array } = {
    '[Content_Types].xml': enc(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    '_rels/.rels': enc(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': enc(modelXml),
  }
  return zipSync(files, { level: 6 })
}
function enc(s: string) {
  return new TextEncoder().encode(s)
}
function xml(s: string) {
  return s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  )
}
function num(n: number) {
  return Number(n.toFixed(5))
}

const KIND_TO_RECIPE: Partial<Record<Kind, Recipe>> = {
  robot: 'robot',
  rocket: 'rocket',
  tag: 'name-tag',
  top: 'spinning-top',
  vase: 'vase',
  tray: 'tray',
}
const PALETTE = (d: Design) => [d.color, d.accent, '#ffc64b', '#102d47']
export function defaultDesign(kind: Kind): Design {
  return {
    kind,
    name:
      kind === 'robot'
        ? 'Sunny Robot'
        : kind === 'tag'
          ? 'My Name Tag'
          : kind[0].toUpperCase() + kind.slice(1),
    size: kind === 'robot' ? 124 : kind === 'vase' ? 90 : 70,
    color: kind === 'robot' ? '#24a99b' : '#4b9de8',
    accent: '#ff9b38',
    text: kind === 'tag' ? 'MY NAME' : '',
    detail: 58,
    parts:
      kind === 'custom'
        ? [
            { shape: 'box', size: [30, 24, 18], center: [0, 0, 9], color: 0 },
            { shape: 'sphere', size: [14, 14, 14], center: [0, 0, 24], color: 1 },
          ]
        : undefined,
  }
}
/** Builds recipe geometry in millimeters. Custom shapes are bounded to 4–180 mm and a fixed four-color palette. */
export async function buildModel(design: Design): Promise<Model> {
  if (!design || !['robot', 'rocket', 'tag', 'top', 'vase', 'tray', 'custom'].includes(design.kind))
    throw new Error('Unsupported model kind')
  if (design.sculpt) {
    if (design.kind !== 'custom') throw new Error('Sculpt geometry can only be used with a custom design.')
    const q = design.heading ?? 0
    if (![0, 1, 2, 3].includes(q)) throw Error('Choose a quarter turn.')
    const sculptModel = async (input: Design, fit?: PhotoFit) => {
      const model = await buildSculpt(input, fit)
      const geometries = new Set([model.stlSolid!, ...model.parts.map((p) => p.geometry)])
      try {
        if (q) {
          for (const g of geometries) g.rotateZ((q * Math.PI) / 2)
          const [x, y, z] = model.dimensions
          if (q % 2) model.dimensions = [y, x, z]
        }
        const report = validateModel(model)
        if (!report.valid) throw new Error(`Sculpture mesh checks failed: ${report.errors.join('; ')}`)
        if (fit) exportStl(model)
        return model
      } catch (error) {
        for (const g of geometries) g.dispose()
        throw error
      }
    }
    if (design.photoFit === undefined) return sculptModel(design)
    const fit = validPhotoFit(design)
    const { photoFit: _discarded, ...editable } = design
    if (fit) {
      try {
        return await sculptModel(design, fit)
      } catch {
        const model = await sculptModel(editable)
        model.warnings.push('The photo adjustment failed the mesh checks. I kept the editable shape.')
        return model
      }
    }
    return sculptModel(editable)
  }
  if (design.photoFit !== undefined) {
    const { photoFit: _discarded, ...editable } = design
    design = editable
  }
  const minimum = minimumSize[design.kind],
    requested = bounded(design.size, 70, 20, 180),
    size = Math.max(minimum, requested),
    warnings =
      requested < minimum
        ? [`Raised to ${minimum} mm to keep small printable details at least about 1.2 mm wide.`]
        : [],
    options: RecipeOptions = {
      name: design.name,
      text: design.text,
      width: size * (design.kind === 'tag' ? 0.95 : 0.72),
      height: size,
      depth: design.kind === 'tag' ? size * 0.55 : design.kind === 'tray' ? size * 0.48 : size * 0.28,
      color: design.color as Color,
      accent: design.accent as Color,
      detail: bounded(design.detail, 50, 0, 100),
    }
  if (!/^#[\da-f]{6}$/i.test(design.color) || !/^#[\da-f]{6}$/i.test(design.accent))
    throw new Error('Colors must be six-digit hexadecimal values')
  let built: Built
  if (design.kind === 'custom') {
    const input = design.parts ?? []
    if (!input.length || input.length > 32) throw new Error('Custom models need 1–32 primitives')
    const palette = PALETTE(design)
    const parts = input.map((p: Primitive, i) => customPrimitive(p, palette, i))
    built = { name: design.name || 'Custom Creation', parts }
  } else built = createRecipe(KIND_TO_RECIPE[design.kind]!, options)
  // Recipe geometry is proportionally scaled to the requested overall size while remaining grounded at Z=0.
  const raw = boundsOf(built.parts.filter((p) => !p.subtract)),
    longest = Math.max(raw[3] - raw[0], raw[4] - raw[1], raw[5] - raw[2])
  const scale = size / longest
  if (design.kind === 'custom' && design.parts?.some((p) => Math.min(...p.size) * scale < 1.2))
    throw new Error(
      'Custom primitive features must be at least 1.2 mm after scaling. Increase the model size or widen the primitive.',
    )
  for (const part of built.parts) part.geometry.scale(scale, scale, scale)
  let after = boundsOf(built.parts.filter((p) => !p.subtract))
  for (const part of built.parts)
    part.geometry.translate(-(after[0] + after[3]) / 2, -(after[1] + after[4]) / 2, -after[2])
  let dimensions: [number, number, number] = [after[3] - after[0], after[4] - after[1], after[5] - after[2]]
  const fusion = await fuseColoredParts(built.parts),
    fused = fusion.parts
  after = boundsOf(fused)
  for (const p of fused)
    p.geometry.translate(-(after[0] + after[3]) / 2, -(after[1] + after[4]) / 2, -after[2])
  fusion.stlSolid.translate(-(after[0] + after[3]) / 2, -(after[1] + after[4]) / 2, -after[2])
  dimensions = [after[3] - after[0], after[4] - after[1], after[5] - after[2]]
  const result: Model = {
    name: built.name,
    parts: fused,
    dimensions,
    warnings,
    design: { ...design, size },
    stlSolid: fusion.stlSolid,
  }
  const report = validateModel(result)
  if (!report.valid) throw new Error(`Generated geometry failed mesh checks: ${report.errors.join('; ')}`)
  return result
}
async function fuseColoredParts(parts: Part[]): Promise<{ parts: Part[]; stlSolid: THREE.BufferGeometry }> {
  const wasm = await ManifoldModule()
  wasm.setup()
  type Solid = InstanceType<typeof wasm.Manifold>
  const groups = new Map<string, Part[]>()
  for (const part of parts) {
    const key = matColor(part.color)
    groups.set(key, [...(groups.get(key) ?? []), part])
  }
  const solids: Array<{ color: string; name: string; solid: Solid }> = [],
    owned = new Set<Solid>()
  let prior: Solid | undefined
  try {
    for (const [color, items] of groups) {
      const positives = items.filter((p) => !p.subtract),
        negatives = items.filter((p) => p.subtract),
        inputs = positives.map((p) => {
          try {
            return toManifold(wasm, p)
          } catch (e) {
            throw new Error(`${p.name}: ${e instanceof Error ? e.message : String(e)}`)
          }
        })
      inputs.forEach((x) => owned.add(x))
      let joined = wasm.Manifold.union(inputs)
      owned.add(joined)
      if (negatives.length) {
        const cutters = negatives.map((p) => toManifold(wasm, p))
        cutters.forEach((x) => owned.add(x))
        const cutter = wasm.Manifold.union(cutters)
        owned.add(cutter)
        const hollow = joined.subtract(cutter)
        owned.add(hollow)
        joined = hollow
      }
      if (prior) {
        const cut = joined.subtract(prior)
        owned.add(cut)
        joined = cut
      }
      solids.push({ color, name: items.map((x) => x.name).join(' + '), solid: joined })
      const merged = prior ? prior.add(joined) : joined
      owned.add(merged)
      prior = merged
    }
    const colors = solids
      .filter((x) => !x.solid.isEmpty())
      .map((x, i) => {
        const clean = x.solid.removeDegenerates()
        owned.add(clean)
        return fromManifold(clean, x.color, x.name || `fused ${i + 1}`)
      })
    if (!prior || prior.isEmpty() || prior.volume() <= 0)
      throw new Error('Union did not produce a positive solid')
    const solid = prior.removeDegenerates()
    owned.add(solid)
    const single = fromManifold(solid, '#777777', 'single fused print solid'),
      volumes = meshSignedComponentVolumes(single.geometry),
      positive = volumes.filter((v) => v > 1e-6)
    if (positive.length !== 1 || volumes.reduce((a, b) => a + b, 0) <= 0)
      throw new Error(
        `Model contains ${positive.length} detached positive solids. Join the pieces with a wider connection.`,
      )
    return { parts: colors, stlSolid: single.geometry }
  } catch (e) {
    throw new Error(`Boolean fusion failed: ${e instanceof Error ? e.message : String(e)}`)
  } finally {
    for (const s of owned)
      try {
        s.delete()
      } catch {
        /* dispose all owned WASM objects */
      }
  }
}
export function toManifold(
  wasm: Awaited<ReturnType<typeof ManifoldModule>>,
  part: Part,
): InstanceType<typeof wasm.Manifold> {
  const pos = part.geometry.getAttribute('position'),
    ix = part.geometry.index,
    n = ix?.count ?? pos.count,
    canonical = new Map<string, number>(),
    verts: number[] = [],
    trigs: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const xyz = [pos.getX(i), pos.getY(i), pos.getZ(i)],
      key = xyz.map((x) => Math.round(x * 100000)).join(':')
    let id = canonical.get(key)
    if (id === undefined) {
      id = canonical.size
      canonical.set(key, id)
      verts.push(...xyz)
    }
  }
  const remap: number[] = []
  for (let i = 0; i < pos.count; i++) {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((x) => Math.round(x * 100000)).join(':')
    remap.push(canonical.get(key)!)
  }
  for (let i = 0; i + 2 < n; i += 3) {
    const tri = [0, 1, 2].map((k) => remap[ix ? ix.getX(i + k) : i + k])
    if (new Set(tri).size === 3) trigs.push(...tri)
  }
  return new wasm.Manifold(
    new wasm.Mesh({
      numProp: 3,
      vertProperties: Float32Array.from(verts),
      triVerts: Uint32Array.from(trigs),
    }),
  )
}
export function fromManifold(
  solid: InstanceType<Awaited<ReturnType<typeof ManifoldModule>>['Manifold']>,
  color: string,
  name: string,
): Part {
  const m = solid.getMesh(),
    g = new THREE.BufferGeometry(),
    positions = new Float32Array((m.vertProperties.length / m.numProp) * 3)
  for (let i = 0; i < positions.length / 3; i++) {
    positions[i * 3] = m.vertProperties[i * m.numProp]
    positions[i * 3 + 1] = m.vertProperties[i * m.numProp + 1]
    positions[i * 3 + 2] = m.vertProperties[i * m.numProp + 2]
  }
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(m.triVerts), 1))
  g.computeVertexNormals()
  return { name, geometry: g, color: color as Color }
}
function customPrimitive(p: Primitive, palette: string[], i: number): Part {
  if (
    !p ||
    !['box', 'sphere', 'cylinder', 'cone'].includes(p.shape) ||
    p.size.some((v) => !Number.isFinite(v) || v < 4 || v > 180) ||
    p.center.some((v) => !Number.isFinite(v) || Math.abs(v) > 180) ||
    !Number.isInteger(p.color) ||
    p.color < 0 ||
    p.color > 3
  )
    throw new Error(`Invalid custom primitive ${i + 1}`)
  const [x, y, z] = p.size,
    [cx, cy, cz] = p.center
  let g: THREE.BufferGeometry
  if (p.shape === 'box') g = new RoundedBoxGeometry(x, y, z, 3, Math.min(1, Math.min(x, y, z) * 0.08))
  else if (p.shape === 'sphere') g = new THREE.SphereGeometry(1, 24, 16).scale(x / 2, y / 2, z / 2)
  else if (p.shape === 'cylinder') {
    g = new THREE.CylinderGeometry(Math.min(x, y) / 2, Math.min(x, y) / 2, z, 24)
    g.rotateX(Math.PI / 2)
  } else {
    g = new THREE.ConeGeometry(Math.min(x, y) / 2, z, 24)
    g.rotateX(Math.PI / 2)
  }
  g.translate(cx, cy, cz)
  return { name: `custom ${p.shape} ${i + 1}`, geometry: g, color: palette[p.color] as Color }
}
function boundsOf(parts: Part[]): [number, number, number, number, number, number] {
  const b = new THREE.Box3()
  for (const p of parts) {
    p.geometry.computeBoundingBox()
    b.union(p.geometry.boundingBox!)
  }
  if (b.isEmpty()) throw new Error('Generated model is empty')
  return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]
}
export function exportStl(model: Model): Uint8Array {
  const report = validateModel(model)
  if (!report.valid) throw new Error(`Cannot export invalid mesh: ${report.errors.join('; ')}`)
  if (!model.stlSolid) throw new Error('A single fused STL solid is required')
  const result = exportSTL({
    ...model,
    parts: [{ name: 'fused solid', geometry: model.stlSolid, color: '#777777' }],
  })
  validateStlRoundtrip(result)
  return result
}
export function export3mf(model: Model, partColors = false): Uint8Array {
  const report = validateModel(model)
  if (!report.valid) throw new Error(`Cannot export invalid mesh: ${report.errors.join('; ')}`)
  return export3MF(model, partColors)
}

/** Counts connected triangle components after coordinate welding. */
function meshSignedComponentVolumes(g: THREE.BufferGeometry): number[] {
  const p = g.getAttribute('position'),
    ix = g.index
  if (!ix || !ix.count) return []
  const count = ix.count / 3,
    parent = Array.from({ length: count }, (_, i) => i),
    root = (n: number): number => (parent[n] === n ? n : (parent[n] = root(parent[n])))
  const touch = new Map<string, number>()
  for (let t = 0; t < count; t++)
    for (let j = 0; j < 3; j++) {
      const vi = ix.getX(t * 3 + j),
        q = [p.getX(vi), p.getY(vi), p.getZ(vi)].map((x) => Math.round(x * 100000)).join(':'),
        prev = touch.get(q)
      if (prev === undefined) touch.set(q, t)
      else parent[root(t)] = root(prev)
    }
  const volumes = new Map<number, number>()
  for (let t = 0; t < count; t++) {
    const ids = [ix.getX(t * 3), ix.getX(t * 3 + 1), ix.getX(t * 3 + 2)],
      a = new THREE.Vector3(p.getX(ids[0]), p.getY(ids[0]), p.getZ(ids[0])),
      b = new THREE.Vector3(p.getX(ids[1]), p.getY(ids[1]), p.getZ(ids[1])),
      c = new THREE.Vector3(p.getX(ids[2]), p.getY(ids[2]), p.getZ(ids[2]))
    const v = a.dot(new THREE.Vector3().crossVectors(b, c)) / 6,
      r = root(t)
    volumes.set(r, (volumes.get(r) ?? 0) + v)
  }
  return [...volumes.values()]
}
/** Reimports the exact binary STL bytes, checking finite, nondegenerate, closed, positive-volume triangles. */
export function validateStlRoundtrip(bytes: Uint8Array): void {
  if (bytes.length < 84) throw new Error('STL roundtrip failed: truncated header')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    count = v.getUint32(80, true)
  if (bytes.length !== 84 + count * 50 || count === 0)
    throw new Error('STL roundtrip failed: invalid facet count or length')
  const edgeCounts = new Map<string, number>(),
    touch = new Map<string, number>(),
    parent = Array.from({ length: count }, (_, i) => i),
    componentVolumes = new Map<number, number>()
  let volume = 0
  const root = (n: number): number => (parent[n] === n ? n : (parent[n] = root(parent[n])))
  for (let i = 0, o = 84; i < count; i++, o += 50) {
    const pts: number[][] = []
    for (let j = 0; j < 3; j++) {
      const xyz = [
        v.getFloat32(o + 12 + j * 12, true),
        v.getFloat32(o + 16 + j * 12, true),
        v.getFloat32(o + 20 + j * 12, true),
      ]
      if (xyz.some((x) => !Number.isFinite(x))) throw new Error('STL roundtrip failed: non-finite vertex')
      pts.push(xyz)
    }
    const [a, b, c] = pts,
      ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      ac = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])
    if (new THREE.Vector3().crossVectors(ab, ac).lengthSq() < 1e-20)
      throw new Error('STL roundtrip failed: degenerate triangle')
    const signed =
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
    volume += signed
    componentVolumes.set(i, signed)
    const keys = pts.map((q) => q.map((x) => Math.round(x * 100000)).join(':'))
    for (const key of keys) {
      const prior = touch.get(key)
      if (prior === undefined) touch.set(key, i)
      else parent[root(i)] = root(prior)
    }
    for (const [x, y] of [
      [keys[0], keys[1]],
      [keys[1], keys[2]],
      [keys[2], keys[0]],
    ]) {
      const k = x < y ? `${x}|${y}` : `${y}|${x}`
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1)
    }
  }
  if ([...edgeCounts.values()].some((x) => x !== 2))
    throw new Error('STL roundtrip failed: mesh is not watertight')
  const sums = new Map<number, number>()
  for (let i = 0; i < count; i++) {
    const r = root(i)
    sums.set(r, (sums.get(r) ?? 0) + (componentVolumes.get(i) ?? 0))
  }
  if ([...sums.values()].filter((x) => x > 1e-6).length !== 1 || !(volume > 0))
    throw new Error('STL roundtrip failed: expected exactly one positive solid shell')
}

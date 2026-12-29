import { archive, maxFile, projectFiles } from './archive'
import { read3mf } from './read3mf'
import type { ImportedObject, ImportedPart, ModelFile } from './types'
const limit = 1_000_000
const bad = (): never => {
  throw Error('This mesh has missing or broken triangles. Try a different file or repair it in Flash Studio.')
}
const large = (): never => {
  throw Error(
    'That model has over a million triangles. Try a smaller version or simplify it in Flash Studio.',
  )
}
const coord = (v: number) => (Number.isFinite(v) && Math.abs(v) <= 1e6 ? v : bad())
const label = (file: string) =>
  file
    .split(/[\\/]/)
    .pop()!
    .replace(/\.(?:obj|stl|3mf)$/i, '')
    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
    .slice(0, 75) || 'My model'
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const color = '#169d99'

// Binary STLs repeat every coordinate. Use open addressing with exact Float32 comparisons
// so large meshes fit in memory and nearly touching moving parts are never snapped together.
function triangles(
  name: string,
  n: number,
  fill: (add: (x: number, y: number, z: number) => void) => void,
): ImportedPart {
  if (n > limit) large()
  if (!n) bad()
  const indices = new Uint32Array(n * 3),
    verts = new Float32Array(n * 9)
  const bits = new Uint32Array(verts.buffer)
  const slots = new Uint32Array(2 ** Math.ceil(Math.log2(n * 4.5)))
  let len = 0,
    at = 0
  fill((x, y, z) => {
    if (at >= indices.length) bad()
    verts[len] = coord(x) || 0
    verts[len + 1] = coord(y) || 0
    verts[len + 2] = coord(z) || 0
    let k =
      Math.imul(bits[len], 73856093) ^ Math.imul(bits[len + 1], 19349663) ^ Math.imul(bits[len + 2], 83492791)
    k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
    k = (k ^ (k >>> 16)) & (slots.length - 1)
    let probe = 0
    while (slots[k]) {
      const off = slots[k] - 1
      if (
        verts[off] === verts[len] &&
        verts[off + 1] === verts[len + 1] &&
        verts[off + 2] === verts[len + 2]
      ) {
        indices[at++] = off / 3
        return
      }
      if (++probe > 4096) bad()
      k = (k + 1) & (slots.length - 1)
    }
    slots[k] = len + 1
    indices[at++] = len / 3
    len += 3
  })
  if (at !== indices.length) bad()
  return { name, color, positions: verts.slice(0, len), indices }
}
function stl(name: string, data: Uint8Array) {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const count = data.length >= 84 ? dv.getUint32(80, true) : 0
  if (count && 84 + count * 50 === data.length)
    return triangles(name, count, (add) => {
      for (let face = 0; face < count; face++)
        for (let p = 96 + face * 50, i = 0; i < 3; i++, p += 12)
          add(dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true))
    })
  if (!/^\s*solid\b/i.test(text(data.subarray(0, 150)))) bad()
  const body = text(data)
  if (!/endsolid\b/i.test(body)) bad()
  const re = /\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi
  let n = 0
  for (const _ of body.matchAll(/\bfacet\b/gi)) if (++n > limit) large()
  return triangles(name, n, (add) => {
    for (const m of body.matchAll(re)) add(+m[1], +m[2], +m[3])
  })
}
function obj(name: string, data: Uint8Array): ImportedPart {
  const v: number[] = [],
    ix: number[] = []
  const contents = text(data)
  for (const row of contents.matchAll(/[^\r\n]+/g)) {
    const line = row[0].split('#', 1)[0].trim()
    if (line.length > 16384) bad()
    const [op, ...a] = line.split(/\s+/)
    if (op === 'v') {
      if (a.length < 3) bad()
      if (v.length >= 3 * limit) large()
      v.push(coord(+a[0]), coord(+a[1]), coord(+a[2]))
    } else if (op === 'f') {
      if (a.length < 3 || a.length > 4)
        throw Error('Choose an OBJ made of triangles or quads. You can also export an STL.')
      const f = a.map((s) => {
        const i = Number(s.split('/', 1)[0]),
          n = i < 0 ? v.length / 3 + i : i - 1
        if (!Number.isInteger(n) || n < 0 || n >= v.length / 3) bad()
        return n
      })
      ix.push(f[0], f[1], f[2])
      if (f.length === 4) ix.push(f[0], f[2], f[3])
      if (ix.length > 3 * limit) large()
    }
  }
  if (!ix.length) bad()
  return { name, color, positions: new Float32Array(v), indices: new Uint32Array(ix) }
}
export type InputResult =
  { choices: string[]; trail: string[] } | { objects: ImportedObject[]; trail: string[] }
export async function readFile(file: ModelFile, selected: string[] = []): Promise<InputResult> {
  let { name, data } = file
  if (!(data instanceof Uint8Array) || !data.length || data.length > maxFile)
    throw Error('Pick a model or ZIP up to 64 MB.')
  const trail: string[] = []
  for (;;) {
    if (/\.(?:stl|obj)$/i.test(name)) {
      const title = label(name),
        isOBJ = /\.obj$/i.test(name)
      const part = isOBJ ? obj(title, data) : stl(title, data)
      return {
        trail,
        objects: [
          {
            name: title,
            parts: [part],
            warnings: [
              isOBJ
                ? 'OBJ geometry only. Textures and materials stay in the original. Check the size in mm.'
                : 'STL uses one color. Check the size in mm.',
            ],
          },
        ],
      }
    }
    if (!/\.(?:3mf|zip)$/i.test(name))
      throw Error('Choose a 3MF, STL, OBJ or ZIP. Printer instructions cannot be edited here.')
    const entries = archive(data)
    if (/\.3mf$/i.test(name) || entries.some((e) => /^3d\/3dmodel\.model$/i.test(e.name))) {
      const objects = read3mf(await projectFiles(entries))
      if (!objects.length)
        throw Error('No editable objects here. Download the original model instead of the sliced plate.')
      return { objects, trail }
    }
    if (trail.length >= 3) throw Error('Too many ZIPs inside ZIPs. Extract one layer and try again.')
    const models = entries.filter(
      (e) => /\.(?:3mf|obj|stl|zip)$/i.test(e.name) && !/\.gcode\.3mf$/i.test(e.name),
    )
    if (!models.length) throw Error('No 3MF, STL or OBJ found. Download the model files, not a sliced print.')
    const choice = selected[trail.length]
    if (models.length > 1 && !choice) return { choices: models.map((e) => e.name), trail }
    const entry = choice ? models.find((e) => e.name === choice) : models[0]
    if (!entry) throw Error('Choose a model in this ZIP.')
    trail.push(entry.name)
    name = entry.name
    data = await entry.read(maxFile)
  }
}

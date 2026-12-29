import type { ImportedObject, ImportedPart } from './types'

type MeshData = {
  vertices: Float64Array
  vertexCount: number
  indices: Uint32Array
  triangleCount: number
  properties?: Int32Array
  trianglePids: Map<number, string>
}
type Xml = {
  name: string
  attrs: Record<string, string>
  children: Xml[]
  text: string
  meshData?: MeshData
  meshDataBuilder?: MeshBuilder
}
type Mat = [number, number, number, number, number, number, number, number, number, number, number, number]
type V3 = [number, number, number]
type ModelDoc = {
  path: string
  root: Xml
  unit: number
  objects: Map<string, Xml>
  resources: Map<string, string[]>
}
const identity: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
const MAX_XML = 128 * 1024 * 1024
const MAX_TRIANGLES = 1_000_000
const MAX_DEPTH = 32
const MAX_COMPONENTS = 20_000

function fail(message: string): never {
  throw new Error(`Cannot read 3MF: ${message}`)
}
function local(name: string) {
  return name.slice(name.lastIndexOf(':') + 1).toLowerCase()
}
function child(node: Xml | undefined, name: string) {
  return node?.children.find((x) => local(x.name) === name)
}
function children(node: Xml | undefined, name: string) {
  return node?.children.filter((x) => local(x.name) === name) ?? []
}
function attr(node: Xml, key: string) {
  const wanted = key.toLowerCase()
  return node.attrs[wanted] ?? Object.entries(node.attrs).find(([k]) => local(k) === wanted)?.[1]
}

function decodeXml(s: string): string {
  const unsupported = /&(?!(?:#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);)[^\s;]+;/i.exec(s)
  if (unsupported) fail(`unsupported XML entity ${unsupported[0]}`)
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity: string) => {
    const e = entity.toLowerCase()
    if (e === 'amp') return '&'
    if (e === 'lt') return '<'
    if (e === 'gt') return '>'
    if (e === 'quot') return '"'
    if (e === 'apos') return "'"
    const n = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    if (!Number.isInteger(n) || n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff))
      fail('invalid XML character reference')
    return String.fromCodePoint(n)
  })
}

class GrowFloat64 {
  data = new Float64Array(96)
  length = 0
  push(v: number) {
    if (this.length === this.data.length) {
      const next = new Float64Array(this.data.length * 2)
      next.set(this.data)
      this.data = next
    }
    this.data[this.length++] = v
  }
  finish() {
    return this.data.slice(0, this.length)
  }
}
class GrowUint32 {
  data = new Uint32Array(96)
  length = 0
  push(v: number) {
    if (this.length === this.data.length) {
      const next = new Uint32Array(this.data.length * 2)
      next.set(this.data)
      this.data = next
    }
    this.data[this.length++] = v
  }
  finish() {
    return this.data.slice(0, this.length)
  }
}
class GrowInt32 {
  data = new Int32Array(96)
  length = 0
  push(v: number) {
    if (this.length === this.data.length) {
      const next = new Int32Array(this.data.length * 2)
      next.set(this.data)
      this.data = next
    }
    this.data[this.length++] = v
  }
  finish() {
    return this.data.slice(0, this.length)
  }
}
class MeshBuilder {
  vertices = new GrowFloat64()
  indices = new GrowUint32()
  properties: GrowInt32 | undefined
  trianglePids = new Map<number, string>()
  triangleCount = 0
  addVertex(x: number, y: number, z: number) {
    this.vertices.push(x)
    this.vertices.push(y)
    this.vertices.push(z)
  }
  addTriangle(attrs: Record<string, string>) {
    const v = ['v1', 'v2', 'v3'].map((k) => num(attrs[k], 'triangle index'))
    if (v.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffffffff)) fail('triangle index is invalid')
    this.indices.push(v[0])
    this.indices.push(v[1])
    this.indices.push(v[2])
    const p = ['p1', 'p2', 'p3'].map((k) => (attrs[k] === undefined ? -1 : num(attrs[k], 'material index')))
    const pid = attrs['p:pid'] ?? attrs.pid
    if (pid !== undefined || p.some((x) => x >= 0)) {
      if (!this.properties) {
        this.properties = new GrowInt32()
        for (let i = 0; i < this.triangleCount * 3; i++) this.properties.push(-1)
      }
      for (const x of p) {
        if (x !== -1 && (!Number.isInteger(x) || x < 0 || x > 0x7fffffff)) fail('material index is invalid')
        this.properties.push(x)
      }
      if (pid !== undefined) this.trianglePids.set(this.triangleCount, pid)
    } else if (this.properties) {
      this.properties.push(-1)
      this.properties.push(-1)
      this.properties.push(-1)
    }
    this.triangleCount++
  }
  finish(): MeshData {
    return {
      vertices: this.vertices.finish(),
      vertexCount: this.vertices.length / 3,
      indices: this.indices.finish(),
      triangleCount: this.triangleCount,
      properties: this.properties?.finish(),
      trianglePids: this.trianglePids,
    }
  }
}

// A deliberately small non-expanding XML reader. DTDs and declarations other
// than the XML prolog are rejected before tokenization. Limits bound memory and
// recursion even when the expanded ZIP entries are hostile.
function parseXml(bytes: Uint8Array, label: string): Xml {
  if (bytes.byteLength > MAX_XML) fail(`${label} is too large`)
  let s: string
  try {
    s = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return fail(`${label} is not valid UTF-8`)
  }
  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(s)) fail(`${label} contains a forbidden DTD or entity declaration`)
  let triangleMatches = 0
  const triangleScan = /<\s*triangle(?:\s|\/|>)/gi
  while (triangleScan.exec(s))
    if (++triangleMatches > MAX_TRIANGLES) fail(`import exceeds ${MAX_TRIANGLES.toLocaleString()} triangles`)
  const root: Xml = { name: '#document', attrs: {}, children: [], text: '' }
  const stack = [root]
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]*>|[^<]+/g
  let m: RegExpExecArray | null,
    end = 0,
    nodes = 0
  while ((m = token.exec(s))) {
    if (m.index !== end) fail(`${label} has malformed XML`)
    end = token.lastIndex
    const t = m[0]
    if (t.startsWith('<!--') || t.startsWith('<?')) continue
    if (t.startsWith('<![CDATA[')) {
      stack[stack.length - 1].text += t.slice(9, -3)
      continue
    }
    if (t.startsWith('</')) {
      const close = t.slice(2, -1).trim()
      if (stack.length < 2 || stack[stack.length - 1].name !== close) fail(`${label} has mismatched XML tags`)
      stack.pop()
      continue
    }
    if (t.startsWith('<!')) fail(`${label} contains unsupported XML declarations`)
    if (t.startsWith('<')) {
      const self = /\/\s*>$/.test(t)
      const body = t.slice(1, self ? t.lastIndexOf('/') : -1).trim()
      const tagMatch = /^([^\s/>]+)/.exec(body)
      if (!tagMatch) fail(`${label} has an invalid tag`)
      const name = tagMatch[1]
      const attrs = parseAttrs(body.slice(name.length), label)
      const parent = stack[stack.length - 1]
      const grandparent = stack[stack.length - 2]
      if (
        self &&
        local(name) === 'vertex' &&
        local(parent.name) === 'vertices' &&
        local(grandparent?.name ?? '') === 'mesh'
      ) {
        const mesh = (grandparent.meshDataBuilder ??= new MeshBuilder())
        mesh.addVertex(num(attrs.x, 'vertex x'), num(attrs.y, 'vertex y'), num(attrs.z, 'vertex z'))
        continue
      }
      if (
        self &&
        local(name) === 'triangle' &&
        local(parent.name) === 'triangles' &&
        local(grandparent?.name ?? '') === 'mesh'
      ) {
        const mesh = (grandparent.meshDataBuilder ??= new MeshBuilder())
        mesh.addTriangle(attrs)
        continue
      }
      if ((local(name) === 'vertex' || local(name) === 'triangle') && !self)
        fail(`${label} has a non-empty mesh leaf element`)
      const node: Xml = { name, attrs, children: [], text: '' }
      if (local(name) === 'mesh') node.meshData = undefined
      stack[stack.length - 1].children.push(node)
      if (++nodes > 1_500_000) fail(`${label} contains too many XML nodes`)
      if (!self) {
        if (stack.length >= 96) fail(`${label} XML nesting is too deep`)
        stack.push(node)
      }
    } else stack[stack.length - 1].text += decodeXml(t)
  }
  if (end !== s.length || stack.length !== 1 || root.children.length !== 1) fail(`${label} is incomplete XML`)
  const finalize = (node: Xml) => {
    const builder = node.meshDataBuilder
    if (builder) node.meshData = builder.finish()
    for (const c of node.children) finalize(c)
    delete node.meshDataBuilder
  }
  finalize(root.children[0])
  return root.children[0]
}

function parseAttrs(rest: string, label: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const re = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy
  let at = 0
  while (at < rest.length) {
    while (/\s/.test(rest[at] ?? '')) at++
    if (at >= rest.length) break
    re.lastIndex = at
    const a = re.exec(rest)
    if (!a) fail(`${label} has a malformed attribute`)
    const key = a[1].toLowerCase()
    if (key in attrs) fail(`${label} repeats an attribute`)
    attrs[key] = decodeXml(a[2] ?? a[3] ?? '')
    at = re.lastIndex
  }
  return attrs
}

function num(v: string | undefined, label: string): number {
  const n = v === undefined ? NaN : Number(v)
  if (!Number.isFinite(n) || Math.abs(n) > 1e9) fail(`${label} is not a finite supported number`)
  return n
}
function id(node: Xml) {
  const v = attr(node, 'id')
  if (!v) fail('a resource has no id')
  return v
}
function unitFactor(root: Xml) {
  const units: Record<string, number> = {
    millimeter: 1,
    micron: 0.001,
    centimeter: 10,
    inch: 25.4,
    foot: 304.8,
    meter: 1000,
  }
  const unit = (attr(root, 'unit') ?? 'millimeter').toLowerCase()
  if (!(unit in units)) fail(`unsupported unit ${unit}`)
  return units[unit]
}
function matrix(s: string | undefined, unit: number): Mat {
  if (!s) return [...identity]
  const n = s
    .trim()
    .split(/\s+/)
    .map((x) => num(x, 'transform'))
  if (n.length !== 12) fail('a transform must contain 12 numbers')
  // 3MF writes the three basis columns first, then translation (tx,ty,tz).
  // Convert to our internal row-major affine matrix before composition.
  return [n[0], n[3], n[6], n[9] * unit, n[1], n[4], n[7], n[10] * unit, n[2], n[5], n[8], n[11] * unit]
}
function mul(a: Mat, b: Mat): Mat {
  const out = new Array<number>(12).fill(0) as Mat
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c]
  for (let r = 0; r < 3; r++)
    out[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3]
  return out
}
function apply(m: Mat, p: V3): V3 {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ]
}
function color(s: string | undefined) {
  if (!s) return '#B8BEC7'
  const v = s.trim().toUpperCase()
  if (/^#[0-9A-F]{6}$/.test(v)) return v
  if (/^#[0-9A-F]{8}$/.test(v)) return v.slice(0, 7)
  fail(`unsupported color ${s}`)
}
function safePath(from: string, to: string) {
  if (to.includes('\\') || /^[a-z]+:/i.test(to)) fail('external model path is not allowed')
  const raw = to.startsWith('/') ? to.slice(1) : `${from.slice(0, from.lastIndexOf('/') + 1)}${to}`
  const parts: string[] = []
  for (const p of raw.split('/')) {
    if (!p || p === '.') continue
    if (p === '..') {
      if (!parts.length) fail('model path escapes archive')
      parts.pop()
    } else parts.push(p)
  }
  return parts.join('/')
}
function metadata(node: Xml | undefined) {
  const out: Record<string, string> = {}
  for (const m of children(node, 'metadata')) {
    const k = (attr(m, 'name') ?? attr(m, 'key') ?? '').toLowerCase()
    if (k) out[k] = attr(m, 'value') ?? m.text.trim()
  }
  return out
}

export function read3mf(entries: Record<string, Uint8Array>): ImportedObject[] {
  const keys = Object.keys(entries)
  if (!keys.length || keys.length > 4096) fail('archive has no entries or too many entries')
  let totalBytes = 0
  const byPath = new Map<string, string>()
  for (const key of keys) {
    if (key.startsWith('/') || key.includes('\\') || key.split('/').includes('..'))
      fail('unsafe archive entry path')
    const norm = key.replace(/^\.\//, '').toLowerCase()
    if (byPath.has(norm)) fail('archive contains colliding entry paths')
    byPath.set(norm, key)
    totalBytes += entries[key].byteLength
    if (totalBytes > 128 * 1024 * 1024) fail('expanded archive is too large')
  }
  const findEntry = (path: string) => {
    const actual = byPath.get(path.toLowerCase())
    return actual ? entries[actual] : undefined
  }
  const modelPaths = keys
    .filter((x) => x.toLowerCase().endsWith('.model'))
    .sort((a, b) =>
      a.toLowerCase() === '3d/3dmodel.model'
        ? -1
        : b.toLowerCase() === '3d/3dmodel.model'
          ? 1
          : a.localeCompare(b),
    )
  if (!modelPaths.length) fail('archive has no 3D model resource')
  const docs = new Map<string, ModelDoc>()
  for (const path of modelPaths) {
    const root = parseXml(entries[path], path)
    const resources = child(root, 'resources')
    const objects = new Map(children(resources, 'object').map((o) => [id(o), o]))
    const props = new Map<string, string[]>()
    for (const group of [...children(resources, 'basematerials'), ...children(resources, 'colorgroup')]) {
      const vals = group.children
        .filter((x) => ['base', 'color'].includes(local(x.name)))
        .map((x) => color(attr(x, 'displaycolor') ?? attr(x, 'color')))
      props.set(id(group), vals)
    }
    docs.set(path.toLowerCase(), { path, root, unit: unitFactor(root), objects, resources: props })
  }
  const warnings = new Set<string>()
  const settingsBytes = findEntry('Metadata/model_settings.config')
  const settingMap = new Map<string, Record<string, string>>()
  const partSettingMap = new Map<string, Map<string, Record<string, string>>>()
  const modifierChildren = new Map<string, Set<string>>()
  let plateName: string | undefined
  if (settingsBytes) {
    const cfg = parseXml(settingsBytes, 'model_settings.config')
    for (const o of children(cfg, 'object')) {
      const key = attr(o, 'id')
      if (!key) continue
      const vals: Record<string, string> = {}
      for (const m of children(o, 'metadata')) {
        const k = (attr(m, 'key') ?? attr(m, 'name') ?? '').toLowerCase()
        if (k) vals[k] = attr(m, 'value') ?? m.text.trim()
      }
      const volumeIds = new Set<string>()
      const partSettings = new Map<string, Record<string, string>>()
      const collectVolumes = (node: Xml) => {
        if (local(node.name) === 'part' || local(node.name) === 'volume') {
          const subtype = (
            attr(node, 'subtype') ??
            attr(node, 'type') ??
            metadata(node)['subtype'] ??
            ''
          ).toLowerCase()
          const volumeId = attr(node, 'id')
          if (volumeId) partSettings.set(volumeId, metadata(node))
          if (/negative/.test(subtype)) fail('negative-volume parts are unsupported and were not imported')
          if (/modifier/.test(subtype) && volumeId) volumeIds.add(volumeId)
        }
        for (const c of node.children) collectVolumes(c)
      }
      collectVolumes(o)
      if (volumeIds.size) modifierChildren.set(key, volumeIds)
      if (partSettings.size) partSettingMap.set(key, partSettings)
      if (children(o, 'part').length)
        warnings.add('Per-triangle paint and slicer part settings may not be preserved.')
      settingMap.set(key, vals)
    }
    const p = children(cfg, 'plate')[0]
    const pm = metadata(p)
    plateName = pm['name'] ?? pm['plate_name']
  }
  const projectBytes = findEntry('Metadata/project_settings.config')
  const filament: string[] = []
  if (projectBytes) {
    try {
      const project = JSON.parse(new TextDecoder().decode(projectBytes)) as Record<string, unknown>
      const c = project.filament_colour ?? project.filament_color
      if (Array.isArray(c)) for (const x of c) filament.push(color(String(x)))
      warnings.add(
        'Slicer and printer settings are not imported; review the original project before printing.',
      )
    } catch (e) {
      if (String(e).includes('Cannot read 3MF')) throw e
      warnings.add('Slicer project settings could not be interpreted and were omitted.')
    }
  }
  const buildDoc = docs.get(modelPaths[0].toLowerCase())!
  const projectName = metadata(buildDoc.root)['title'] ?? metadata(buildDoc.root)['name']
  const build = child(buildDoc.root, 'build')
  const items = children(build, 'item')
  if (!items.length) fail('model has no build items')
  const out: ImportedObject[] = []
  let triCount = 0,
    componentCount = 0
  for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
    const item = items[itemIndex]
    const itemId = attr(item, 'objectid')
    if (!itemId) fail('a build item has no object id')
    if (attr(item, 'printable') === '0') continue
    const itemTransform = matrix(attr(item, 'transform'), buildDoc.unit)
    const parts: ImportedPart[] = []
    const seen = new Set<string>()
    let foundName = '',
      foundPlate: string | undefined
    function resolve(
      doc: ModelDoc,
      objectId: string,
      transform: Mat,
      depth: number,
      inheritedColor?: string,
    ) {
      if (depth > MAX_DEPTH) fail('component nesting is too deep')
      const cycleKey = `${doc.path.toLowerCase()}#${objectId}`
      if (seen.has(cycleKey)) fail('component cycle detected')
      const obj = doc.objects.get(objectId)
      if (!obj) fail(`object ${objectId} is missing`)
      seen.add(cycleKey)
      const sm = settingMap.get(objectId) ?? {}
      foundName ||= attr(obj, 'name') ?? sm.name ?? projectName ?? `Object ${itemIndex + 1}`
      foundPlate ||= attr(item, 'plate') ?? metadata(item)['plate_name'] ?? plateName
      const objectType = (attr(obj, 'type') ?? 'model').toLowerCase()
      if (objectType === 'support' || objectType === 'surface') fail(`${objectType} objects are unsupported`)
      if (/negative/i.test(sm.type ?? sm.subtype ?? '')) fail('negative-volume objects are unsupported')
      if (/modifier/i.test(sm.type ?? sm.subtype ?? '')) {
        warnings.add('A modifier mesh was omitted and was not added as a solid.')
        seen.delete(cycleKey)
        return
      }
      if (modifierChildren.get(objectId)?.has(objectId)) {
        warnings.add('A modifier volume was omitted and was not added as a solid.')
        seen.delete(cycleKey)
        return
      }
      const comps = child(obj, 'components')
      if (comps) {
        for (const c of children(comps, 'component')) {
          if (++componentCount > MAX_COMPONENTS) fail('archive contains too many components')
          const childId = attr(c, 'objectid') ?? fail('component has no object id')
          if (modifierChildren.get(objectId)?.has(childId)) {
            warnings.add('A modifier volume was omitted and was not added as a solid.')
            continue
          }
          const targetPath = attr(c, 'path') ? safePath(doc.path, attr(c, 'path')!) : doc.path
          const targetDoc = docs.get(targetPath.toLowerCase())
          if (!targetDoc) fail(`component model ${targetPath} is missing`)
          const partSettings = partSettingMap.get(objectId)?.get(childId)
          const partExtruder = Number(partSettings?.extruder ?? '')
          const partColor =
            Number.isInteger(partExtruder) && partExtruder > 0 ? filament[partExtruder - 1] : inheritedColor
          resolve(
            targetDoc,
            childId,
            mul(transform, matrix(attr(c, 'transform'), doc.unit)),
            depth + 1,
            partColor,
          )
        }
      } else {
        const mesh = child(obj, 'mesh')
        if (!mesh) fail(`object ${objectId} has no mesh or components`)
        const data = mesh.meshData
        if (!data || !data.vertexCount || !data.triangleCount) fail(`object ${objectId} has an empty mesh`)
        triCount += data.triangleCount
        if (triCount > MAX_TRIANGLES) fail(`import exceeds ${MAX_TRIANGLES.toLocaleString()} triangles`)
        const objectPid = attr(obj, 'pid')
        const objectPindex = attr(obj, 'pindex')
        const extruder = Number(sm.extruder ?? '')
        const settingColor =
          inheritedColor ?? (Number.isInteger(extruder) && extruder > 0 ? filament[extruder - 1] : undefined)
        const objectPalette = objectPid ? doc.resources.get(objectPid) : undefined
        if (objectPid && !objectPalette)
          fail(`object ${objectId} refers to missing material group ${objectPid}`)
        const defaultIndex = objectPindex === undefined ? 0 : num(objectPindex, 'material index')
        if (
          !Number.isInteger(defaultIndex) ||
          defaultIndex < 0 ||
          (objectPalette && defaultIndex >= objectPalette.length)
        )
          fail(`object ${objectId} has an invalid material index`)
        const fallbackColor = settingColor ?? objectPalette?.[defaultIndex] ?? '#B8BEC7'
        const colors = new Map<string, number>()
        let mixedVertexPaint = false
        const getTriangleColor = (triangleIndex: number) => {
          const pid = data.trianglePids.get(triangleIndex) ?? objectPid
          const palette = pid ? doc.resources.get(pid) : undefined
          if (pid && !palette) fail(`object ${objectId} refers to missing material group ${pid}`)
          const props = data.properties
          if (!palette || !props) return fallbackColor
          const picked = [0, 1, 2].map((corner) => {
            const index = props[triangleIndex * 3 + corner]
            // 3MF Core, triangle properties: a lone p1 colors the entire triangle.
            const propertyIndex =
              index >= 0 ? index : props[triangleIndex * 3] >= 0 ? props[triangleIndex * 3] : defaultIndex
            if (!Number.isInteger(propertyIndex) || propertyIndex < 0 || propertyIndex >= palette.length)
              fail(`object ${objectId} has an invalid material index`)
            return palette[propertyIndex]
          })
          const counts = new Map<string, number>()
          for (const c of picked) counts.set(c, (counts.get(c) ?? 0) + 1)
          if (counts.size > 1) mixedVertexPaint = true
          const high = Math.max(...counts.values())
          return picked.find((c) => counts.get(c) === high) ?? fallbackColor
        }
        let painted = false
        for (let t = 0; t < data.triangleCount; t++) {
          const c = color(getTriangleColor(t))
          colors.set(c, (colors.get(c) ?? 0) + 1)
          if (c !== fallbackColor) painted = true
        }
        const chosenColor =
          [...colors.entries()].sort(
            (a, b) =>
              b[1] - a[1] ||
              (a[0] === fallbackColor ? -1 : b[0] === fallbackColor ? 1 : a[0].localeCompare(b[0])),
          )[0]?.[0] ?? fallbackColor
        if (colors.size > 1 || painted || mixedVertexPaint)
          warnings.add(
            'Painted multicolor surfaces were simplified to their dominant color so each imported mesh stays closed.',
          )

        const positions = new Float32Array(data.vertexCount * 3)
        for (let v = 0; v < data.vertexCount; v++) {
          const p = apply(transform, [
            data.vertices[v * 3] * doc.unit,
            data.vertices[v * 3 + 1] * doc.unit,
            data.vertices[v * 3 + 2] * doc.unit,
          ])
          positions[v * 3] = p[0]
          positions[v * 3 + 1] = p[1]
          positions[v * 3 + 2] = p[2]
        }
        const indices = data.indices.slice()
        const a = transform[0],
          b = transform[1],
          c0 = transform[2],
          d = transform[4],
          e = transform[5],
          f = transform[6],
          g = transform[8],
          h = transform[9],
          i = transform[10]
        const det = a * (e * i - f * h) - b * (d * i - f * g) + c0 * (d * h - e * g)
        if (Math.abs(det) < 1e-12) fail(`object ${objectId} has a collapsed transform`)
        if (det < 0)
          for (let j = 0; j < indices.length; j += 3)
            [indices[j + 1], indices[j + 2]] = [indices[j + 2], indices[j + 1]]
        parts.push({ name: attr(obj, 'name') ?? foundName, color: chosenColor, positions, indices })
      }
      seen.delete(cycleKey)
    }
    resolve(buildDoc, itemId, itemTransform, 0)
    if (parts.length)
      out.push({
        name: foundName || projectName || `Object ${itemIndex + 1}`,
        plate: foundPlate,
        parts,
        warnings: [...warnings],
      })
  }
  if (!out.length) fail('no printable build items were found')
  const projectWarnings = projectBytes
    ? []
    : ['Project filament colors were unavailable; colors come from model materials or the neutral default.']
  for (const o of out) o.warnings = [...new Set([...o.warnings, ...projectWarnings])]
  return out
}

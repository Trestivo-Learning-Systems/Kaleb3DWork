import { describe, expect, it } from 'vitest'
import { read3mf } from '../src/remix/read3mf'
import { editMesh } from '../src/remix/mesh'

const bytes = (s: string) => new TextEncoder().encode(s)
function model(xml: string, extras: Record<string, string> = {}) {
  const entries: Record<string, Uint8Array> = { '3D/3dmodel.model': bytes(xml) }
  for (const [k, v] of Object.entries(extras)) entries[k] = bytes(v)
  return entries
}
const triObject = (id = 1, name = 'triangle') =>
  `<object id="${id}" name="${name}"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>`

describe('read3mf', () => {
  it('reads units, transforms, winding and materials while keeping painted shells closed', async () => {
    const xml = `<model unit="inch"><resources><basematerials id="9"><base name="blue" displaycolor="#1020D0FF"/><base name="orange" displaycolor="#F08020"/></basematerials><object id="1" name="Color tetrahedron" pid="9" pindex="0"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/><vertex x="0" y="0" z="1"/></vertices><triangles><triangle v1="0" v2="2" v3="1" p1="0" p2="0" p3="0"/><triangle v1="0" v2="1" v3="3" p1="0" p2="0" p3="0"/><triangle v1="1" v2="2" v3="3" p1="0" p2="0" p3="0"/><triangle v1="2" v2="0" v3="3" p1="1" p2="1" p3="1"/></triangles></mesh></object></resources><build><item objectid="1" transform="-1 0 0 0 1 0 0 0 1 1 2 3"/></build></model>`
    const [o] = read3mf(model(xml))
    expect(o.name).toBe('Color tetrahedron')
    expect(o.parts).toHaveLength(1)
    expect(o.parts[0].color).toBe('#1020D0')
    expect(o.parts[0].positions).toHaveLength(12)
    expect(o.parts[0].indices).toHaveLength(12)
    expect(o.warnings.some((w) => /dominant color/i.test(w))).toBe(true)
    const blue = o.parts.find((p) => p.color === '#1020D0')!
    const x = [...blue.positions].filter((_, i) => i % 3 === 0)
    expect(Math.min(...x)).toBeCloseTo(0, 4)
    expect(Math.max(...x)).toBeCloseTo(25.4, 4)
    expect([...blue.indices.slice(0, 3)]).toEqual([0, 1, 2])
    const edited = await editMesh(o, {
      name: 'Painted tetra',
      size: 25.4,
      stretch: [1, 1, 1],
      turns: [0, 0, 0],
      mirror: false,
      colors: [blue.color],
      bottomCut: 0,
      base: 0,
    })
    expect(edited.stlSolid).toBeDefined()
  })

  it('resolves a nested submodel path and composes component and build transforms', () => {
    const main = `<model unit="millimeter"><resources><object id="7" name="assembly"><components><component objectid="3" path="/3D/Objects/child.model" transform="1 0 0 0 1 0 0 0 1 2 0 0"/></components></object></resources><build><item objectid="7" transform="1 0 0 0 1 0 0 0 1 5 0 0"/></build></model>`
    const childXml = `<model unit="micron"><resources>${triObject(3, 'subpart')}</resources><build/></model>`
    const [o] = read3mf(model(main, { '3D/Objects/child.model': childXml }))
    expect(o.parts).toHaveLength(1)
    const xs = [...o.parts[0].positions].filter((_, i) => i % 3 === 0).sort((a, b) => a - b)
    expect(xs[0]).toBeCloseTo(7, 5)
    expect(xs[1]).toBeCloseTo(7, 5)
    expect(xs[2]).toBeCloseTo(7.001, 5)
    expect(o.name).toBe('assembly')
  })

  it('keeps separate build items as separate imported objects', () => {
    const xml = `<model><resources>${triObject(1, 'one')}${triObject(2, 'two')}</resources><build><item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></build></model>`
    const objects = read3mf(model(xml))
    expect(objects.map((o) => o.name)).toEqual(['one', 'two'])
    expect(objects).toHaveLength(2)
    expect(objects[1].parts[0].positions[0]).toBeCloseTo(10)
  })

  it('uses project filament color for configured extruder and reports lost settings', () => {
    const xml = `<model><resources>${triObject()}</resources><build><item objectid="1"/></build></model>`
    const settings = `<config><object id="1"><metadata key="name" value="Part from settings"/><metadata key="extruder" value="2"/><part id="5" subtype="normal_part"/></object><plate><metadata key="name" value="Plate A"/></plate></config>`
    const project = JSON.stringify({ filament_colour: ['#111111FF', '#34AB56FF'], layer_height: '0.2' })
    const [o] = read3mf(
      model(xml, { 'Metadata/model_settings.config': settings, 'Metadata/project_settings.config': project }),
    )
    expect(o.parts[0].color).toBe('#34AB56')
    expect(o.plate).toBe('Plate A')
    expect(o.warnings.some((x) => /settings/i.test(x))).toBe(true)
  })

  it('applies per-component extruder colors from model settings', () => {
    const xml = `<model><resources><object id="7"><components><component objectid="3"/></components></object>${triObject(3)}</resources><build><item objectid="7"/></build></model>`
    const settings = `<config><object id="7"><part id="3" subtype="normal_part"><metadata key="extruder" value="2"/></part></object></config>`
    const project = JSON.stringify({ filament_colour: ['#111111FF', '#22CC88FF'] })
    const [o] = read3mf(
      model(xml, { 'Metadata/model_settings.config': settings, 'Metadata/project_settings.config': project }),
    )
    expect(o.parts[0].color).toBe('#22CC88')
  })

  it('omits modifier volumes while retaining neighboring solid components', () => {
    const xml = `<model><resources><object id="7" name="assembly"><components><component objectid="3"/><component objectid="4"/></components></object>${triObject(3, 'modifier')}${triObject(4, 'solid')}</resources><build><item objectid="7"/></build></model>`
    const settings = `<config><object id="7"><part id="3" subtype="modifier_part"/><part id="4" subtype="normal_part"/></object></config>`
    const [o] = read3mf(model(xml, { 'Metadata/model_settings.config': settings }))
    expect(o.parts).toHaveLength(1)
    expect(o.parts[0].positions).toHaveLength(9)
    expect(o.warnings.some((w) => /modifier volume was omitted/i.test(w))).toBe(true)
  })

  it('rejects negative volumes, external model paths, DTDs and malformed transforms', () => {
    const negative = `<config><object id="1"><volume id="2" type="negative_volume"/></object></config>`
    const plain = `<model><resources>${triObject()}</resources><build><item objectid="1"/></build></model>`
    expect(() => read3mf(model(plain, { 'Metadata/model_settings.config': negative }))).toThrow(
      /negative-volume/i,
    )
    const external = `<model><resources><object id="7"><components><component objectid="3" path="../../outside.model"/></components></object></resources><build><item objectid="7"/></build></model>`
    expect(() => read3mf(model(external))).toThrow(/escapes archive/i)
    expect(() => read3mf(model(`<!DOCTYPE model [<!ENTITY x "boom">]>${plain}`))).toThrow(/DTD or entity/i)
    const malformed = plain.replace('<item objectid="1"/>', '<item objectid="1" transform="1 2 3"/>')
    expect(() => read3mf(model(malformed))).toThrow(/12 numbers/i)
  })

  it('supports one million triangles without duplicating the source vertices', () => {
    const repeated = '<triangle v1="0" v2="1" v3="2"/>'.repeat(1_000_000)
    const xml = `<model><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles>${repeated}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`
    const [o] = read3mf(model(xml))
    expect(o.parts[0].indices).toHaveLength(3_000_000)
    expect(o.parts[0].positions).toHaveLength(9)
  }, 30000)

  it('rejects imports beyond the one-million-triangle bound before expanding face nodes', () => {
    const repeated = '<triangle v1="0" v2="1" v3="2"/>'.repeat(1_000_001)
    const xml = `<model><resources><object id="1"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles>${repeated}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`
    expect(() => read3mf(model(xml))).toThrow(/1,000,000 triangles/i)
  }, 30000)
})

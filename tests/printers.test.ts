import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { checkSize, parseProfiles, problem, spoolKey, stock, type Printer } from '../src/print/profiles'
import { nozzleAdvice } from '../src/print/nozzle'
import { printerProject } from '../src/ad5x'
import { buildModel, defaultDesign } from '../src/geometry'
import { read3mf } from '../src/remix/read3mf'

const sample: Printer = {
  ...stock,
  id: 'printer-7f557b1a-8040-41e7-995d-093f7ab3b10c',
  name: 'Craft room',
  slicer: 'other',
  width: 200,
  depth: 160,
  height: 90,
  nozzle: 0.6,
  slots: 1,
}
describe('Saved printers', () => {
  it('keeps existing AD5X installations and the old spool key', () => {
    expect(parseProfiles(null)).toEqual({ current: 'ad5x', custom: [] })
    expect(stock.nozzle).toBe(0.4)
    expect(spoolKey(stock)).toBe('kaleb3d.ad5x.spools.v1')
    expect(spoolKey(sample)).not.toBe(spoolKey(stock))
  })
  it('round-trips only the physical profile, never macros or paths', () => {
    const raw = JSON.stringify({
      current: sample.id,
      custom: [{ ...sample, machine_start_gcode: 'test', path: 'test' }],
    })
    expect(parseProfiles(raw)).toEqual({ current: sample.id, custom: [sample] })
  })
  it.each([
    { width: -1 },
    { height: NaN },
    { depth: 2001 },
    { nozzle: 0 },
    { nozzle: 2.01 },
    { slots: 0 },
    { slots: 1.1 },
    { slots: 17 },
    { name: '  ' },
    { name: ' ad5X ' },
    { id: 'ad5x' },
    { id: '../folder' },
    { shape: 'circle' as const },
  ])('rejects invalid %o', (change) => {
    expect(problem({ ...sample, ...change }, [])).toBeTruthy()
  })
  it('rejects duplicate, dangling and damaged states before saving', () => {
    for (const data of [
      { current: 'missing', custom: [] },
      { current: sample.id, custom: [sample, sample] },
      { current: sample.id, custom: [sample, { ...sample, name: 'Two' }] },
      {},
    ])
      expect(() => parseProfiles(JSON.stringify(data))).toThrow()
    expect(() => parseProfiles('[')).toThrow()
  })
  it('checks all three axes and provides a size hint', () => {
    expect(checkSize(sample, [200, 160, 90]).fits).toBe(true)
    expect(checkSize(sample, [250, 155, 89]).message).toMatch(/wide.*80%/)
    expect(checkSize(sample, [199, 200, 89]).message).toMatch(/deep.*80%/)
    expect(checkSize(sample, [199, 155, 180]).message).toMatch(/tall.*50%/)
    expect(checkSize(sample, [100, 20, NaN]).fits).toBe(false)
  })
  it('checks the footprint diagonal on round plates', () => {
    const circle = { ...sample, shape: 'circle' as const, depth: 200 }
    expect(checkSize(circle, [120, 160, 20]).fits).toBe(true)
    expect(checkSize(circle, [160, 160, 20]).fits).toBe(false)
  })
  it('distinguishes fine, stock and larger nozzles and handles other diameters', () => {
    expect(nozzleAdvice(0.2)).toMatch(/printer that supports 0.2 mm.*0.4 mm wide/)
    expect(nozzleAdvice(0.25)).toContain('0.5 mm wide')
    expect(nozzleAdvice(stock.nozzle)).toContain('0.20 mm layers')
    expect(nozzleAdvice(0.6)).toContain('1.2 mm wide')
    expect(nozzleAdvice(0.8)).toContain('nozzle actually installed')
  })
  it('exports portable geometry for both slicer choices and protects the built-in preset', async () => {
    const model = await buildModel(defaultDesign('robot'))
    for (const slicer of ['other', 'flash'] as const)
      for (const single of [true, false]) {
        const files = unzipSync(printerProject(model, { ...sample, slicer }, single))
        expect(Object.keys(files).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels'])
        const xml = strFromU8(files['3D/3dmodel.model'])
        expect(xml).not.toMatch(/AD5X|gcode|Flashforge|Craft room/)
        expect(xml.match(/displaycolor=/g)!.length).toBe(
          single ? 1 : new Set(model.parts.map((p) => p.color)).size,
        )
        const [reopened] = read3mf(files)
        expect(new Set(reopened.parts.map((p) => p.color)).size).toBe(
          single ? 1 : new Set(model.parts.map((p) => p.color)).size,
        )
      }
    for (const nozzle of [0.2, 0.25, 0.6]) {
      expect(
        unzipSync(printerProject(model, { ...stock, nozzle }))['Metadata/project_settings.config'],
      ).toBeUndefined()
    }
    const [legacy] = read3mf(unzipSync(printerProject(model, stock)))
    expect(new Set(legacy.parts.map((p) => p.color)).size).toBe(new Set(model.parts.map((p) => p.color)).size)
    expect(strFromU8(unzipSync(printerProject(model, stock))['Metadata/project_settings.config'])).toContain(
      'Flashforge AD5X',
    )
  })
})

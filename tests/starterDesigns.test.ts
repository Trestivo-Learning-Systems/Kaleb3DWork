import { describe, expect, it } from 'vitest'
import { starterDesigns } from '../src/sculpt/starterDesigns'
import { buildModel, export3mf, exportStl } from '../src/geometry'
import { validateForm } from '../src/geometry/sculpt'
import { unzipSync } from 'fflate'
import { measureMesh } from '../src/analysis'
import { read3mf } from '../src/remix/read3mf'

describe('editable sculpt starter designs', () => {
  it('offers distinct, bounded, four-color starter recipes', () => {
    expect(starterDesigns.length).toBeGreaterThanOrEqual(3)
    expect(new Set(starterDesigns.map((d) => d.name)).size).toBe(starterDesigns.length)
    for (const design of starterDesigns) {
      expect(design.kind).toBe('custom')
      expect(design.sculpt?.forms.length).toBeGreaterThan(12)
      expect(design.sculpt?.forms.length).toBeLessThanOrEqual(32)
      expect(design.sculpt?.palette).toHaveLength(4)
      for (const f of design.sculpt!.forms) validateForm(f)
    }
  })

  it('builds each recipe as a single printable solid with valid STL and 3MF', async () => {
    for (const design of starterDesigns) {
      const model = await buildModel(design)
      expect(model.dimensions.every((n) => Number.isFinite(n) && n > 0)).toBe(true)
      expect(model.dimensions.every((n) => n <= design.size + 0.05)).toBe(true)
      expect(model.parts.length).toBe(4)
      const stats = measureMesh(model)
      expect(stats.tiny).toBe(false)
      expect(stats.footprint).toBeGreaterThan(500)
      expect(stats.balance?.margin).toBeGreaterThan(5)
      expect(exportStl(model).byteLength).toBeGreaterThan(84)
      const archive = export3mf(model, true)
      expect(archive.byteLength).toBeGreaterThan(1000)
      const imported = read3mf(unzipSync(archive))
      expect(imported.length).toBeGreaterThan(0)
      expect(imported[0].parts.length).toBeGreaterThanOrEqual(2)
    }
  }, 120_000)
})

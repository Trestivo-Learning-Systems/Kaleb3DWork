import { describe, expect, it } from 'vitest'
import type { Design, XYZ } from '../src/contracts'
import { buildModel, exportStl, validateStlRoundtrip } from '../src/geometry'
import { photoFitSource, validPhotoFit, type PhotoFit } from '../src/geometry/photoLattice'
import { buildSculpt } from '../src/geometry/sculpt'
import { lastProject, recoverSave, usableProject } from '../src/recovery'

function sculpture(): Design {
  return {
    name: 'Mushroom',
    kind: 'custom',
    size: 24,
    color: '#775555',
    accent: '#eeeeee',
    sculpt: {
      palette: ['#775555', '#eeeeee', '#ffeeee', '#ddaaaa'],
      forms: [
        { shape: 'cylinder', label: 'Stem', center: [0, 0, 6], size: [12, 12, 13], color: 0 },
        { shape: 'ball', label: 'Cap', center: [0, 0, 15], size: [24, 24, 11], color: 1 },
      ],
    },
  }
}

async function fitted() {
  const original = await buildModel(sculpture())
  const photoFit: PhotoFit = {
    source: photoFitSource(original.design),
    frame: original.planFrame!,
    grid: {
      spacing: 10,
      origin: [-40, -40, -40],
      shape: [10, 10, 10],
      fadeMM: 6,
      control: Array.from({ length: 1000 }, (_, i): XYZ => [Math.max(0, (i % 10) - 4) * 0.6, 0, 0]),
    },
  }
  return { original, design: { ...original.design, photoFit }, photoFit }
}

describe('Persisted offline photo calibration', () => {
  it('round-trips a fitted save and reapplies its calibration to the editable two-color model', async () => {
    const { original, design } = await fitted()
    const project = { design, brief: 'Keep the curved cap' }
    const save = { project, id: 'saved-copy', date: 1 }
    const restored = recoverSave(JSON.parse(JSON.stringify(save)))
    expect(restored).toEqual(save)
    const rebuilt = await buildModel(restored!.project.design)
    expect(rebuilt.design.photoFit).toEqual(design.photoFit)
    expect(rebuilt.parts).toHaveLength(2)
    const fittedBytes = exportStl(rebuilt)
    expect(fittedBytes.slice(84)).not.toEqual(exportStl(original).slice(84))
    expect(() => validateStlRoundtrip(fittedBytes)).not.toThrow()
  })

  it('keeps the source signature across resize, heading, labels and paint changes', async () => {
    const { design, photoFit } = await fitted()
    const base = await buildModel(design)
    const resized = structuredClone(design)
    resized.size *= 2
    resized.heading = 1
    resized.name = 'Larger mushroom'
    resized.color = '#446688'
    resized.sculpt!.forms[1].label = 'Hat'
    resized.sculpt!.forms[1].color = 2
    expect(photoFitSource(resized)).toBe(photoFit.source)

    const rebuilt = await buildModel(resized)
    expect(rebuilt.design.photoFit).toEqual(photoFit)
    expect(rebuilt.dimensions[0]).toBeCloseTo(base.dimensions[1] * 2)
    expect(rebuilt.dimensions[1]).toBeCloseTo(base.dimensions[0] * 2)
    expect(rebuilt.dimensions[2]).toBeCloseTo(base.dimensions[2] * 2)
    rebuilt.stlSolid!.computeBoundingBox()
    expect(rebuilt.stlSolid!.boundingBox!.min.z).toBeCloseTo(0)
    expect(() => validateStlRoundtrip(exportStl(rebuilt))).not.toThrow()
  })

  it('invalidates a fit when actual forms change and leaves the saved original intact', async () => {
    const { design } = await fitted()
    const edited = structuredClone(design)
    edited.sculpt!.forms[1].mirrorX = true
    expect(photoFitSource(edited)).not.toBe(photoFitSource(design))
    const newModel = await buildModel(edited)
    const plain = await buildModel({ ...edited, photoFit: undefined })
    expect(newModel.design.photoFit).toBeUndefined()
    expect(exportStl(newModel)).toEqual(exportStl(plain))
    expect(design.photoFit).toBeDefined()
  })

  it.each([
    (fit: PhotoFit) => ({ ...fit, source: 'forged' }),
    (fit: PhotoFit) => ({ ...fit, frame: { ...fit.frame, scale: 1e-12 } }),
    (fit: PhotoFit) => ({ ...fit, grid: { ...fit.grid, control: new Array(1000) } }),
    (fit: PhotoFit) => ({ ...fit, grid: { ...fit.grid, spacing: '10' } }),
    (fit: PhotoFit) => ({ ...fit, grid: { ...fit.grid, shape: [64, 64, 64], control: new Array(262_144) } }),
    (fit: PhotoFit) => ({
      ...fit,
      grid: { ...fit.grid, control: [[NaN, 0, 0], ...fit.grid.control.slice(1)] },
    }),
  ])('recovers the saved sculpture when optional calibration data is invalid', async (tamper) => {
    const { design, photoFit } = await fitted()
    const invalid = tamper(photoFit)
    const project = {
      design: { ...design, photoFit: invalid },
      reference: 'data:image/jpeg;base64,/9j/AAAA',
      brief: 'Keep the cap',
    }
    expect(usableProject(project)).toBe(false)
    expect(validPhotoFit(project.design as Design)).toBeUndefined()
    const restored = lastProject([], JSON.stringify(project))
    expect(restored.damaged).toBe(true)
    expect(restored.draft?.reference).toBe(project.reference)
    expect(restored.draft?.brief).toBe(project.brief)
    expect(restored.draft?.design.photoFit).toBeUndefined()
    expect(project.design.photoFit).toBe(invalid)
  })

  it('builds the original sculpture and drops a well-formed grid that misses the model', async () => {
    const { design, photoFit, original } = await fitted()
    const invalid = { ...photoFit, grid: { ...photoFit.grid, origin: [300, 300, 300] as XYZ } }
    expect(validPhotoFit({ ...design, photoFit: invalid })).toEqual(invalid)
    const model = await buildModel({ ...design, photoFit: invalid })
    expect(model.design.photoFit).toBeUndefined()
    expect(model.warnings).toContain(
      'The photo adjustment failed the mesh checks. I kept the editable shape.',
    )
    expect(exportStl(model)).toEqual(exportStl(original))
  })

  it('allows offline solver receipt metadata on the explicit buildSculpt calibration path', async () => {
    const { original, design, photoFit } = await fitted()
    const grid = { ...photoFit.grid, stl: 'seed hash', scores: [0.8, 0.9] }
    const explicit = await buildSculpt(original.design, { grid, frame: photoFit.frame })
    expect(exportStl(explicit)).not.toEqual(exportStl(original))
    expect(validPhotoFit({ ...design, photoFit: { ...photoFit, grid } })).toBeUndefined()
  })

  it('strips unusable optional photos independently and keeps the valid fit and JPEG', async () => {
    const { design } = await fitted()
    const front = 'data:image/jpeg;base64,/9j/AAAA'
    const project = {
      design,
      otherPhotos: { front, rear: 'data:image/jpeg;base64,not%base64', top: front },
    }
    const recovered = recoverSave({ project, id: 'photo-study', date: 1 })
    expect(recovered?.project.otherPhotos).toEqual({ front })
    expect(recovered?.project.design.photoFit).toEqual(design.photoFit)
    expect(project.otherPhotos).toHaveProperty('top', front)
    const restored = lastProject(
      [],
      JSON.stringify({ design, otherPhotos: { rear: 'https://invalid.test' } }),
    )
    expect(restored.damaged).toBe(true)
    expect(restored.draft?.otherPhotos).toBeUndefined()
  })
})

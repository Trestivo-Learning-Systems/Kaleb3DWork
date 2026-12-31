import { describe, expect, it } from 'vitest'
import type { Design, SculptForm } from '../src/contracts'
import { addPrimitive, repeatRadial, replaceForm } from '../src/sculpt/edit'

const palette: [string, string, string, string] = ['#168978', '#f2a34a', '#274458', '#e7d86f']
const box: SculptForm = {
  shape: 'box',
  label: 'Body',
  color: 0,
  center: [0, 0, 10],
  size: [20, 16, 20],
  rotation: [0, 0, 0],
  round: 2,
}
const design = (forms: SculptForm[] = [box]): Design => ({
  kind: 'custom',
  name: 'Trial',
  size: 50,
  color: palette[0],
  accent: palette[1],
  photoFit: {} as Design['photoFit'],
  sculpt: { forms, palette },
})

describe('precision sculpt edits', () => {
  it('replaces exact dimensions, position, rotation and label atomically, invalidating photo fit', () => {
    const changed = replaceForm(design(), 0, {
      ...box,
      label: 'Front panel',
      center: [2.25, -4, 11.5],
      size: [18, 6, 22],
      rotation: [0, 0, 45],
    })
    expect(changed.sculpt?.forms[0]).toMatchObject({
      label: 'Front panel',
      center: [2.25, -4, 11.5],
      size: [18, 6, 22],
      rotation: [0, 0, 45],
    })
    expect(changed.photoFit).toBeUndefined()
  })

  it('rejects invalid exact values without changing the source draft', () => {
    const before = design()
    expect(() => replaceForm(before, 0, { ...box, size: [20, 0, 20] })).toThrow(/between 1 and 200/)
    expect(() => replaceForm(before, 0, { ...box, center: [201, 0, 0] })).toThrow(/within 200/)
    expect(before.sculpt?.forms[0]).toEqual(box)
  })

  it('edits tube bend and loft ring coordinates and radii while retaining ordering rules', () => {
    const tube: SculptForm = {
      shape: 'tube',
      label: 'Stem',
      color: 1,
      path: [
        [0, 0, 3, 2],
        [0, 0, 15, 1.5],
      ],
    }
    const movedTube = replaceForm(design([tube]), 0, { ...tube, path: [[1.25, 0, 3, 2.5], tube.path[1]] })
    expect((movedTube.sculpt!.forms[0] as Extract<SculptForm, { shape: 'tube' }>).path[0]).toEqual([
      1.25, 0, 3, 2.5,
    ])
    const loft: SculptForm = {
      shape: 'loft',
      label: 'Body',
      color: 0,
      sections: [
        [0, 0, 0, 8, 7],
        [12, 1, 0, 7, 5],
      ],
    }
    expect(() =>
      replaceForm(design([loft]), 0, {
        ...loft,
        sections: [
          [12, 0, 0, 8, 7],
          [12, 1, 0, 7, 5],
        ],
      }),
    ).toThrow(/order/)
    const ring = replaceForm(design([loft]), 0, {
      ...loft,
      sections: [
        [0, 0, 0, 8, 7],
        [12, 1, -2, 7, 5.5],
      ],
    })
    expect((ring.sculpt!.forms[0] as Extract<SculptForm, { shape: 'loft' }>).sections[1]).toEqual([
      12, 1, -2, 7, 5.5,
    ])
    expect(() =>
      replaceForm(
        design([
          {
            ...tube,
            path: Array.from({ length: 9 }, (_, i) => [i, 0, i + 1, 1] as [number, number, number, number]),
          },
        ]),
        0,
        {
          ...tube,
          path: Array.from({ length: 9 }, (_, i) => [i, 0, i + 1, 1] as [number, number, number, number]),
        },
      ),
    ).toThrow(/2 to 8/)
    expect(() =>
      replaceForm(
        design([
          {
            ...loft,
            sections: Array.from(
              { length: 13 },
              (_, i) => [i * 2, 0, 0, 2, 2] as [number, number, number, number, number],
            ),
          },
        ]),
        0,
        {
          ...loft,
          sections: Array.from(
            { length: 13 },
            (_, i) => [i * 2, 0, 0, 2, 2] as [number, number, number, number, number],
          ),
        },
      ),
    ).toThrow(/2 to 12/)
  })

  it('adds new primitives and makes checked radial copies within the form limit', () => {
    const withPart = addPrimitive(design(), 'cylinder')
    expect(withPart.sculpt?.forms).toHaveLength(2)
    const radial = repeatRadial(withPart, 1, 4)
    expect(radial.sculpt?.forms).toHaveLength(5)
    expect(radial.sculpt?.forms.slice(2).map((f) => f.label)).toEqual([
      'New cylinder 2/4',
      'New cylinder 3/4',
      'New cylinder 4/4',
    ])
    expect('photoFit' in radial).toBe(false)
    const rotated = repeatRadial(design([{ ...box, rotation: [0, 0, 170] }]), 0, 4)
    expect(
      rotated.sculpt!.forms.slice(1).map((f) => ('rotation' in f ? f.rotation?.[2] : undefined)),
    ).toEqual([-100, -10, 80])
    expect(() =>
      addPrimitive(design(Array.from({ length: 32 }, (_, i) => ({ ...box, label: `part ${i}` })))),
    ).toThrow(/32 shapes/)
    expect(() =>
      repeatRadial(design(Array.from({ length: 30 }, (_, i) => ({ ...box, label: `part ${i}` }))), 0, 4),
    ).toThrow(/32 shapes/)
  })
})

import { it, describe, expect, vi } from 'vitest'
import demo from '../src/demo.json'
import type { Design } from '../src/contracts'
import { asEditable } from '../src/studio/copy'
import { designs } from '../src/studio/designs'
import { buildModel, exportStl, validateStlRoundtrip } from '../src/geometry'
import { measureMesh } from '../src/analysis'
import { adjustNodes, onSurface, planPoint, tools, type Tool } from '../src/sculpt/insert'
import { matchPart, studioRequest, localChange, changedRecipe } from '../src/studio/coach'
import { reviewSculpt } from '../desktop/ai/refine'
import { models } from '../desktop/ai/models'
import { repeatRadial } from '../src/sculpt/edit'
import { usableProject } from '../src/recovery'

const block = designs[4]
describe('precision placement', () => {
  it('maps quarter turns, ground offset and print scale back into the original source frame', async () => {
    const base = await buildModel(block)
    base.planFrame = { scale: 2, cx: 5, cy: 6, floor: 4 }
    for (const [i, expected] of [
      [8, 11, 11],
      [10, 3, 11],
      [2, 1, 11],
      [0, 9, 11],
    ].entries()) {
      base.design = { ...base.design, heading: i as 0 | 1 | 2 | 3 }
      expect(planPoint(base, [6, 10, 14])).toEqual(expected)
    }
    base.design.photoFit = {} as never
    expect(() => planPoint(base, [1, 2, 3])).toThrow(/fitting/)
  })
  it('preserves all eleven parts of an older AI castle when explicitly converted', async () => {
    const source = demo.castle as Design
    const converted = asEditable(source)
    expect(converted.sculpt!.forms).toHaveLength(source.parts!.length)
    expect(converted.parts).toBeUndefined()
    const next = await buildModel(converted)
    expect(next.dimensions).toEqual((await buildModel(source)).dimensions)
    validateStlRoundtrip(exportStl(next))
    expect(usableProject({ design: converted })).toBe(true)
  })
  it('places every shape on a face and preserves a fused STL', async () => {
    const base = await buildModel(block)
    for (const tool of Object.keys(tools) as Tool[]) {
      const d = onSurface(base, [12, 0, 24], tool)
      expect(d.sculpt?.forms).toHaveLength(2)
      const model = await buildModel(d)
      expect(model.dimensions[2]).toBeGreaterThan(24)
      validateStlRoundtrip(exportStl(model))
      expect(usableProject({ design: d })).toBe(true)
    }
    expect(base.design.sculpt?.forms).toHaveLength(1)
  })
  it('places an even ring of eight studs and adds or removes control points', async () => {
    const m = await buildModel(designs[5])
    const d = onSurface(m, [22, 0, 10], 'cylinder')
    const ring = await buildModel(repeatRadial(d, 1, 8))
    const stats = measureMesh(ring)
    expect(stats.balance?.cx).toBeCloseTo(0, 4)
    expect(stats.balance?.cy).toBeCloseTo(0, 4)
    expect(stats.balance?.margin).toBeGreaterThan(27)
    for (const shape of ['tube', 'loft'] as const) {
      const trial = onSurface(m, [14, 0, 10], shape)
      const next = adjustNodes(trial, 1, 2, true)
      expect(next.joint).toBe(2)
      expect(adjustNodes(next.design, 1, 2, false).design).toEqual(trial)
      expect(await buildModel(next.design)).toHaveProperty('stlSolid')
    }
  })
  it('smooths an actual round base while preserving its diameter and source', async () => {
    const d = designs[5]
    const fast = await buildModel(d),
      fine = await buildModel({ ...d, smoothCurves: true })
    expect(measureMesh(fine).count).toBeGreaterThan(measureMesh(fast).count)
    expect(fine.dimensions).toEqual(fast.dimensions)
    expect(usableProject({ design: { ...d, smoothCurves: 'yes' } })).toBe(false)
  })
})
describe('photo-free design coach', () => {
  it('selects only clear matches and keeps original geometry and palette', () => {
    const d = designs[0],
      forms = d.sculpt!.forms
    expect(matchPart(forms, 'Bigger floppy ears')).toBe(forms.findIndex((f) => f.label === 'Floppy ear'))
    expect(matchPart(forms, 'Change paw')).toBeUndefined()
    expect(matchPart(forms, 'Do anything')).toBeUndefined()
    const old = structuredClone(d)
    expect(changedRecipe(d, localChange(d, 0, 'Wider'))).toBe(true)
    expect(d).toEqual(old)
  })
  it('shares only the six-view sheet, recipe and measurements and rejects unexpected pictures', async () => {
    const model = await buildModel({ ...block, color: '#ffcc00', smoothCurves: true })
    const req = studioRequest(
      { model, stats: measureMesh(model) },
      'Make the block a little taller',
      'data:image/jpeg;base64,/9j/YWJj',
      0.4,
    )
    expect(req.current.sculpt!.palette[0]).toBe('#ffcc00')
    const send = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body))
      expect(body.messages[1].content).toHaveLength(2)
      expect(body.messages[0].content).toContain('only image')
      expect(body.messages[1].content[1].image_url.url).toBe(req.sheet)
      const proposed = { ...block.sculpt!.forms[0], size: [60, 42, 27] }
      const content = JSON.stringify({
        observation: 'One block.',
        change: 'Taller.',
        patch: [{ index: 0, form: proposed }],
        remove: [],
        add: [],
      })
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] })
    })
    const result = await reviewSculpt('test-key', models.subq[0], req, send)
    expect(result.design.smoothCurves).toBe(true)
    expect(result.design.color).toEqual('#ffcc00')
    expect((await buildModel(result.design)).dimensions[2]).toBeCloseTo(25.5, 3)
    await expect(
      reviewSculpt('test-key', models.subq[0], { ...req, front: req.sheet } as never, send),
    ).rejects.toThrow()
    expect(send).toHaveBeenCalledTimes(1)
  })
})

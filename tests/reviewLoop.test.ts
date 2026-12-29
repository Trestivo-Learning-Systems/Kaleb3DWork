import { describe, expect, it, vi } from 'vitest'
import type { Design, SculptRequest } from '../src/contracts'
import { autoReview, preservesFeatures, type AutoHooks } from '../src/sculpt/reviewLoop'
import { initialMesh, sturdyEnough } from '../src/sculpt/repair'
import { meshFeedback } from '../src/sculpt/meshFeedback'
import { compareMesh, improves, overlap, perspective, registerPhotos } from '../src/sculpt/registration'
import { seatFeet } from '../src/sculpt/profileFit'

const request: SculptRequest = { front: 'one', side: 'two', view: 'front', brief: 'A green box', size: 80 }
function shape(width: number, depth = 30): Design {
  return {
    kind: 'custom',
    size: 80,
    name: 'Block',
    color: '#00bbcc',
    accent: '#aa22bb',
    sculpt: {
      palette: ['#00bbcc', '#aa22bb', '#226622', '#fedcba'],
      forms: [{ shape: 'box', size: [width, depth, 70], center: [0, 0, 35], label: 'block', color: 0 }],
    },
  }
}
const draft = shape(30)
function detachedDraft() {
  const design = shape(30)
  design.sculpt!.forms.push({
    shape: 'ball',
    label: 'Stray',
    size: [14, 10, 11],
    center: [55, 0, 30],
    color: 0,
  })
  return design
}
function hooks(changes: Design[] = []): AutoHooks {
  return {
    targets: [],
    draft: vi.fn(async () => ({ design: draft, message: 'A box' })),
    review: vi.fn(async (r: SculptRequest) => ({
      design: changes.shift() || r.current!,
      observation: 'I see a box.',
      change: 'Try a larger box.',
    })),
    sheet: vi.fn(() => 'six views'),
  }
}
async function target(d: Design) {
  const m = (await initialMesh(d)).model
  return [0, 90].map((azimuth) => ({ mask: perspective(m, { azimuth, elevation: 8, distance: 6 }) }))
}
describe('Guided automatic shape checks', () => {
  it.each([false, true])('uses only one paid review with Save credits (existing: %s)', async (existing) => {
    const goal = shape(40)
    const h = hooks([goal, draft])
    h.targets = await target(goal)
    const input = existing ? { ...request, current: draft } : request
    const result = await autoReview(input, h, { saveCredits: true })
    expect(result.calls).toBe(existing ? 1 : 2)
    expect(h.draft).toHaveBeenCalledTimes(existing ? 0 : 1)
    expect(h.review).toHaveBeenCalledTimes(1)
    expect(h.sheet).toHaveBeenCalledTimes(1)
    expect(result.original.model.design).toEqual(shape(30))
    expect(result.best.model.design).toEqual(goal)
  })
  it('uses the saved-credit review allowance to repair a draft that failed to build', async () => {
    const h = hooks([shape(40)])
    h.draft = vi
      .fn<AutoHooks['draft']>()
      .mockResolvedValueOnce({ design: detachedDraft(), message: 'First draft' })
      .mockResolvedValueOnce({ design: draft, message: 'Repaired draft' })
    const result = await autoReview(request, h, { saveCredits: true })
    expect(result.calls).toBe(2)
    expect(result.best.model.design).toEqual(draft)
    expect(h.draft).toHaveBeenCalledTimes(2)
    expect(h.review).not.toHaveBeenCalled()
    expect(h.sheet).not.toHaveBeenCalled()
  })
  it('does not retry when the paid draft request fails', async () => {
    const h = hooks()
    h.draft = vi.fn<AutoHooks['draft']>().mockRejectedValue(Error('Draft timed out'))
    await expect(autoReview(request, h, { saveCredits: true })).rejects.toThrow('Draft timed out')
    expect(h.draft).toHaveBeenCalledTimes(1)
    expect(h.review).not.toHaveBeenCalled()
  })
  it('makes no other request when the single repair also fails to build', async () => {
    const h = hooks()
    h.draft = vi
      .fn<AutoHooks['draft']>()
      .mockResolvedValue({ design: detachedDraft(), message: 'Detached part' })
    await expect(autoReview(request, h, { saveCredits: true })).rejects.toThrow()
    expect(h.draft).toHaveBeenCalledTimes(2)
    expect(h.review).not.toHaveBeenCalled()
  })
  it('does not let the only repair remove a part from an existing design', async () => {
    const current = detachedDraft()
    const original = structuredClone(current)
    const h = hooks()
    await expect(autoReview({ ...request, current }, h, { saveCredits: true })).rejects.toThrow(
      'The repair would remove or rename a part',
    )
    expect(current).toEqual(original)
    expect(h.draft).toHaveBeenCalledTimes(1)
    expect(h.review).not.toHaveBeenCalled()
  })
  it('uses one request to repair an existing mesh without changing the input design', async () => {
    const current = detachedDraft()
    const original = structuredClone(current)
    const repaired = structuredClone(current)
    const part = repaired.sculpt!.forms[1]
    if (part.shape !== 'ball') throw Error('Expected the detached ball fixture')
    part.center = [15, 0, 30]
    const h = hooks()
    h.draft = vi.fn<AutoHooks['draft']>().mockResolvedValue({ design: repaired, message: 'Joined the part' })
    const result = await autoReview({ ...request, current }, h, { saveCredits: true })
    expect(result.calls).toBe(1)
    expect(result.best.model.design).toEqual(repaired)
    expect(current).toEqual(original)
    expect(h.draft).toHaveBeenCalledTimes(1)
    expect(h.review).not.toHaveBeenCalled()
    expect(h.sheet).not.toHaveBeenCalled()
  })
  it('uses the current mesh for each review and never modifies the starter', async () => {
    const goal = shape(40)
    const h = hooks([goal, draft])
    h.targets = await target(goal)
    const r = await autoReview(request, h)
    expect(r.calls).toBe(3)
    expect(h.draft).toHaveBeenCalledTimes(1)
    expect(h.review).toHaveBeenCalledTimes(2)
    const [firstRequest] = vi.mocked(h.review).mock.calls[0]
    expect(firstRequest.issue).toContain('Measured mesh bounds (X × Y × Z): 34.3 × 34.3 × 80.0 mm.')
    expect(firstRequest.issue).toMatch(/Estimated bed contact: 1175\.5 mm²/)
    expect(firstRequest.issue).toContain('17.1 mm inside the edge of the support area')
    expect(firstRequest.issue).toContain('photo vs mesh horizontal edges')
    expect(firstRequest.issue!.length).toBeLessThanOrEqual(1400)
    expect(h.review).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        sheet: 'six views',
        current: goal,
        side: 'two',
        issue: expect.stringContaining('Right outline'),
      }),
    )
    const [secondRequest] = vi.mocked(h.review).mock.calls[1]
    expect(secondRequest.issue).toContain('45.7 × 34.3 × 80.0 mm')
    expect(r.best.model.design).toEqual(goal)
    expect(r.best.fit?.mean).toBe(1)
    expect(r.original.model.design).toEqual(shape(30))
    expect(r.notes.at(-1)?.accepted).toBe(false)
  })
  it('keeps a detail suggestion available when the outline cannot separate two variants', async () => {
    const other = shape(30)
    other.sculpt!.forms[0].color = 1
    const h = hooks([other])
    h.targets = await target(draft)
    const r = await autoReview(request, h)
    expect(r.best).toBe(r.original)
    expect(r.detailIdea).toBe('Try a larger box.')
    expect(r.alternative?.model.design).toEqual(other)
    expect(r.alternative?.fit?.scores).toEqual([1, 1])
  })
  it('does not claim two-angle improvement from a missing mask', async () => {
    const h = hooks([shape(45)])
    h.targets = [(await target(draft))[0], undefined]
    const result = await autoReview({ ...request, current: draft }, h)
    expect(result.best).toBe(result.original)
    expect(result.alternative?.model.design).toEqual(shape(45))
    expect(result.calls).toBe(1)
    expect(result.registration).toBeUndefined()
    expect(h.draft).not.toHaveBeenCalled()
    const [reviewRequest] = vi.mocked(h.review).mock.calls[0]
    expect(reviewRequest.issue).toContain('Estimated bed contact')
    expect(reviewRequest.issue).toContain('Outline unavailable')
    expect(reviewRequest.issue).not.toContain('photo vs mesh horizontal edges')
  })
  it('describes an unknown or off-base balance estimate without promising print strength', async () => {
    const mesh = await initialMesh(draft)
    const unknown = meshFeedback({ ...mesh, stats: { ...mesh.stats, balance: null, tiny: true } })
    expect(unknown.display).toContain('couldn’t estimate balance')
    expect(unknown.review).toContain('Consider flattening or widening the base')
    const outside = meshFeedback({
      ...mesh,
      stats: { ...mesh.stats, balance: { ...mesh.stats.balance!, margin: -2.5 } },
    })
    expect(outside.display).toContain('2.5 mm outside the edge')
    expect(outside.review).toContain('Shift upper parts toward the support area')
  })
  it('keeps a good plan when the next review times out and never retries paid failures', async () => {
    const h = hooks()
    h.review = vi.fn(async () => {
      throw Error('Timed out')
    })
    const r = await autoReview(request, h)
    expect(r.notes.at(-1)).toMatchObject({ title: 'Review stopped', detail: 'Timed out' })
    expect(r.best.model.design).toEqual(draft)
    expect(r.calls).toBe(2)
  })
  it('stops before another upload when the user leaves', async () => {
    let closed = false
    const h = hooks()
    h.stop = () => {
      if (closed) throw Error('Stopped')
    }
    h.sheet = () => {
      closed = true
      return 'six views'
    }
    await expect(autoReview(request, h)).rejects.toThrow('Stopped')
    expect(h.review).not.toHaveBeenCalled()
  })
  it('preserves the view, shape and cut when guarding automatic changes', () => {
    const d = shape(38)
    d.sculpt!.forms.push({
      shape: 'cylinder',
      center: [0, 0, 30],
      size: [9, 9, 80],
      cut: true,
      label: 'Hole',
      color: 1,
    })
    expect(preservesFeatures(d, draft)).toBe(false)
    const changed = structuredClone(d)
    changed.sculpt!.forms[1].cut = false
    expect(preservesFeatures(d, changed)).toBe(false)
    expect(preservesFeatures(d, structuredClone(d))).toBe(true)
  })
  it('rejects a detached part even if its silhouette looks more similar', async () => {
    const h = hooks([detachedDraft()])
    h.targets = await target(draft)
    const r = await autoReview(request, h)
    expect(r.best).toBe(r.original)
    expect(r.notes[0].detail).toContain('closed shape')
    expect(h.review).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ issue: expect.stringContaining('Last edit rejected') }),
    )
  })
  it('prevents regressions on a second view and detects missing foreground', async () => {
    const a = { scores: [0.51, 0.61], mean: 0.56, images: [] }
    expect(improves(a, { ...a, scores: [0.72, 0.55], mean: 0.635 })).toBe(false)
    expect(improves(a, { ...a, scores: [0.53, 0.61], mean: 0.57 })).toBe(true)
    expect(overlap(new Uint8Array(4), new Uint8Array(4))).toBe(0)
    const small = await initialMesh(shape(11, 12))
    expect(sturdyEnough(await initialMesh(draft), small)).toBe(false)
    expect(registerPhotos(small.model, 'front', undefined)).toBeUndefined()
  })
  it('creates a measurable contact for a model standing on round feet', async () => {
    const d = shape(40, 40)
    d.sculpt!.forms[0] = { shape: 'box', label: 'Seat', size: [42, 40, 40], center: [0, 0, 30], color: 0 }
    for (const y of [-13, 13])
      d.sculpt!.forms.push({
        shape: 'ball',
        label: 'Foot',
        center: [13, y, 7],
        size: [12, 12, 14],
        mirrorX: true,
        color: 0,
      })
    const start = await initialMesh(d)
    const r = registerPhotos(start.model, 'front', ...(await target(d)))!
    const flat = await seatFeet({ ...start, fit: compareMesh(start.model, r) }, r)
    expect(start.stats.footprint).toBe(0)
    expect(flat.stats.footprint).toBeGreaterThan(6)
    expect(flat.stats.balance!.margin).toBeGreaterThan(0)
  })
})

describe('Fitting pictures on this PC', () => {
  it('locks additional cameras and keeps all four masks local during an offline fit', async () => {
    const model = (await initialMesh(shape(35))).model
    const [main, right, front, rear] = [-32, 90, 0, 180].map((azimuth) => ({
      mask: perspective(model, { azimuth, elevation: 4, distance: 6 }),
    }))
    const h = hooks()
    h.targets = [main, right]
    h.extraTargets = { front, rear }
    const answer = await autoReview({ ...request, view: 'angle', current: draft }, h, { localOnly: true })
    expect(answer.calls).toBe(0)
    expect(h.review).not.toHaveBeenCalled()
    expect(h.draft).not.toHaveBeenCalled()
    expect(h.sheet).not.toHaveBeenCalled()
    expect(answer.registration!.targets.length).toBe(4)
    for (const [i, target] of [main, right, front, rear].entries())
      expect(answer.registration!.targets[i]).toBe(target)
    expect(answer.registration!.cameras.slice(1).map((c) => c.azimuth)).toEqual([90, 0, 180])
    expect(improves(answer.original.fit!, answer.best.fit!)).toBe(true)
    expect(sturdyEnough(answer.original, answer.best)).toBe(true)
    expect(compareMesh(answer.best.model, answer.registration!).scores).toEqual(answer.best.fit!.scores)
  })
  it('sends just the supplied main photo and no saved deformation or local camera diagnostics', async () => {
    const h = hooks()
    const [main, right] = await target(draft)
    h.targets = [main]
    h.extraTargets = { rear: right }
    const current = { ...draft, photoFit: { source: 'private-shape' } } as Design
    const result = await autoReview({ ...request, current, side: undefined }, h)
    expect(result.registration!.targets[1]).toBe(right)
    const [sent] = vi.mocked(h.review).mock.calls[0]
    expect(sent.issue).toContain('Main outline')
    expect(sent.issue).not.toMatch(/Right outline|Rear outline/)
    expect(JSON.stringify(sent)).not.toMatch(/private-shape|photoFit|extraTargets/)
    expect(sent.side).toBeUndefined()
    expect(sent.front).toBe('one')
  })
  it('makes no provider or repair calls when offline input is missing or damaged', async () => {
    const h = hooks()
    for (const current of [undefined, detachedDraft(), draft])
      await expect(autoReview({ ...request, current }, h, { localOnly: true })).rejects.toThrow()
    expect(h.review).not.toHaveBeenCalled()
    expect(h.draft).not.toHaveBeenCalled()
    expect(h.sheet).not.toHaveBeenCalled()
  })
  it('keeps holes and display bases intact even with very different outlines', async () => {
    const base = shape(30)
    base.sculpt!.forms[0].label = 'Display base'
    const cut = shape(30)
    cut.sculpt!.forms.push({
      shape: 'cylinder',
      center: [0, 0, 35],
      size: [8, 8, 92],
      cut: true,
      label: 'Hole',
      color: 0,
    })
    for (const current of [cut, base]) {
      const h = hooks()
      h.targets = await target(shape(48))
      const r = await autoReview({ ...request, current }, h, { localOnly: true })
      expect(r.best.model.design).toEqual(current)
      expect(r.best.model.design.photoFit).toBeUndefined()
    }
  })
})

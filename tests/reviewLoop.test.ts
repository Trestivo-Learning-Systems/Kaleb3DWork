import { describe, expect, it, vi } from 'vitest'
import type { Design, SculptRequest } from '../src/contracts'
import { autoReview, preservesFeatures, type AutoHooks } from '../src/sculpt/reviewLoop'
import { initialMesh, sturdyEnough } from '../src/sculpt/repair'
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
  it('uses the current mesh for each review and never modifies the starter', async () => {
    const goal = shape(40)
    const h = hooks([goal, draft])
    h.targets = await target(goal)
    const r = await autoReview(request, h)
    expect(r.calls).toBe(3)
    expect(h.draft).toHaveBeenCalledTimes(1)
    expect(h.review).toHaveBeenCalledTimes(2)
    expect(h.review).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        sheet: 'six views',
        current: goal,
        side: 'two',
        issue: expect.stringContaining('Right outline'),
      }),
    )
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
    const bad = shape(30)
    bad.sculpt!.forms.push({
      shape: 'ball',
      label: 'Stray',
      size: [14, 10, 11],
      center: [55, 0, 30],
      color: 0,
    })
    const h = hooks([bad])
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

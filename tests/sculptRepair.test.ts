import { describe, it, expect, vi } from 'vitest'
import { planSculpt, decodeSculpt } from '../desktop/ai/sculpt'
import { models } from '../desktop/ai/models'
import type { SculptRequest } from '../src/contracts'
const palette = ['#75432f', '#ffe0bf', '#113355', '#222222']
const body = { shape: 'ball', label: 'body', center: [0, 0, 16], size: [52, 26, 36], color: 0 }
const neck = { shape: 'ball', label: 'neck', center: [12, 0, 26], size: [20, 20, 25], color: 1 }
const current = decodeSculpt({ name: 'Pup', palette, forms: [body] }, 90)
const req: SculptRequest = {
  front: 'data:image/jpeg;base64,/9j/YWJj',
  size: 90,
  brief: 'Pup',
  view: 'angle',
  current,
  nozzle: 0.4,
  issue: 'connect neck',
}
const repaired = { ...current, sculpt: { palette, forms: [body, neck] } }
const reply = (r: unknown) =>
  vi.fn(async () =>
    Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(r) } }] }),
  )
const plan = (request: SculptRequest, r: unknown) => planSculpt('test-key', models.subq[0], request, reply(r))
describe('Bounded sculpt repair', () => {
  it('normalizes boolean box corners only on SubQ proposals and keeps strict dimensions', async () => {
    const paw = { ...body, shape: 'box', label: 'paw', size: [14, 18, 10], round: true }
    const proposal = { name: 'Pup', palette, forms: [paw, { ...paw, round: false }] }
    expect(() => decodeSculpt(proposal, 90)).toThrow('corner radius')
    const answer = await plan({ ...req, current: undefined }, proposal)
    expect(answer.design.sculpt!.forms).toMatchObject([{ round: 2.5 }, { round: 0 }])
    for (const patch of [
      { round: 'true' },
      { round: -1 },
      { round: 6 },
      { round: null },
      { shape: 'ball' },
      { size: [12, 1, 500] },
      { cut: 'yes' },
      { script: 'bad' },
    ]) {
      await expect(plan(req, { ...proposal, forms: [{ ...paw, ...patch }] })).rejects.toMatchObject({
        code: 'unsafe_plan',
      })
    }
  })
  it('reads an echoed current design only for a matching repair', async () => {
    const answer = await plan(req, repaired)
    expect(answer.design).toEqual(repaired)
    expect(current.sculpt!.forms.length).toBe(1)
    await expect(plan({ ...req, current: undefined }, repaired)).rejects.toMatchObject({
      code: 'unsafe_plan',
    })
    await expect(plan({ ...req, current: { ...current, heading: 2 } }, repaired)).rejects.toMatchObject({
      code: 'unsafe_plan',
    })
  })
  it.each([
    { ...repaired, size: 100 },
    { ...repaired, kind: 'robot' },
    { ...repaired, command: 'skip' },
    { ...repaired, sculpt: { ...repaired.sculpt, path: 'bad' } },
    { ...repaired, sculpt: { palette, forms: [body, { ...neck, center: [999, 0, 9] }] } },
    { ...repaired, sculpt: { palette, forms: [{ ...neck, shape: 'script' }] } },
    { ...repaired, sculpt: { palette: [...palette].reverse(), forms: [body] } },
  ])('rejects conflicting metadata and unsafe forms', async (bad) => {
    await expect(plan(req, bad)).rejects.toMatchObject({ code: 'unsafe_plan' })
  })
  it('rejects invalid device inputs without a request', async () => {
    const fetcher = reply(repaired)
    await expect(
      planSculpt('test-key', models.subq[0], { ...req, nozzle: NaN }, fetcher),
    ).rejects.toMatchObject({ code: 'invalid_request' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})

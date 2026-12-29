import { describe, expect, it, vi } from 'vitest'
import type { Design, Question, SculptRequest } from '../src/contracts'
import { answer } from '../desktop/ai'
import { models } from '../desktop/ai/models'
import { planSculpt, SculptError } from '../desktop/ai/sculpt'
import { reviewSculpt } from '../desktop/ai/refine'

const jpeg = 'data:image/jpeg;base64,/9j/YWJj'
const design: Design = {
  kind: 'custom', name: 'Stress test', size: 80, color: '#224466', accent: '#eeaa33', heading: 2,
  sculpt: {
    palette: ['#224466', '#eeaa33', '#111111', '#eeeeee'],
    forms: [
      { shape: 'ball', label: 'body', color: 0, center: [0, 0, 30], size: [28, 20, 40] },
      { shape: 'ball', label: 'eye', color: 1, center: [8, -10, 40], size: [5, 4, 5], mirrorX: true },
    ],
  },
}
const sculptRequest: SculptRequest = {
  front: jpeg, side: jpeg, sheet: jpeg, brief: 'Keep the small animal shape.', size: 80, current: design, view: 'front',
}
const question = (mode: Question['mode'], prompt: string): Question => ({ mode, prompt, design })
const response = (content: unknown, finish = 'stop', status = 200) => new Response(JSON.stringify({
  choices: [{ finish_reason: finish, message: { content } }],
}), { status, headers: { 'content-type': 'application/json' } })
const sculptPlan = {
  name: 'Tiny Otter', palette: ['#554433', '#bb8844', '#111111', '#eeeeee'],
  forms: [{ shape: 'ball', label: 'body', color: 0, center: [0, 0, 20], size: [30, 20, 40] }],
}
const reviewReply = {
  observation: 'The body looks a little short.', change: 'I made the body longer.',
  patch: [{ index: 0, form: { shape: 'ball', label: 'body', color: 0, center: [0, 0, 30], size: [32, 22, 42] } }],
  add: [], remove: [],
}
const jsonText = (value: unknown) => JSON.stringify(value)

describe('provider stress and no-charge guardrails', () => {
  it('rejects unsafe or oversized photo requests before a provider call', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch
    await expect(planSculpt('bad key', models.subq[0], sculptRequest, fetcher)).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(planSculpt('valid-key', 'https://example.invalid/model', sculptRequest, fetcher)).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(planSculpt('valid-key', models.subq[0], { ...sculptRequest, front: 'https://example.invalid/a.jpg' }, fetcher)).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(planSculpt('valid-key', models.subq[0], { ...sculptRequest, brief: 'x'.repeat(2601) }, fetcher)).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(reviewSculpt('valid-key', models.subq[0], { ...sculptRequest, sheet: undefined }, fetcher)).rejects.toMatchObject({ code: 'invalid_request' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('classifies truncated, empty-choice and malformed draft replies without retrying', async () => {
    const cases = [
      { make: () => response(null, 'length'), code: 'too_long' },
      { make: () => new Response(JSON.stringify({ choices: [] }), { status: 200 }), code: 'invalid_response' },
      { make: () => response('{not-json'), code: 'invalid_response' },
      { make: () => response(jsonText({ ...sculptPlan, unexpected: 'tool call' })), code: 'unsafe_plan' },
    ] as const
    for (const item of cases) {
      const fetcher = vi.fn(async () => item.make()) as unknown as typeof fetch
      await expect(planSculpt('valid-key', models.subq[0], sculptRequest, fetcher)).rejects.toMatchObject({ code: item.code })
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
  })

  it('rejects invalid review patches without mutation, repair retry, or key echo', async () => {
    const key = 'a-secret-test-key'
    const original = JSON.stringify(design)
    const invalid = [
      { ...reviewReply, extra: 'run shell' },
      { ...reviewReply, patch: [{ index: 99, form: reviewReply.patch[0].form }] },
      { ...reviewReply, patch: [{ index: 0, form: { ...reviewReply.patch[0].form, path: 'C:\\secret' } }] },
      { ...reviewReply, remove: [0] },
    ]
    for (const value of invalid) {
      const fetcher = vi.fn(async () => response(jsonText(value))) as unknown as typeof fetch
      await expect(reviewSculpt(key, models.subq[0], sculptRequest, fetcher)).rejects.toBeInstanceOf(SculptError)
      expect(fetcher).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(design)).toBe(original)
    }
    const keyEcho = vi.fn(async () => response(key)) as unknown as typeof fetch
    await expect(reviewSculpt(key, models.subq[0], sculptRequest, keyEcho)).rejects.toMatchObject({ code: 'invalid_response' })
    expect(keyEcho).toHaveBeenCalledTimes(1)
  })

  it('does not fetch for keyless offline design or tutoring and never claims it viewed an attached photo', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch
    const options = { provider: 'subq' as const, model: models.subq[0], fetch: fetcher }
    const unknown = await answer(question('design', 'make a unicorn castle with a moving door'), {
      ...options, reference: jpeg,
    })
    expect(unknown.origin).toBe('offline')
    expect(unknown.design).toBeUndefined()
    expect(unknown.message).toContain('can’t inspect the reference image')
    const help = await answer(question('ask', 'How can I make an arm stronger?'), options)
    expect(help.origin).toBe('offline')
    expect(help.message).toContain('offline')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('uses at most one selected-provider call for a plain ask, even on provider failure', async () => {
    const askFetch = vi.fn(async () => response('Make the arm thicker at the shoulder.')) as unknown as typeof fetch
    const plain = await answer(question('ask', 'How can I make the arm stronger?'), {
      provider: 'subq', model: models.subq[0], key: 'fake-key', fetch: askFetch,
    })
    expect(plain.origin).toBe('subq')
    expect(plain.message).toContain('Make the arm thicker')
    expect(askFetch).toHaveBeenCalledTimes(1)

    const errorFetch = vi.fn(async () => response({ error: 'busy' }, 'stop', 503)) as unknown as typeof fetch
    const safe = await answer(question('ask', 'Tell me how the selected provider works.'), {
      provider: 'subq', model: models.subq[0], key: 'fake-key', fetch: errorFetch,
    })
    expect(safe.origin).toBe('offline')
    expect(safe.message).toContain('provider returned an error')
    expect(errorFetch).toHaveBeenCalledTimes(1)
    expect(String(vi.mocked(errorFetch).mock.calls[0][0])).toBe('https://api.subq.ai/v1/chat/completions')
  })

  it('caps unsafe design correction at one retry and returns no unsafe proposed design', async () => {
    const fetcher = vi.fn(async () => response(jsonText({
      message: 'A plan.',
      design: { kind: 'custom', name: 'unsafe', size: 60, color: '#112233', accent: '#445566',
        parts: [{ shape: 'box', size: [4, 4, 4], center: [181, 0, 2], color: 0 }] },
    }))) as unknown as typeof fetch
    const result = await answer(question('design', 'make a small connected custom creature'), {
      provider: 'subq', model: models.subq[0], key: 'fake-key', fetch: fetcher,
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(result.origin).toBe('offline')
    expect(result.design).toBeUndefined()
    expect(result.message).toContain('unchanged')
    for (const call of vi.mocked(fetcher).mock.calls) {
      expect(String(call[0])).toBe('https://api.subq.ai/v1/chat/completions')
      const body = JSON.parse(String(call[1]?.body))
      expect(body.model).toBe(models.subq[0])
    }
  })

  it('rejects a truncated review response as a single bounded request', async () => {
    const fetcher = vi.fn(async () => response(null, 'length')) as unknown as typeof fetch
    await expect(reviewSculpt('valid-key', models.subq[0], sculptRequest, fetcher)).rejects.toMatchObject({ code: 'too_long' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

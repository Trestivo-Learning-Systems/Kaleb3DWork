import { describe, expect, it, vi } from 'vitest'
import type { Design, SculptRequest } from '../src/contracts'
import { reviewSculpt } from '../desktop/ai/refine'
import { models } from '../desktop/ai/models'

const jpeg = 'data:image/jpeg;base64,/9j/YWJj'
const forms = [
  { shape: 'ball', label: 'body', color: 0, center: [0, 0, 30], size: [28, 20, 40] },
  { shape: 'ball', label: 'right eye', color: 2, center: [8, -9, 41], size: [5, 4, 5], mirrorX: true },
  { shape: 'box', label: 'foot', color: 1, center: [0, 0, 5], size: [30, 22, 10] },
] as const
const design: Design = {
  kind: 'custom',
  name: 'Otter Bot',
  size: 80,
  color: '#547890',
  accent: '#efad45',
  heading: 1,
  sculpt: { palette: ['#547890', '#efad45', '#242424', '#faf2dd'], forms: [...forms] as never },
}
const request: SculptRequest = {
  front: jpeg,
  side: jpeg,
  sheet: jpeg,
  brief: 'Make the feet look sturdier.',
  issue: 'The right foot looks thin.',
  size: 80,
  current: design,
  view: 'front',
}
const reply = (data: unknown, status = 200) =>
  new Response(
    JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }],
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )
const answer = (patch: unknown[] = [], add: unknown[] = [], remove: unknown[] = []) => ({
  observation: 'The foot looks narrow from the front.',
  change: 'I widened the foot to help it feel sturdier.',
  patch,
  add,
  remove,
})

describe('SubQ sculpture review', () => {
  it('accepts the bounded SubQ spelling for rounded feet on review too', async () => {
    const fetcher = vi.fn(async () => reply(answer([{ index: 2, form: { ...forms[2], round: true } }])))
    const result = await reviewSculpt('test-key', models.subq[0], request, fetcher)
    expect(result.design.sculpt!.forms[2]).toMatchObject({ shape: 'box', round: 2.5 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(design.sculpt!.forms[2]).not.toHaveProperty('round')
  })
  it('sends the explicit references and compact JSON request, applies one patch, and keeps other forms and heading', async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.subq.ai/v1/chat/completions')
      expect(init?.redirect).toBe('error')
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer test-key')
      const body = JSON.parse(String(init?.body))
      expect(body.model).toBe(models.subq[0])
      expect(body.reasoning_effort).toBe('low')
      expect(body.max_tokens).toBe(24000)
      expect(body.response_format).toEqual({ type: 'json_object' })
      expect(body.messages[1].content).toHaveLength(4)
      expect(body.messages[1].content[3].image_url.url).toBe(jpeg)
      expect(body.messages[1].content[0].text).toContain('heading')
      expect(body.messages[1].content[0].text).toContain('form indices are zero-based')
      return reply(
        answer([
          {
            index: 2,
            form: { shape: 'box', label: 'foot', color: 1, center: [0, 0, 5], size: [36, 25, 10] },
          },
        ]),
      )
    }) as unknown as typeof fetch
    const result = await reviewSculpt('test-key', models.subq[0], request, fetcher)
    expect(result.design.sculpt?.forms).toHaveLength(3)
    expect(result.design.sculpt?.forms[0]).toEqual(forms[0])
    expect(result.design.sculpt?.forms[2]).toMatchObject({ size: [36, 25, 10] })
    expect(result.design.heading).toBe(1)
    expect(result.observation).toContain('narrow')
    expect(result.change).toContain('sturdier')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('accepts an explicit no-change review and keeps mesh data identical', async () => {
    const fetcher = vi.fn(async () => reply(answer())) as unknown as typeof fetch
    const result = await reviewSculpt('test-key', models.subq[0], request, fetcher)
    expect(result.design.sculpt?.forms).toEqual(design.sculpt?.forms)
    expect(result.change).toContain('widened')
  })

  it('supports safe additions/removals while enforcing the form cap and strict decoder', async () => {
    const fetched = (data: unknown) => vi.fn(async () => reply(data)) as unknown as typeof fetch
    const extra = { shape: 'ball', label: 'small badge', color: 3, center: [0, -12, 34], size: [6, 2, 6] }
    const result = await reviewSculpt('test-key', models.subq[0], request, fetched(answer([], [extra], [1])))
    expect(result.design.sculpt?.forms).toHaveLength(3)
    expect(result.design.sculpt?.forms[1]).toMatchObject({ label: 'foot' })
    await expect(
      reviewSculpt('test-key', models.subq[0], request, fetched(answer([], [], [0, 1, 2]))),
    ).rejects.toMatchObject({ code: 'unsafe_plan' })
    await expect(
      reviewSculpt(
        'test-key',
        models.subq[0],
        request,
        fetched(answer([{ index: 0, form: { ...forms[0], code: 'x' } }])),
      ),
    ).rejects.toMatchObject({ code: 'unsafe_plan' })
    await expect(
      reviewSculpt(
        'test-key',
        models.subq[0],
        request,
        fetched(answer([], [{ ...extra, center: [500, 0, 0] }])),
      ),
    ).rejects.toMatchObject({ code: 'unsafe_plan' })
  })

  it('rejects malformed provider output, long responses, auth errors, and never retries', async () => {
    const malformed = vi.fn(
      async () => new Response(JSON.stringify({ choices: [{ message: { content: '{' } }] }), { status: 200 }),
    ) as unknown as typeof fetch
    await expect(reviewSculpt('test-key', models.subq[0], request, malformed)).rejects.toMatchObject({
      code: 'invalid_response',
    })
    expect(malformed).toHaveBeenCalledTimes(1)
    const auth = vi.fn(async () => new Response('{}', { status: 401 })) as unknown as typeof fetch
    await expect(reviewSculpt('test-key', models.subq[0], request, auth)).rejects.toMatchObject({
      code: 'provider_auth',
    })
    const overlong = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{}' } }] }), {
          status: 200,
        }),
    ) as unknown as typeof fetch
    await expect(reviewSculpt('test-key', models.subq[0], request, overlong)).rejects.toMatchObject({
      code: 'too_long',
    })
    const nullTruncated = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'length', message: { content: null } }],
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch
    await expect(reviewSculpt('test-key', models.subq[0], request, nullTruncated)).rejects.toMatchObject({
      code: 'too_long',
    })
    expect(nullTruncated).toHaveBeenCalledTimes(1)
  })

  it('validates the key, model, images, current sculpture and request limits before fetch', async () => {
    const fetcher = vi.fn() as unknown as typeof fetch
    const check = (change: Partial<SculptRequest>, key = 'test-key', model = models.subq[0]) =>
      reviewSculpt(key, model, { ...request, ...change }, fetcher)
    await expect(check({}, 'bad key')).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(check({}, 'test-key', 'https://example.com')).rejects.toMatchObject({
      code: 'invalid_request',
    })
    await expect(check({ sheet: undefined })).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(check({ front: 'https://example.com/ref.jpg' })).rejects.toMatchObject({
      code: 'invalid_request',
    })
    await expect(check({ current: { ...design, sculpt: undefined } })).rejects.toMatchObject({
      code: 'invalid_request',
    })
    await expect(check({ issue: 'x'.repeat(1401) })).rejects.toMatchObject({ code: 'invalid_request' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})

import { describe, expect, it, vi } from 'vitest'
import type { Design, SculptRequest } from '../src/contracts'
import { decodeSculpt, planSculpt, SculptError } from '../desktop/ai/sculpt'
import { models } from '../desktop/ai/models'

const jpeg = 'data:image/jpeg;base64,/9j/YWJj'
const current: Design = {
  kind: 'custom',
  name: 'Photo study',
  size: 72,
  color: '#345678',
  accent: '#efa348',
  detail: 50,
}
const makeForm = (i: number) => ({
  shape: 'ball',
  label: `form-${i}`,
  color: i % 4,
  center: [0, 0, 5],
  size: [8, 8, 10],
})
const rawPlan = (count = 12) => ({
  name: 'River Otter',
  palette: ['#614a37', '#c48859', '#f0ddbf', '#252423'],
  forms: Array.from({ length: count }, (_, i) => makeForm(i)),
})
const request: SculptRequest = {
  front: jpeg,
  brief: 'Make a small river otter sculpture. Keep the curved back and broad paws.',
  size: 90,
  view: 'front',
}
const response = (content: string, status = 200) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'content-type': 'application/json' },
  })

describe('photo sculpt planner', () => {
  it('decodes a bounded sculpt into the custom Design contract', () => {
    const design = decodeSculpt(rawPlan(), 90)
    expect(design.kind).toBe('custom')
    expect(design.size).toBe(90)
    expect(design.name).toBe('River Otter')
    expect(design.color).toBe('#614a37')
    expect(design.sculpt?.forms).toHaveLength(12)
    expect(design.parts).toBeUndefined()
  })

  it('rejects extra properties, too few/too many forms and invalid palette values', () => {
    expect(() => decodeSculpt({ ...rawPlan(), code: 'return 1' }, 80)).toThrowError(SculptError)
    expect(decodeSculpt(rawPlan(1), 80).sculpt?.forms).toHaveLength(1)
    expect(() => decodeSculpt(rawPlan(33), 80)).toThrowError(/1 to 32 forms/)
    expect(() =>
      decodeSculpt({ ...rawPlan(), palette: ['red', '#000000', '#000000', '#000000'] }, 80),
    ).toThrowError(/four six-digit/)
  })

  it('checks form-specific fields, tube points, loft ordering and ranges strictly', () => {
    const base = rawPlan()
    const withForm = (form: object) => ({ ...base, forms: [form, ...base.forms.slice(1)] })
    expect(() => decodeSculpt(withForm({ ...makeForm(0), path: [[0, 0, 0, 1]] }), 90)).toThrowError(
      /unsupported properties/,
    )
    expect(() =>
      decodeSculpt(
        withForm({
          shape: 'tube',
          label: 'tail',
          color: 1,
          path: [
            [0, 0, 0, 0.49],
            [0, 0, 3, 1],
          ],
        }),
        90,
      ),
    ).toThrowError(/invalid tube point/)
    expect(() =>
      decodeSculpt(
        withForm({
          shape: 'tube',
          label: 'tail',
          color: 1,
          path: Array.from({ length: 9 }, (_, i) => [i, 0, 0, 1]),
        }),
        90,
      ),
    ).toThrowError(/two to eight/)
    expect(() =>
      decodeSculpt(
        withForm({
          shape: 'loft',
          label: 'body',
          color: 1,
          sections: [
            [0, 0, 0, 5, 5],
            [0, 0, 0, 5, 5],
          ],
        }),
        90,
      ),
    ).toThrowError(/strictly increase/)
    expect(() =>
      decodeSculpt(
        withForm({ shape: 'box', label: 'bad', color: 1, center: [201, 0, 0], size: [5, 5, 5] }),
        90,
      ),
    ).toThrowError(/outside the safe range/)
    expect(
      decodeSculpt(
        withForm({ shape: 'cylinder', label: 'oval', color: 1, center: [0, 0, 5], size: [8, 12, 10] }),
        90,
      ).sculpt?.forms[0].shape,
    ).toBe('cylinder')
  })

  it('sends only explicitly supplied JPEGs, capped prompt data and JSON-only SubQ settings', async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.subq.ai/v1/chat/completions')
      expect(init?.redirect).toBe('error')
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer test-key')
      const body = JSON.parse(String(init?.body))
      expect(body.model).toBe(models.subq[0])
      expect(body.reasoning_effort).toBe('low')
      expect(body.max_tokens).toBe(24000)
      expect(body.response_format).toEqual({ type: 'json_object' })
      expect(body.messages[1].content).toHaveLength(2)
      expect(body.messages[1].content[1].image_url.url).toBe(jpeg)
      expect(JSON.stringify(body)).toContain('Requested longest overall size')
      return response(JSON.stringify(rawPlan()))
    }) as unknown as typeof globalThis.fetch
    const result = await planSculpt('test-key', models.subq[0], request, fetch)
    expect(result.design.sculpt?.forms).toHaveLength(12)
    expect(result.message).toContain('Build in 3D')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('includes only provided side and contact-sheet images plus whitelisted repair context', async () => {
    const correction: SculptRequest = {
      ...request,
      side: jpeg,
      sheet: jpeg,
      current,
      issue: 'The rear paw floats in the preview.',
      view: 'angle',
    }
    const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.messages[1].content).toHaveLength(4)
      expect(body.messages[1].content.filter((p: { type: string }) => p.type === 'image_url')).toHaveLength(3)
      const prompt = body.messages[1].content[0].text
      expect(prompt).toContain('Current design data')
      expect(prompt).toContain('rear paw floats')
      expect(prompt).toContain('six-view mesh contact sheet')
      return response(JSON.stringify(rawPlan(10)))
    }) as unknown as typeof globalThis.fetch
    await planSculpt('test-key', models.subq[0], correction, fetch)
  })

  it('returns categorized safe errors and never retries provider calls', async () => {
    for (const [status, code] of [
      [401, 'provider_auth'],
      [429, 'rate_limited'],
      [503, 'provider_unavailable'],
    ] as const) {
      const fetch = vi.fn(async () => new Response('{}', { status })) as unknown as typeof globalThis.fetch
      await expect(planSculpt('test-key', models.subq[0], request, fetch)).rejects.toMatchObject({ code })
      expect(fetch).toHaveBeenCalledTimes(1)
    }
    const malformed = vi.fn(async () => response('```json nope ```')) as unknown as typeof globalThis.fetch
    await expect(planSculpt('test-key', models.subq[0], request, malformed)).rejects.toMatchObject({
      code: 'invalid_response',
    })
    expect(malformed).toHaveBeenCalledTimes(1)
    expect(() => decodeSculpt(rawPlan(), 181)).toThrowError(/between 20 and 180/)
  })

  it('rejects unsupported images, unsafe key/model input and oversized prompts before fetch', async () => {
    const fetch = vi.fn() as unknown as typeof globalThis.fetch
    await expect(planSculpt('bad key', models.subq[0], request, fetch)).rejects.toMatchObject({
      code: 'invalid_request',
    })
    await expect(planSculpt('test-key', 'https://api.example', request, fetch)).rejects.toMatchObject({
      code: 'invalid_request',
    })
    await expect(
      planSculpt('test-key', models.subq[0], { ...request, front: 'https://image.example/pic.jpg' }, fetch),
    ).rejects.toMatchObject({ code: 'invalid_request' })
    await expect(
      planSculpt('test-key', models.subq[0], { ...request, brief: 'x'.repeat(2601) }, fetch),
    ).rejects.toMatchObject({ code: 'invalid_request' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

it('recognizes truncated plans without retrying or accepting partial JSON', async () => {
  const fetch = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'length', message: { content: JSON.stringify(rawPlan()) } }],
        }),
      ),
  )
  await expect(planSculpt('test-key', models.subq[0], request, fetch)).rejects.toMatchObject({
    code: 'too_long',
  })
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('classifies a 200 response with null content and finish_reason length as truncation', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({
    choices: [{ finish_reason: 'length', message: { content: null } }],
  }))) as unknown as typeof globalThis.fetch
  await expect(planSculpt('test-key', models.subq[0], request, fetch)).rejects.toMatchObject({ code: 'too_long' })
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('rejects prototype property names as shapes', () => {
  const p = rawPlan()
  p.forms[0].shape = 'constructor'
  expect(() => decodeSculpt(p, 80)).toThrow(/unsupported shape/)
})

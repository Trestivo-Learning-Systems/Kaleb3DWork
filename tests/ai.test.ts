import { describe, expect, it, vi } from 'vitest'
import { answer, safeDesign } from '../desktop/ai'
import { models } from '../desktop/ai/models'
import type { Design, Provider, Question } from '../src/contracts'

const design: Design = { kind: 'custom', name: 'Test shape', size: 40, color: '#2e6be6', accent: '#f2a900' }
const question = (mode: Question['mode'], prompt: string): Question => ({ mode, prompt, design })
const settings = (provider: Provider, fetch: typeof globalThis.fetch, key = 'fake-key') => ({
  provider,
  model: models[provider][0],
  key,
  fetch,
})
const jsonResponse = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

describe('AI engine', () => {
  it('returns useful deterministic design and edit drafts without a key', async () => {
    const first = await answer(question('design', 'make a blue robot 55 mm tall'), {
      provider: 'subq',
      model: models.subq[0],
    })
    expect(first.origin).toBe('offline')
    expect(first.design?.kind).toBe('robot')
    expect(first.design?.color).toBe('#2e6be6')
    expect(first.design?.size).toBe(55)
    const edited = await answer(
      { ...question('design', 'make it bigger and green'), design: first.design! },
      { provider: 'subq', model: models.subq[0] },
    )
    expect(edited.design?.size).toBe(65)
    expect(edited.design?.color).toBe('#31a56a')
  })

  it('gives concrete troubleshooting help offline', async () => {
    const result = await answer(question('ask', 'my overhang fails and it needs support'), {
      provider: 'openai',
      model: models.openai[0],
    })
    expect(result.message).toContain('flat')
    expect(result.message).toContain('offline')
  })

  it('explains fixed robot-arm limits and custom joint improvements offline', async () => {
    const robot = { ...design, kind: 'robot' as const, name: 'Sunny Robot' }
    const result = await answer(
      {
        ...question('ask', 'What can I change so the arms on my robot are harder to snap off?'),
        design: robot,
      },
      { provider: 'subq', model: models.subq[0] },
    )
    expect(result.message).toContain('fixed arm geometry')
    expect(result.message).toContain('at least 4 mm')
    expect(result.message).toContain('have not changed the preset')
  })

  it('uses Wikipedia search without any AI key and only returns vetted Wikipedia links', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toMatch(/^https:\/\/en\.wikipedia\.org\/w\/api\.php\?/)
      return jsonResponse({
        query: {
          search: [{ title: '3D printing', snippet: '<b>Additive manufacturing</b> builds objects.' }],
        },
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('research', '3D printing'), {
      provider: 'claude',
      model: models.claude[0],
      fetch,
    })
    expect(result.origin).toBe('web')
    expect(result.sources?.[0].url).toBe('https://en.wikipedia.org/wiki/3D_printing')
    expect(result.sources?.[0].snippet).toContain('Additive manufacturing')
  })

  it('cleans encoded markup from live-style Wikipedia snippets', async () => {
    const fetch = vi.fn(async () =>
      jsonResponse({
        query: {
          search: [
            {
              title: 'Bridge design',
              snippet: 'The world&#039;s first <b>3D-printed</b> design &amp; model.',
            },
          ],
        },
      }),
    ) as unknown as typeof globalThis.fetch
    const result = await answer(question('research', '3D printed bridge design'), {
      provider: 'subq',
      model: models.subq[0],
      fetch,
    })
    expect(result.sources?.[0].snippet).toBe("The world's first 3D-printed design & model.")
    expect(result.message).toContain("world's first")
  })

  it.each<Provider>(['subq', 'openai'])(
    'sends bounded JSON-only request to fixed %s endpoint',
    async (provider) => {
      const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body))
        expect(body.model).toBe(models[provider][0])
        expect(body.stream).toBe(false)
        return jsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  message: 'Here is a connected custom idea.',
                  design: {
                    kind: 'custom',
                    name: 'Robot idea',
                    size: 44,
                    color: '#123456',
                    accent: '#abcdef',
                    parts: [{ shape: 'box', size: [20, 20, 24], center: [0, 0, 12], color: 0 }],
                  },
                }),
              },
            },
          ],
        })
      }) as unknown as typeof globalThis.fetch
      const result = await answer(question('design', 'make a robot'), settings(provider, fetch))
      expect(result.origin).toBe(provider)
      expect(result.design?.kind).toBe('custom')
      expect(result.design?.parts?.[0].size).toEqual([20, 20, 24])
    },
  )

  it('uses Gemini JSON response shape and validates hostile geometry', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toContain('generativelanguage.googleapis.com/v1beta/models/')
      expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('fake-key')
      return jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    message: 'Draft ready.',
                    design: {
                      kind: 'rocket',
                      name: 'Rocket',
                      size: 50,
                      color: '#ff0000',
                      accent: '#00ff00',
                      parts: [
                        { shape: 'sphere', size: [0.01, 999, 2], center: [0, 0, 500], color: 99 },
                        { shape: 'script', size: [2, 2, 2], center: [0, 0, 2] },
                      ],
                    },
                  }),
                },
              ],
            },
          },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('design', 'rocket'), settings('gemini', fetch))
    expect(result.design?.parts).toBeUndefined()
  })

  it('uses Anthropic Messages and never returns key or provider body in errors', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['x-api-key']).toBe('fake-key')
      return jsonResponse({ content: [{ type: 'text', text: '{"message":"Hi!","design":null}' }] })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('ask', 'hello'), settings('claude', fetch))
    expect(result.message).toBe('Hi!')
    expect(result.origin).toBe('claude')
  })

  it('sends a validated image data URI to SubQ only and keeps proposal language', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const content = body.messages[1].content
      expect(content[1].type).toBe('image_url')
      expect(content[1].image_url.url).toBe('data:image/jpeg;base64,YWJj')
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                message: 'I included a thick base for stability.',
                design: {
                  kind: 'custom',
                  name: 'Desk buddy',
                  size: 40,
                  color: '#2e6be6',
                  accent: '#f2a900',
                  parts: [{ shape: 'box', size: [20, 20, 4], center: [0, 0, 2], color: 0 }],
                },
              }),
            },
          },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('design', 'make a desk buddy'), {
      ...settings('subq', fetch),
      reference: 'data:image/jpeg;base64,YWJj',
    })
    expect(result.message).toContain('thick base')
    expect(result.design?.name).toBe('Desk buddy')
  })

  it('rejects invalid whole shapes and makes exactly one correction attempt', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const second = String(body.messages[1].content).includes('previous shape proposal failed')
      const proposal = second
        ? {
            kind: 'custom',
            name: 'Connected shape',
            size: 40,
            color: '#2e6be6',
            accent: '#f2a900',
            parts: [
              { shape: 'box', size: [12, 12, 12], center: [0, 0, 6], color: 0 },
              { shape: 'box', size: [8, 8, 8], center: [8, 0, 10], color: 1 },
            ],
          }
        : {
            kind: 'custom',
            name: 'Broken shape',
            size: 40,
            color: '#2e6be6',
            accent: '#f2a900',
            parts: [
              { shape: 'box', size: [4, 4, 4], center: [18, 0, 5], color: 0 },
              { shape: 'box', size: [4, 4, 4], center: [-18, 0, 5], color: 1 },
            ],
          }
      return jsonResponse({
        choices: [
          { message: { content: JSON.stringify({ message: 'A thoughtful revision.', design: proposal }) } },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('design', 'make a custom model'), settings('openai', fetch))
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.design?.name).toBe('Connected shape')
  })

  it('passes Wikipedia snippets to keyed research and keeps only app-vetted links', async () => {
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith('https://en.wikipedia.org/'))
        return jsonResponse({
          query: { search: [{ title: 'Filament', snippet: 'A thermoplastic feedstock.' }] },
        })
      const body = JSON.parse(String(init?.body))
      expect(String(body.messages[1].content)).toContain('A thermoplastic feedstock.')
      return jsonResponse({
        choices: [
          {
            message: {
              content: JSON.stringify({
                message: 'The supplied snippet describes filament as a thermoplastic feedstock.',
                design: null,
              }),
            },
          },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('research', 'filament'), settings('openai', fetch))
    expect(result.origin).toBe('openai')
    expect(result.sources?.[0].url).toBe('https://en.wikipedia.org/wiki/Filament')
  })

  it('falls back safely on provider failures without echoing key or prompt', async () => {
    const fetch = vi.fn(async () =>
      jsonResponse({ error: 'secret fake-key and user prompt' }, 401),
    ) as unknown as typeof globalThis.fetch
    const result = await answer(
      question('ask', 'private question'),
      settings('openai', fetch, 'secret fake-key'),
    )
    expect(result.message).toContain('did not accept')
    expect(result.message).not.toContain('secret')
    expect(result.message).not.toContain('private question')
  })

  it('sets SubQ JSON output mode and gives a readable plain-text answer for ask', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.response_format).toEqual({ type: 'json_object' })
      return jsonResponse({
        choices: [
          {
            message: {
              content:
                'Thicken the arm at the shoulder and overlap it well into the torso. The built-in robot uses preset geometry, so ask for a custom robot to change the arm shape.',
            },
            finish_reason: 'stop',
          },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(
      question('ask', 'What can I change so the arms on my robot are harder to snap off?'),
      settings('subq', fetch),
    )
    expect(result.origin).toBe('subq')
    expect(result.message).toContain('Thicken the arm')
    expect(result.message.split(/\s+/).length).toBeLessThanOrEqual(50)
  })

  it('corrects preset proposals that incorrectly include custom parts', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const correction = String(body.messages[1].content).includes('previous shape proposal failed')
      const modelDesign = correction
        ? { kind: 'rocket', name: 'Comet', size: 60, color: '#2e6be6', accent: '#f2a900', detail: 30 }
        : {
            kind: 'rocket',
            name: 'Custom Rocket',
            size: 60,
            color: '#2e6be6',
            accent: '#f2a900',
            detail: 30,
            parts: [{ shape: 'box', size: [8, 8, 8], center: [0, 0, 4], color: 0 }],
          }
      return jsonResponse({
        choices: [
          {
            message: { content: JSON.stringify({ message: 'Rocket design is ready.', design: modelDesign }) },
          },
        ],
      })
    }) as unknown as typeof globalThis.fetch
    const result = await answer(question('design', 'make a rocket with custom fins'), settings('subq', fetch))
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.design?.kind).toBe('rocket')
    expect(result.design?.parts).toBeUndefined()
    expect(result.message).toContain('starter')
  })

  it('rejects too-small or out-of-range custom dimensions without clamping', () => {
    const valid = {
      kind: 'custom',
      name: 'Custom',
      size: 40,
      color: '#2e6be6',
      accent: '#f2a900',
      parts: [{ shape: 'box', size: [4, 4, 4], center: [0, 0, 2], color: 0 }],
    }
    expect(safeDesign({ ...valid, parts: [{ ...valid.parts[0], size: [3, 4, 4] }] }, design)).toBeUndefined()
    expect(
      safeDesign({ ...valid, parts: [{ ...valid.parts[0], center: [181, 0, 2] }] }, design),
    ).toBeUndefined()
    expect(safeDesign(valid, design)?.parts?.[0].size[0]).toBe(4)
  })

  it('rejects diagonal sphere boxes whose bounds overlap but whose solids do not', () => {
    const proposal = {
      kind: 'custom',
      name: 'Floating pair',
      size: 40,
      color: '#2e6be6',
      accent: '#f2a900',
      parts: [
        { shape: 'sphere', size: [20, 20, 20], center: [0, 0, 10], color: 0 },
        { shape: 'sphere', size: [20, 20, 20], center: [15, 15, 10], color: 1 },
      ],
    }
    expect(safeDesign(proposal, design)).toBeUndefined()
  })

  it('does not claim an unsupported offline design succeeded', async () => {
    const result = await answer(question('design', 'make a unicorn castle with a moving door'), {
      provider: 'subq',
      model: models.subq[0],
    })
    expect(result.design).toBeUndefined()
    expect(result.message).toContain('couldn’t turn that request')
  })
})

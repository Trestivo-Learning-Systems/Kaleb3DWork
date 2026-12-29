import { describe, it, expect, vi } from 'vitest'
import { planArt } from '../desktop/ai/art'
import { models } from '../desktop/ai/models'
import { drawTop, starterTop, simpleTop } from '../src/picture/top'
import { checkArt } from '../src/picture/types'

const brief = 'I want a beyblade battle spinning top.'
const key = 'fake-example-credential'
const model = models.subq[0]
const reply = (content: unknown, finish_reason = 'stop') =>
  new Response(
    JSON.stringify({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] }),
  )
const top = { ...starterTop, fins: 6, rim: '#44AA11', emblem: 'star', direction: 'left' }
const drawing = { background: '#FFFFFF', layers: [['oval', '#123456', 30, 30, 5, 8, 0]] }
const image = 'data:image/jpeg;base64,/9j/YWJj'
describe('drawing recovery and quick top sketches', () => {
  it('uses one compact style request for the battle spinning top prompt', async () => {
    const call = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
      const body = JSON.parse(String(options?.body))
      expect(body.max_tokens).toBeLessThan(3000)
      expect(body.messages[1].content).toEqual([{ type: 'text', text: 'Artist brief: ' + brief }])
      expect(body.messages[0].content).toContain('fins')
      return reply(top)
    })
    const art = await planArt(key, model, { brief }, call)
    expect(art).toEqual(drawTop(top))
    expect(art.layers.flat()).toContain(top.rim)
    expect(call).toHaveBeenCalledTimes(1)
  })
  it('keeps free drawing, arena scenes, photo overlays and illustration edits available', async () => {
    for (const text of [
      'Beyblade stadium',
      'two spinning tops',
      'Beyblade launcher',
      'spin a dinosaur',
      'a mountain top',
      'a top hat',
    ])
      expect(simpleTop(text)).toBe(false)
    for (const text of ['Beyblade', 'red battle top', 'left spinning top with a star', brief])
      expect(simpleTop(text)).toBe(true)
    expect(await planArt(key, model, { brief, freeform: true }, async () => reply(drawing))).toEqual(drawing)
    const photo = { background: 'photo', layers: [['mirror']] }
    expect(await planArt(key, model, { brief, image }, async () => reply(photo))).toEqual(photo)
    expect(
      await planArt(key, model, { brief, image, drawing: drawTop(top) }, async () => reply(drawing)),
    ).toEqual(drawing)
  })
  it('all styles fit the editable canvas and can be saved and reopened', () => {
    for (let fins = 3; fins <= 8; fins++)
      for (const direction of ['left', 'right'])
        for (const emblem of ['star', 'diamond', 'bolt']) {
          const art = drawTop({ ...top, fins, direction, emblem })
          expect(JSON.stringify(art).length).toBeLessThan(26000)
          expect(checkArt(JSON.parse(JSON.stringify(art)), false)).toEqual(art)
          for (const l of art.layers)
            if (l[0] === 'poly')
              expect(l.slice(2).every((n) => typeof n === 'number' && n >= 0 && n <= 1000)).toBe(true)
        }
  })
  it('rejects unexpected tools, angles, colors, geometry and oversized counts', async () => {
    for (const value of [
      null,
      {},
      { ...top, fins: 1e8 },
      { ...top, fins: 5.5 },
      { ...top, hub: 'red' },
      { ...top, emblem: 'unknown' },
      { ...top, direction: 'both' },
      { ...top, script: 'x' },
      drawing,
    ]) {
      await expect(planArt(key, model, { brief }, async () => reply(value))).rejects.toMatchObject({
        code: 'invalid',
      })
    }
  })
  it('reports the actual length stop even with missing message content, without billing a retry', async () => {
    const call = vi.fn(async () => reply(undefined, 'length'))
    await expect(planArt(key, model, { brief }, call)).rejects.toMatchObject({ code: 'length' })
    expect(call).toHaveBeenCalledTimes(1)
  })
  it.each([
    [401, 'auth'],
    [402, 'credits'],
    [403, 'access'],
    [429, 'busy'],
    [408, 'timeout'],
    [503, 'service'],
    [400, 'request'],
  ] as const)('maps HTTP %i without exposing the response to the child', async (status, code) => {
    const call = vi.fn(async () => new Response('sensitive body ' + key, { status }))
    await expect(planArt(key, model, { brief }, call)).rejects.toMatchObject({
      code,
      message: expect.not.stringMatching(/sensitive|fake-example/),
    })
    expect(call).toHaveBeenCalledTimes(1)
  })
  it('separates malformed data from timeout and connection problems', async () => {
    await expect(
      planArt(key, model, { brief }, async () => new Response('unexpected')),
    ).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      planArt(key, model, { brief }, async () => {
        throw new TypeError(key)
      }),
    ).rejects.toMatchObject({ code: 'network' })
    await expect(
      planArt(key, model, { brief }, async () => {
        throw new DOMException(key, 'TimeoutError')
      }),
    ).rejects.toMatchObject({ code: 'timeout' })
  })
})

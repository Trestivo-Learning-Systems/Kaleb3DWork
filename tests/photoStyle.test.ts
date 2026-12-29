import { describe, expect, it, vi } from 'vitest'
import { answer } from '../desktop/ai'
import { validateQuestion } from '../desktop/boundaries'
import { pictureThreads } from '../desktop/render'
import { photoBrief, wantsPhotoStyle, touchesEdge } from '../src/picture/photoStyle'
import { starter } from '../src/concept'
import type { Question } from '../src/contracts'
const project = {
  kind: 'custom' as const,
  color: '#cc8811',
  accent: '#eeeeee',
  name: 'Beagle Buddy',
  size: 60,
  parts: [
    {
      shape: 'sphere' as const,
      size: [30, 45, 28] as [number, number, number],
      center: [0, 0, 14] as [number, number, number],
      color: 0 as const,
    },
  ],
}
const edit: Question = {
  mode: 'design',
  nozzle: 0.4,
  design: project,
  prompt: 'I want to make ti more realistic',
  history: [{ role: 'user', text: 'a cute beagel dog' }],
}
const opts = { provider: 'subq' as const, key: 'test-only', model: 'subq-savant-1.5' }
describe('Picture or shapes', () => {
  it.each([
    edit.prompt,
    "L'ets make it look much more realistc as if it's a dogI see in teh real world.",
    'make it life-like',
    'make it photo realistic',
    'make it photorealistic',
    'make it look real',
  ])('keeps the subject for %s', (text) => {
    expect(wantsPhotoStyle(text)).toBe(true)
    expect(photoBrief(text, edit.history![0].text)).toContain('cute beagle dog')
    expect(photoBrief(text, edit.history![0].text)).not.toContain('dogI')
  })
  it('respects a new subject, requested details, a negative, and the prompt size', () => {
    expect(photoBrief('a realistic orange cat', 'a dog')).not.toContain('dog')
    expect(photoBrief('make it realistic with a red collar', 'a dog')).toContain('red collar')
    expect(photoBrief('make it realistic', '', project.name)).toContain(project.name)
    expect(photoBrief('a robot '.repeat(300)).length).toBeLessThanOrEqual(800)
    for (const text of [
      'cartoon dog',
      'not realistic',
      'less realistic',
      'real size',
      "don't make it realistic",
    ])
      expect(wantsPhotoStyle(text)).toBe(false)
  })
  it('uses the border as a hint and ignores a single noisy pixel', () => {
    const rgba = new Uint8ClampedArray(64 * 64 * 4).fill(220)
    rgba.fill(0, 4, 8)
    expect(touchesEdge(rgba, 64, 64)).toBe(false)
    for (let row = 22; row < 34; row++) rgba.fill(10, row * 256, row * 256 + 30)
    expect(touchesEdge(rgba, 64, 64)).toBe(true)
  })
  it('bounds CPU usage on a four-core machine with eight logical processors', () => {
    const gb = 1024 ** 3
    expect(pictureThreads(8, 16 * gb)).toBe(4)
    expect(pictureThreads(8, 32 * gb)).toBe(4)
    expect(pictureThreads(2, 8 * gb)).toBe(1)
    expect(pictureThreads(1, 8 * gb)).toBe(1)
    expect(pictureThreads(20, 32 * gb)).toBe(6)
  })
  it.each(['length', 'partial', 'missing', 'outer', 'key', 'timeout'])(
    'keeps the complete draft after %s without a hidden formatting retry',
    async (kind) => {
      const copy = structuredClone(edit)
      const fetch = vi.fn(async () => {
        if (kind === 'timeout') throw new DOMException('test-only', 'TimeoutError')
        if (kind === 'outer') return new Response('{')
        const content =
          kind === 'missing'
            ? null
            : kind === 'partial'
              ? '{'
              : JSON.stringify({ message: kind === 'key' ? opts.key : 'wrong', design: starter('rocket') })
        return Response.json({
          choices: [{ finish_reason: kind === 'length' ? 'length' : 'stop', message: { content } }],
        })
      })
      const a = await answer(edit, { ...opts, fetch })
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(a.design).toBeUndefined()
      expect(a.message).toContain('unchanged')
      expect(a.message).not.toMatch(/JSON|test-only|provider reply|wrong/i)
      if (kind === 'length') expect(a.message).toContain('out of room')
      if (kind === 'timeout') expect(a.message).toContain('too long')
      expect(edit).toEqual(copy)
    },
  )
  it('carries the last draft and nozzle through a validated shape edit', async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.max_tokens).toBe(16000)
      expect(body.messages[1].content).toContain('0.6 mm')
      expect(body.messages[1].content).toContain(project.name)
      return Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: JSON.stringify({ message: 'Thicker body.', design: project }) },
          },
        ],
      })
    })
    expect((await answer({ ...edit, nozzle: 0.6 }, { ...opts, fetch })).design?.name).toBe(project.name)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('uses only a numeric nozzle and teaches offline with the selected profile', async () => {
    for (const nozzle of [NaN, 0, Infinity, 3, '0.4 mm'])
      expect(() => validateQuestion({ ...edit, nozzle: nozzle as number })).toThrow()
    for (const nozzle of [0.2, 0.25, 0.4, 0.6]) {
      const a = await answer(
        { ...edit, nozzle, mode: 'ask', prompt: 'Which nozzle am I using?' },
        { ...opts, key: undefined },
      )
      expect(a.message).toContain(nozzle + ' mm')
    }
  })
})

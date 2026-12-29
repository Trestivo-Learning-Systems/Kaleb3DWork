import { describe, expect, it, vi } from 'vitest'
import { answer, localTool } from '../desktop/ai'
import { models } from '../desktop/ai/models'
import type { Design, Question } from '../src/contracts'
import { projectedGuidance } from '../src/sculpt/registration'

const design: Design = {
  kind: 'custom',
  name: 'Family beagle',
  size: 65,
  color: '#ffeeee',
  accent: '#000000',
  parts: [
    { shape: 'box', size: [50, 20, 20], center: [0, 0, 10], color: 0 },
    { shape: 'sphere', size: [24, 24, 24], center: [15, 0, 22], color: 1 },
  ],
}
const q = (prompt: string, mode: Question['mode'] = 'design'): Question => ({
  design,
  prompt,
  mode,
  nozzle: 0.4,
})
const settings = { key: 'test-key', provider: 'subq' as const, model: models.subq[0] }
const reply = () =>
  Response.json({ choices: [{ message: { content: JSON.stringify({ message: 'Checked.', design }) } }] })

describe('Workbench local tools', () => {
  it('uses exact color, size and nozzle requests without a connection or changing parts', async () => {
    const fetch = vi.fn(async () => reply())
    for (const [prompt, patch] of [
      ['Make it blue!', { color: '#2e6be6' }],
      ['Please change the accent to purple.', { accent: '#8d57c7' }],
      ['Set the main color to green', { color: '#31a56a' }],
      ['Resize it to 90mm', { size: 90 }],
      ['Make it 85 mm', { size: 85 }],
      ['Make it bigger', { size: 75 }],
      ['Make it smaller', { size: 57 }],
    ] as const) {
      const result = await answer(q(prompt), { ...settings, fetch })
      expect(result).toMatchObject({ origin: 'offline', localEdit: true, design: { ...design, ...patch } })
      expect(result.design!.parts).toBe(design.parts)
    }
    expect((await answer(q('Which nozzle am I using?', 'ask'), { ...settings, fetch })).message).toContain(
      '0.4 mm',
    )
    expect(fetch).not.toHaveBeenCalled()
  })
  it('declines out-of-range and dangerously small features without clamping or calling the designer', () => {
    const result = localTool({
      ...q('make it 45 mm'),
      design: { ...design, kind: 'robot', parts: undefined },
    })
    expect(result?.message).toContain('80 to 180')
    expect(result?.design).toBeUndefined()
    expect(localTool(q('make it 190 mm'))?.design).toBeUndefined()
    const thin: Design = {
      ...design,
      parts: [{ shape: 'box', size: [160, 10, 4], center: [0, 0, 2], color: 0 }],
    }
    expect(localTool({ ...q('make it 30 mm'), design: thin })?.message).toContain('48 to 180')
    const broken: Design = {
      ...design,
      parts: [design.parts![0], { ...design.parts![1], center: [66, 0, 22] }],
    }
    expect(localTool({ ...q('make it bigger'), design: broken })).toBeUndefined()
  })
  it('keeps compound, part-specific, new subject and reference requests on the design path', async () => {
    const fetch = vi.fn(async () => reply())
    for (const prompt of [
      'make its ears blue',
      'Make it bigger and add a tail',
      'Make a blue dog',
      'Make it blue with wings',
    ]) {
      expect((await answer(q(prompt), { ...settings, fetch })).origin).toBe('subq')
    }
    expect(
      (await answer(q('make it blue'), { ...settings, fetch, reference: 'data:image/jpeg;base64,/9j/AAAA' }))
        .origin,
    ).toBe('subq')
    expect(fetch).toHaveBeenCalledTimes(5)
  })
  it('sends the geometry only when the question needs it and keeps chat and model out of research', async () => {
    const sent: string[] = []
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith('https://en.wikipedia.org/'))
        return Response.json({ query: { search: [{ title: 'Polymer', snippet: 'A helpful source.' }] } })
      sent.push(String(init?.body))
      return reply()
    })
    await answer(q('What is PLA?', 'ask'), { ...settings, fetch })
    await answer(q('How can I improve these parts?', 'ask'), { ...settings, fetch })
    await answer(q('Add two eyes'), { ...settings, fetch })
    await answer(
      { ...q('Polymer', 'research'), history: [{ role: 'user', text: 'Private note' }] },
      { ...settings, fetch },
    )
    expect(sent[0]).not.toContain('center')
    expect(sent[1]).toContain('center')
    expect(sent[0].length).toBeLessThan(sent[2].length / 2)
    expect(sent[3]).toContain('A helpful source.')
    expect(sent[3]).not.toMatch(/Private note|Family beagle|nozzle|center/)
  })
  it('measures projected angled photo spans without treating them as 3D dimensions', () => {
    const mask = new Uint8Array(144 * 144)
    for (let y = 22; y < 122; y++) for (let x = y < 62 ? 52 : 32; x < 112; x++) mask[144 * y + x] = 1
    expect(projectedGuidance({ mask })).toContain('0.80')
    expect(projectedGuidance({ mask })).toContain('25–100, 25–100, 0–100')
    expect(projectedGuidance({ mask })).toContain('Depth and scale unknown')
    expect(projectedGuidance({ mask, warning: 'Noisy edge' })).toBe('')
    expect(projectedGuidance(undefined)).toBe('')
    mask[0] = 1
    expect(projectedGuidance({ mask })).toBe('')
  })
})

import { confirmedTargets, previewTarget } from '../src/sculpt/registration'
import { studioMask } from '../src/sculpt/studioMask'
describe('Reflected light in pictures', () => {
  const example = (separate = false) => {
    const data = new Uint8ClampedArray(96 * 96 * 4)
    for (let y = 0; y < 96; y++)
      for (let x = 0; x < 96; x++) {
        const bg = 180 + Math.round(30 * (x / 95) ** 2) + (y > 76 ? 20 : 0)
        const body = y > 12 && y < 71 && x > 17 && x < 79 && !(separate && x > 44 && x < 52)
        const shadow = y >= 71 && y < 82 && x > 10 && x < 85
        const shade = bg - (shadow ? 25 : 0)
        data.set(body ? [133, 77, 35, 255] : [shade, shade, shade, 255], 4 * (y * 96 + x))
      }
    return data
  }
  it('excludes a floor shadow, keeps the subject and rejects ambiguous pictures', () => {
    const data = example()
    const mask = studioMask(data, 96, 96)
    expect(mask?.box).toEqual([18, 13, 61, 58])
    expect(mask?.mask[74 * 96 + 53]).toBe(0)
    expect(studioMask(example(true), 96, 96)).toBeUndefined()
    data.set([222, 20, 10, 255], 4)
    expect(studioMask(data, 96, 96)).toBeUndefined()
    expect(studioMask(data, 960, 96)).toBeUndefined()
    expect(studioMask(new Uint8Array(96 * 96 * 4).fill(255), 96, 96)).toBeUndefined()
  })
  it('never scores a shadow-reduced mask without a specific choice', () => {
    const normal = { mask: new Uint8Array(144 * 144) }
    const alt = { ...normal, reducedShadows: true }
    expect(confirmedTargets([normal, alt], false)).toEqual([normal, undefined])
    expect(confirmedTargets([alt, normal], false)).toEqual([undefined, normal])
    expect(confirmedTargets([normal, alt], true)).toEqual([normal, alt])
    expect(previewTarget(example(), 96, 96)).toBeDefined()
  })
})

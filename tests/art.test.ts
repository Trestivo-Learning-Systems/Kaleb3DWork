import { expect, describe, it, vi } from 'vitest'
import { checkArt, type Art } from '../src/picture/types'
import { planArt } from '../desktop/ai/art'
import { directPicture } from '../desktop/ai/direct'
import { renderOptions } from '../desktop/render'
import { models } from '../desktop/ai/models'

const jpeg = 'data:image/jpeg;base64,/9j/YWJj'
const drawn: Art = { background: '#fefefe', layers: [['oval', '#FF8800', 500, 500, 50, 70, 30]] }
const overlay: Art = {
  background: 'photo',
  layers: [
    ['replace', '#00aa00', '#1155ff', 95],
    ['turn', 1],
  ],
}
const response = (content: string, finish_reason = 'stop') =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason }] }))
const model = models.subq[0]
const sample = 'test-example'

describe('drawing and photo tools', () => {
  it('accepts only the right kind of operation for a picture', () => {
    expect(checkArt(drawn, false)).toEqual(drawn)
    expect(checkArt(overlay, true)).toEqual(overlay)
    expect(() => checkArt(drawn, true)).toThrow()
    expect(() => checkArt(overlay, false)).toThrow()
    expect(() => checkArt({ ...drawn, layers: overlay.layers }, false)).toThrow()
  })
  it('bounds layer counts, coordinates, colors, effects, and rejects unknown tools', () => {
    expect(() => checkArt({ ...drawn, script: 'unknown' }, false)).toThrow()
    for (const layers of [
      [['text', '#112233', 'test']],
      [['rect', '#123', 3, 4, 6, 8, 1]],
      [['poly', '#abcdef', 500, Infinity, 2, 6, 4, 4]],
      Array(97).fill(drawn.layers[0]),
    ])
      expect(() => checkArt({ ...drawn, layers }, false)).toThrow()
    expect(() => checkArt({ ...overlay, layers: Array(9).fill(['mirror']) }, true)).toThrow()
  })
  it('uses a single pinned destination and sends a reference only when supplied', async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
      expect(url).toEqual('https://api.subq.ai/v1/chat/completions')
      expect(options?.redirect).toBe('error')
      const msg = JSON.parse(String(options?.body)).messages[1].content
      return response(JSON.stringify(msg.length === 1 ? drawn : overlay))
    })
    expect(await planArt(sample, model, { brief: 'Circle' }, fetcher)).toEqual(drawn)
    expect(await planArt(sample, model, { brief: 'Recolor', image: jpeg }, fetcher)).toEqual(overlay)
    await expect(planArt(sample, model, { brief: 'Edit', drawing: drawn }, fetcher)).rejects.toThrow()
    await expect(
      planArt(sample, model, { brief: 'Edit', image: 'https://example.com' }, fetcher),
    ).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('rejects unfinished drawings and echoed credentials', async () => {
    await expect(
      planArt(sample, model, { brief: 'Boat' }, async () => response(JSON.stringify(drawn), 'length')),
    ).rejects.toThrow()
    await expect(
      directPicture(sample, model, { brief: 'Boat' }, async () => response(sample)),
    ).rejects.toThrow()
  })
  it('returns an editable plain text prompt from the director', async () => {
    const result = await directPicture(sample, model, { brief: 'Ship' }, async () =>
      response(' A tiny\n   yellow boat. '),
    )
    expect(result).toBe('A tiny yellow boat.')
  })
})

describe('local picture engine argument boundary', () => {
  it('keeps prompt text in one argument with fixed input, output, and CPU backend', () => {
    const { args, prompt } = renderOptions(
      { prompt: '--boat <tag>\n -o elsewhere.png', image: jpeg },
      'photo.gguf',
      123,
    )
    expect(prompt).toBe('boat  tag   -o elsewhere.png')
    expect(args[args.indexOf('-p') + 1]).toBe(prompt)
    expect(args.filter((v) => v === '-o')).toHaveLength(1)
    expect(args.slice(-6)).toEqual(['-o', 'picture.png', '-i', 'input.jpg', '--strength', '0.32'])
    expect(args[args.indexOf('--backend') + 1]).toBe('cpu')
    expect(args).toContain('--disable-image-metadata')
  })
  it('bounds seeds, rejects path references and requires meaningful text', () => {
    for (const seed of [-1, NaN, 0.5, 2147483648])
      expect(() => renderOptions({ prompt: 'Boat' }, 'photo.gguf', seed)).toThrow()
    for (const prompt of ['', '@-@', 'A'.repeat(801)])
      expect(() => renderOptions({ prompt }, 'photo.gguf', 1)).toThrow()
    expect(() => renderOptions({ prompt: 'Boat', image: 'file:///old.jpg' }, 'photo.gguf', 6)).toThrow()
  })
})

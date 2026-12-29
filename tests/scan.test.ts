import { it, expect, describe, vi } from 'vitest'
import { spinMask } from '../src/sculpt/spinMask'
import { buildSpin, scanCameras } from '../src/sculpt/scan'
import { validateModel, exportStl } from '../src/geometry'
import { measureMesh } from '../src/analysis'
import { inspectSpin } from '../desktop/ai/spin'
const design = { kind: 'custom' as const, size: 95, name: 'Ball', color: '#30AAAA', accent: '#CD3111' }
const cfg = { elevation: 0, distance: 9, reverse: false, sensitivity: 50 }
function frame(bg: number[], paint: (x: number, y: number) => boolean) {
  const rgba = new Uint8Array(96 * 96 * 4)
  for (let y = 0; y < 96; y++)
    for (let x = 0; x < 96; x++) rgba.set(paint(x, y) ? [235, 148, 85, 255] : [...bg, 255], 4 * (96 * y + x))
  return rgba
}
const ball = frame([16, 16, 16], (x, y) => Math.hypot(x - 48, y - 48) < 32)
const masks = Array.from({ length: 8 }, () => spinMask(ball, 96, 96))
describe('Photo spin', () => {
  it('detects a dark or blue backdrop and rejects ambiguous or empty scenes', () => {
    expect(masks[0].box[2]).toBeCloseTo(63, 0)
    const blue = frame([21, 47, 160], (x, y) => x > 23 && x < 72 && y > 13 && y < 80)
    expect(spinMask(blue, 96, 96).box).toEqual([24, 14, 48, 66])
    expect(() =>
      spinMask(
        frame([0, 0, 0], (x, y) => y > 22 && y < 65 && ((x > 10 && x < 40) || (x > 55 && x < 84))),
        96,
        96,
      ),
    ).toThrow(/more than one/)
    expect(() => spinMask(new Uint8Array(96 * 96 * 4), 96, 96)).toThrow()
    expect(() => spinMask(ball, 30, 96)).toThrow()
  })
  it('keeps turn direction, field of view and size bounds explicit', async () => {
    expect(scanCameras({ ...cfg, reverse: true }, 12)[3].azimuth).toBe(-90)
    for (const n of [0, 3, 25, 5.1]) expect(() => scanCameras(cfg, n)).toThrow()
    expect(() => scanCameras({ ...cfg, elevation: 36 }, 8)).toThrow()
    expect(() => scanCameras({ ...cfg, distance: NaN }, 8)).toThrow()
    await expect(buildSpin({ ...design, size: 500 }, masks, cfg)).rejects.toThrow()
    await expect(buildSpin(design, masks, { ...cfg, trim: 40 })).rejects.toThrow()
    await expect(
      buildSpin(design, masks, cfg, undefined, () => {
        throw Error('cancelled')
      }),
    ).rejects.toThrow('cancelled')
  })
  it('measures all angles against the exported solid and can widen the footprint', async () => {
    const a = await buildSpin(design, masks, cfg)
    expect(a.scores).toHaveLength(8)
    expect(Math.min(...a.scores)).toBeGreaterThan(0.92)
    expect(validateModel(a.model).valid).toBe(true)
    expect(Math.max(...a.model.dimensions)).toBeCloseTo(95, 3)
    expect(exportStl(a.model).length).toBeGreaterThan(2000)
    const flat = await buildSpin(design, masks, { ...cfg, trim: 10 })
    expect(measureMesh(flat.model).footprint).toBeGreaterThan(measureMesh(a.model).footprint)
    expect(validateModel(flat.model).valid).toBe(true)
  }, 30000)
})
describe('Optional SubQ review of a spin', () => {
  const key = 'isolated-test-credential',
    model = 'subq-savant-1.5'
  const data = 'data:image/jpeg;base64,/9j/AAAA'
  const request = { first: data, other: data, sheet: data, number: 5, angle: -120 }
  it('sends two references and one sheet in one bounded request', async () => {
    const fetcher = vi.fn(async (_url: unknown, _opts?: RequestInit) =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: 'Try a plainer background.' } }],
      }),
    )
    expect(await inspectSpin(key, model, request, fetcher)).toMatch(/background/)
    expect(fetcher).toHaveBeenCalledOnce()
    const opts = fetcher.mock.calls[0][1]!
    expect(opts.redirect).toBe('error')
    const body = JSON.parse(String(opts.body))
    expect(body.messages[1].content.filter((p: { type: string }) => p.type === 'image_url')).toHaveLength(3)
    expect(body.reasoning_effort).toBe('low')
    expect(body.max_tokens).toBe(9000)
    expect(JSON.stringify(body)).not.toContain(key)
  })
  it('rejects external images, leaked keys and incomplete output without replaying', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ choices: [{ finish_reason: 'length', message: { content: 'Incomplete' } }] }),
    )
    await expect(
      inspectSpin(key, model, { ...request, other: 'https://invalid.test/' }, fetcher),
    ).rejects.toThrow()
    expect(fetcher).not.toHaveBeenCalled()
    await expect(inspectSpin(key, model, request, fetcher)).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledOnce()
    await expect(
      inspectSpin(key, model, request, async () =>
        Response.json({ choices: [{ finish_reason: 'stop', message: { content: key } }] }),
      ),
    ).rejects.toThrow()
  })
})

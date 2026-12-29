import { describe, expect, it } from 'vitest'
import { spinMask } from '../src/sculpt/spinMask'
import { buildSpin, type Capture } from '../src/sculpt/scan'
import type { SpinImage } from '../src/sculpt/spinMask'

const W = 96
const H = 96
const bg: [number, number, number, number] = [18, 22, 26, 255]
const fg: [number, number, number, number] = [232, 153, 82, 255]
const design = {
  kind: 'custom' as const,
  size: 95,
  name: 'Stress shape',
  color: '#35AAB0',
  accent: '#E9A334',
}
const capture: Capture = { elevation: 8, distance: 7, reverse: false, sensitivity: 50 }

function raster(shape: (x: number, y: number) => boolean) {
  const rgba = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rgba.set(shape(x, y) ? fg : bg, 4 * (y * W + x))
  return rgba
}

function mask(shape: (x: number, y: number) => boolean) {
  return spinMask(raster(shape), W, H)
}

function disk(x: number, y: number, r: number) {
  return Math.hypot(x - 48, y - 48) <= r
}

describe('adversarial photo-spin inputs', () => {
  it('rejects a photo containing two significant detached foreground objects', () => {
    const two = raster((x, y) => disk(x - 22, y, 18) || disk(x + 22, y, 18))
    expect(() => spinMask(two, W, H)).toThrow(/more than one shape/i)
  })

  it('preserves a real cutout in the 2D mask and accepts a thin connected support', () => {
    const ring = mask((x, y) => disk(x, y, 35) && !disk(x, y, 12))
    expect(ring.mask[48 * W + 48]).toBe(0)
    const thin = mask((x, y) => disk(x, y, 30) || (x >= 46 && x <= 49 && y >= 20 && y <= 78))
    expect(thin.mask[48 * W + 48]).toBe(1)
  })

  it('detects the subject silhouette despite inverted foreground/background colors', () => {
    const inverted = spinMask(
      raster((x, y) => !disk(x, y, 28)),
      W,
      H,
    )
    expect(inverted.mask.reduce((a, b) => a + b, 0) / (W * H)).toBeCloseTo(0.266, 2)
  })

  it('blocks 48 percent scale drift in fixed-camera mode and accepts explicit crop correction', async () => {
    const sizes = [23, 23, 23, 23, 34, 34, 34, 34]
    const masks = sizes.map((r) => mask((x, y) => disk(x, y, r)))
    await expect(buildSpin(design, masks, capture)).rejects.toThrow(/zoom/)
    const result = await buildSpin(design, masks, { ...capture, cropped: true })
    expect(result.scores).toHaveLength(8)
    expect(Math.max(...result.model.dimensions)).toBeCloseTo(95, 2)
    expect(Math.min(...result.scores)).toBeGreaterThan(0.8)
  }, 30000)

  it('does not award strong fit scores to a turntable made from one repeated view', async () => {
    // The fake turntable is deliberately asymmetric, but each of the 8 frames
    // is the exact same side view. It has no rotational evidence.
    const side = mask((x, y) => {
      const body = x >= 24 && x <= 72 && y >= 40 && y <= 72
      const nose = x >= 67 && x <= 82 && y >= 49 && y <= 61
      const ear = x >= 30 && x <= 39 && y >= 23 && y <= 42
      return body || nose || ear
    })
    await expect(
      buildSpin(
        design,
        Array.from({ length: 8 }, () => side),
        capture,
      ),
    ).rejects.toThrow(/disagree/i)
  }, 30000)

  it('records the mirror ambiguity of a fully reversed angular ring', async () => {
    // A full reversal changes handedness, but silhouette-only data does not
    // establish which side is the object's semantic left or right.
    const frames: SpinImage[] = Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4
      const lobeX = Math.round(13 * Math.cos(a))
      const lobeY = Math.round(13 * Math.sin(a))
      return mask((x, y) => {
        const u = x - 48
        const v = y - 48
        const body = (u * u) / (27 * 27) + (v * v) / (19 * 19) <= 1
        const lobe = Math.hypot(u - lobeX, v - lobeY) <= 9
        return body || lobe
      })
    })
    const reversed = [...frames].reverse()
    let result: Awaited<ReturnType<typeof buildSpin>> | undefined
    result = await buildSpin(design, reversed, capture)
    expect(Math.min(...result.scores)).toBeGreaterThanOrEqual(0.8)
  }, 30000)
})

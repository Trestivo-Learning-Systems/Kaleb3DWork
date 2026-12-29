import { describe, expect, it } from 'vitest'
import { extractPhotoMask } from '../src/sculpt/photoMask'

function image(w: number, h: number, background: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 4 * (y * w + x),
        c = background(x, y)
      data[i] = c[0]
      data[i + 1] = c[1]
      data[i + 2] = c[2]
      data[i + 3] = 255
    }
  return data
}

function addRoundToy(data: Uint8Array, w: number, h: number, cx = 34, cy = 31, r = 14) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r ** 2) {
        const i = (y * w + x) * 4
        data[i] = 220
        data[i + 1] = 70
        data[i + 2] = 30
      }
    }
  return data
}

describe('extractPhotoMask', () => {
  it('finds an isolated object on neutral, dark, colored and gently graded backgrounds', () => {
    const backgrounds = [
      () => [244, 244, 240] as [number, number, number],
      () => [24, 28, 35] as [number, number, number],
      () => [48, 92, 150] as [number, number, number],
      (x: number, y: number) => [135 + x * 0.35, 168 + y * 0.28, 198 - x * 0.16] as [number, number, number],
    ]
    for (const bg of backgrounds) {
      const w = 72,
        h = 66,
        data = addRoundToy(image(w, h, bg), w, h)
      const result = extractPhotoMask(data, w, h)
      expect(result).toBeDefined()
      expect(result!.box).toEqual([20, 17, 29, 29])
      expect(result!.mask[31 * w + 34]).toBe(1)
      expect(result!.mask[1]).toBe(0)
      expect(result!.confidence).toBeGreaterThan(0.65)
    }
  })

  it('keeps a soft, low-contrast cast shadow outside the default silhouette', () => {
    const w = 72,
      h = 66,
      data = image(w, h, () => [240, 240, 240])
    for (let y = 42; y <= 54; y++)
      for (let x = 27; x <= 52; x++) {
        const dx = (x - 39) / 14,
          dy = (y - 48) / 7
        if (dx * dx + dy * dy <= 1) {
          const i = (y * w + x) * 4
          data[i] = 233
          data[i + 1] = 233
          data[i + 2] = 233
        }
      }
    addRoundToy(data, w, h)
    const result = extractPhotoMask(data, w, h)
    expect(result).toBeDefined()
    expect(result!.box).toEqual([20, 17, 29, 29])
  })

  it('preserves a real through-hole', () => {
    const w = 64,
      h = 64,
      data = image(w, h, () => [240, 240, 240])
    for (let y = 12; y <= 50; y++)
      for (let x = 13; x <= 49; x++) {
        if (x < 19 || x > 43 || y < 18 || y > 44) {
          const i = (y * w + x) * 4
          data[i] = 28
          data[i + 1] = 118
          data[i + 2] = 150
        }
      }
    const result = extractPhotoMask(data, w, h)
    expect(result).toBeDefined()
    expect(result!.mask[31 * w + 31]).toBe(0)
    expect(result!.mask[20 * w + 15]).toBe(1)
  })

  it('rejects cropped subjects, textured backgrounds and meaningful detached pieces', () => {
    const w = 64,
      h = 64
    const cropped = image(w, h, () => [242, 242, 242])
    for (let y = 12; y < 54; y++)
      for (let x = 0; x < 34; x++) {
        const i = (y * w + x) * 4
        cropped[i] = 30
        cropped[i + 1] = 110
        cropped[i + 2] = 180
      }
    expect(extractPhotoMask(cropped, w, h)).toBeUndefined()

    const busy = image(w, h, (x, y) => [x % 2 ? 20 : 235, y % 2 ? 35 : 220, (x + y) % 2 ? 30 : 230])
    expect(extractPhotoMask(busy, w, h)).toBeUndefined()

    const detached = addRoundToy(
      image(w, h, () => [245, 245, 245]),
      w,
      h,
      27,
      32,
      12,
    )
    for (let y = 23; y <= 29; y++)
      for (let x = 48; x <= 54; x++) {
        const i = (y * w + x) * 4
        detached[i] = 220
        detached[i + 1] = 70
        detached[i + 2] = 30
      }
    expect(extractPhotoMask(detached, w, h)).toBeUndefined()
  })

  it('treats sensitivity as a bounded foreground threshold control and validates inputs', () => {
    const w = 64,
      h = 64,
      data = image(w, h, () => [244, 244, 244])
    for (let y = 18; y < 46; y++)
      for (let x = 18; x < 46; x++) {
        const i = (y * w + x) * 4
        data[i] = 224
      }
    const low = extractPhotoMask(data, w, h, 0)
    const high = extractPhotoMask(data, w, h, 100)
    expect(high).toBeDefined()
    expect(low).toBeUndefined()
    expect(extractPhotoMask(data, w, h, 50)).toBeDefined()
    expect(extractPhotoMask(data, w, h, 1)).toBeUndefined()
    expect(extractPhotoMask(data, 481, h)).toBeUndefined()
    expect(extractPhotoMask(data, w, h, NaN)).toBeUndefined()
    expect(extractPhotoMask(new Uint8Array(12), 4, 4)).toBeUndefined()
  })
})

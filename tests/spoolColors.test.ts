import { describe, expect, it } from 'vitest'
import { photoSpoolColors, withSpoolColors } from '../src/picture/spoolColors'

const red = [230, 40, 42, 255]
const blue = [34, 76, 200, 255]
const white = [255, 255, 255, 255]
const side = 64

function pixels(paint: (x: number, y: number) => number[]) {
  const rgba = new Uint8ClampedArray(side * side * 4)
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) rgba.set(paint(x, y), (y * side + x) * 4)
  return rgba
}
const inside = (x: number, y: number) => x >= 14 && x < 52 && y >= 14 && y < 50

describe('Photo spool colors', () => {
  it('isolates a single red subject from a pale backdrop', () => {
    const rgba = pixels((x, y) => (inside(x, y) ? red : white))
    expect(photoSpoolColors(rgba, side, side, 4)).toEqual([{ hex: '#E6282A', label: 'Red' }])
  })

  it('returns distinguishable colors and respects a single slot', () => {
    const rgba = pixels((x, y) => (inside(x, y) ? (x < 37 ? red : blue) : white))
    const colors = photoSpoolColors(rgba, side, side, 4)
    expect(colors.map((color) => color.label)).toEqual(['Red', 'Blue'])
    expect(photoSpoolColors(rgba, side, side, 1)).toEqual(colors.slice(0, 1))
  })

  it('does not discard a white subject on transparency', () => {
    const rgba = pixels((x, y) => (inside(x, y) ? white : [0, 0, 0, 0]))
    expect(photoSpoolColors(rgba, side, side, 4)).toEqual([{ hex: '#FFFFFF', label: 'White' }])
  })

  it('declines uniform, disconnected and invalid images', () => {
    expect(
      photoSpoolColors(
        pixels(() => white),
        side,
        side,
        4,
      ),
    ).toEqual([])
    const separate = pixels((x, y) =>
      y >= 14 && y < 50 ? (x > 7 && x < 23 ? red : x > 39 && x < 55 ? blue : white) : white,
    )
    expect(photoSpoolColors(separate, side, side, 4)).toEqual([])
    expect(photoSpoolColors(separate, 200, side, 4)).toEqual([])
    expect(photoSpoolColors(separate, side, side, 0)).toEqual([])
  })

  it('adds opt-in colors without replacing the description or exceeding its limit', () => {
    const brief = 'Keep both round ears.'
    const palette = [{ hex: '#E6282A', label: 'Red' }]
    const appended = withSpoolColors(brief, palette, 850)
    expect(appended).toBe(brief + '\nSuggested spool colors: Red #E6282A.')
    expect(withSpoolColors(appended, palette, 850)).toBe(appended)
    expect(withSpoolColors(brief, palette, brief.length + 5)).toBe(brief)
  })
})

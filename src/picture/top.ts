import { checkArt, type Art } from './types'

// Top drawings are ordinary editable shapes. Only the local builder calculates coordinates.
export const mentionsTop = (text: string) =>
  /\b(?:bey[ -]?blades?|(?:battle|spinning|spin)[ -]+tops?)\b/i.test(text)
export const simpleTop = (text: string) =>
  mentionsTop(text) &&
  text.length <= 160 &&
  !/\b(?:two|pair|and another|fighting|arena|stadium|launcher|background|scene|vs|landscape|photo|cross.section|beyblades|tops)\b/i.test(
    text,
  )
export const starterTop = {
  rim: '#1867D6',
  accent: '#30D6ED',
  hub: '#FDAB27',
  fins: 5,
  emblem: 'bolt',
  direction: 'right',
}
export function drawTop(spec: unknown): Art {
  const invalid = (): never => {
    throw Error('Invalid top palette or style.')
  }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return invalid()
  const s = spec as Record<string, unknown>
  if (
    Object.keys(s).length !== 6 ||
    !Object.keys(starterTop).every((k) => Object.hasOwn(s, k)) ||
    ![s.rim, s.accent, s.hub].every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ||
    typeof s.fins !== 'number' ||
    !Number.isInteger(s.fins) ||
    s.fins < 3 ||
    s.fins > 8 ||
    (s.emblem !== 'bolt' && s.emblem !== 'star' && s.emblem !== 'diamond') ||
    (s.direction !== 'left' && s.direction !== 'right')
  )
    return invalid()
  const { rim, accent, hub, fins, direction, emblem } = spec as typeof starterTop
  const ink = '#142641',
    metal = '#537499',
    chrome = '#BDD8EB',
    white = '#F7FFFF'
  const layers: Art['layers'] = []
  const oval = (c: string, y: number, r: number, h: number) => layers.push(['oval', c, 500, y, r, h, 0])
  const poly = (c: string, ...points: number[]) => layers.push(['poly', c, ...points])
  const turn = direction === 'right' ? 1 : -1
  // Three-quarter view, visible tip, stepped underside and swept repeating vanes.
  poly(ink, 424, 664, 576, 664, 552, 786, 511, 862, 489, 862, 448, 786)
  poly(hub, 446, 707, 554, 707, 537, 784, 501, 842, 476, 770)
  poly(white, 466, 731, 481, 722, 495, 805, 478, 776)
  oval(ink, 672, 174, 95)
  oval(rim, 659, 167, 86)
  oval(ink, 595, 245, 126)
  oval(metal, 587, 236, 122)
  oval(chrome, 568, 234, 115)
  oval(ink, 525, 325, 160)
  oval(rim, 506, 318, 156)
  oval(ink, 471, 361, 181)
  oval(metal, 454, 356, 182)
  oval(chrome, 427, 354, 181)
  oval(ink, 410, 338, 173)
  oval(rim, 410, 304, 154)
  for (let i = 0; i < fins; i++) {
    const point = (r: number, t: number, depth = 0) => {
      const a = ((i + t) * Math.PI * 2) / fins - 0.42
      return [Math.round(500 + turn * r * Math.cos(a)), Math.round(402 + 0.55 * r * Math.sin(a) + depth)]
    }
    for (const dy of [31, 0]) {
      poly(
        ink,
        ...point(128, 0, dy),
        ...point(288, 0.01, dy),
        ...point(369, 0.24, dy),
        ...point(415, 0.74, dy),
        ...point(326, 0.55, dy),
        ...point(256, 0.78, dy),
        ...point(162, 0.97, dy),
      )
    }
    poly(
      rim,
      ...point(140, 0.06),
      ...point(283, 0.065),
      ...point(359, 0.265),
      ...point(396, 0.65),
      ...point(326, 0.49),
      ...point(250, 0.72),
      ...point(160, 0.92),
    )
    poly(
      accent,
      ...point(160, 0.18),
      ...point(290, 0.13),
      ...point(347, 0.28),
      ...point(382, 0.58),
      ...point(285, 0.33),
    )
    poly(chrome, ...point(180, 0.55), ...point(320, 0.4), ...point(255, 0.64), ...point(185, 0.83))
    poly(white, ...point(211, 0.17), ...point(287, 0.14), ...point(338, 0.255), ...point(278, 0.2))
  }
  oval(ink, 400, 194, 110)
  oval(hub, 386, 184, 104)
  oval(ink, 371, 153, 89)
  oval(metal, 367, 143, 82)
  oval(chrome, 350, 142, 79)
  oval(ink, 350, 124, 68)
  oval(rim, 350, 108, 58)
  if (emblem === 'bolt') poly(hub, 518, 299, 423, 358, 488, 358, 457, 405, 580, 337, 514, 337, 550, 299)
  else if (emblem === 'diamond') poly(hub, 500, 296, 592, 350, 500, 405, 408, 350)
  else
    poly(
      hub,
      ...Array.from({ length: 10 }, (_, i) => {
        const a = (Math.PI * i) / 5 - Math.PI / 2,
          r = i % 2 ? 45 : 99
        return [Math.round(500 + r * Math.cos(a)), Math.round(350 + 0.54 * r * Math.sin(a))]
      }).flat(),
    )
  return checkArt({ background: '#FFFFFF', layers }, false)
}

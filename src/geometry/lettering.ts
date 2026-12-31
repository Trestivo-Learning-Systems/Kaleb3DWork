import type ManifoldModule from 'manifold-3d'
import alphabet from './engraving.json'
type Wasm = Awaited<ReturnType<typeof ManifoldModule>>
type Options = {
  text?: string
  angle?: number
  x: number
  y: number
  z: number
  width: number
  depth: number
  height: number
}
type XY = [number, number]

/** Paths are generated from the bundled OFL font by scripts/lettering.py.
 * The engraved area is fitted by its ink bounds, including dots and descenders. */
export function letterSolid(wasm: Wasm, options: Options) {
  const { text, width, depth, height, angle = 0, x, y, z } = options
  if (typeof text !== 'string' || !/^[A-Za-z0-9 .+!?-]{1,18}$/.test(text) || !text.trim())
    throw Error('Type up to 18 letters, numbers, spaces or . + - ! ?')
  if (
    ![width, depth, height].every((n) => Number.isFinite(n) && n > 0 && n <= 210) ||
    ![x, y, z, angle].every(Number.isFinite) ||
    Math.abs(angle) > 360
  )
    throw Error('Check the letter size, position and rotation.')
  let pen = 0
  const paths: XY[][] = []
  let left = Infinity,
    right = -Infinity,
    bottom = Infinity,
    top = -Infinity
  for (const c of text.trim()) {
    const glyph = alphabet[c as keyof typeof alphabet]
    for (const loop of glyph.paths)
      paths.push(
        loop.map(([gx, gy]) => {
          const u = gx + pen
          left = Math.min(left, u)
          right = Math.max(right, u)
          bottom = Math.min(bottom, gy)
          top = Math.max(top, gy)
          return [u, gy] as XY
        }),
      )
    // Maintain spacing between projecting glyphs ('f', 'J') in a small print.
    pen += glyph.advance + 70
  }
  const radians = (angle * Math.PI) / 180,
    cs = Math.cos(radians),
    sn = Math.sin(radians)
  const outline = new wasm.CrossSection(
    paths.map((loop) =>
      loop.map(([a, b]) => {
        const u = width * ((a - left) / (right - left) - 0.5)
        const v = depth * ((b - bottom) / (top - bottom) - 0.5)
        return [x + u * cs - v * sn, y + u * sn + v * cs] as XY
      }),
    ),
  )
  try {
    const raised = outline.extrude(height)
    try {
      if (raised.isEmpty() || raised.volume() <= 0)
        throw Error('Those letters are too small. Make them wider.')
      return raised.translate(0, 0, z)
    } finally {
      raised.delete()
    }
  } finally {
    outline.delete()
  }
}

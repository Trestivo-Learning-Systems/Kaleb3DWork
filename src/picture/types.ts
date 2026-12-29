// A tiny data-only 2D scene. Commands are positional to keep the cost of
// returning detailed illustrations down. Never evaluate strings as SVG or JS.
export type Shape =
  | ['oval', string, number, number, number, number, number]
  | ['rect', string, number, number, number, number, number]
  | ['poly', string, ...number[]]
  | ['line', string, number, ...number[]]
  | ['curve', string, number, number, number, number, number, number, number, number, number]
export type Effect =
  ['replace', string, string, number] | ['brightness', number] | ['mirror'] | ['turn', number]
export type Art = { background: string; layers: (Shape | Effect)[] }
export type PictureRequest = { brief: string; image?: string; drawing?: Art; freeform?: boolean }
export function checkArt(input: unknown, overlay: boolean): Art {
  const fail = (): never => {
    throw Error('The drawing instructions did not match the studio tools.')
  }
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 2)
    return fail()
  const o = input as Record<string, unknown>
  const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  const num = (v: unknown, min = -1000, max = 2000) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
  if (overlay ? o.background !== 'photo' : !color(o.background)) return fail()
  if (!Array.isArray(o.layers) || !o.layers.length || o.layers.length > 96) return fail()
  let effects = 0
  for (const row of o.layers) {
    if (!Array.isArray(row) || !row.length || row.length > 66) return fail()
    const [op, c, ...a] = row
    if (op === 'replace' || op === 'brightness' || op === 'turn' || op === 'mirror') {
      if (!overlay || ++effects > 8) return fail()
      if (op === 'replace' && !(row.length === 4 && color(c) && color(a[0]) && num(a[1], 1, 255)))
        return fail()
      if (op === 'brightness' && !(row.length === 2 && num(c, -100, 100))) return fail()
      if (op === 'turn' && !(row.length === 2 && [1, 2, 3, -1].includes(c))) return fail()
      if (op === 'mirror' && row.length !== 1) return fail()
      continue
    }
    if (!color(c) || !a.every((v) => num(v))) return fail()
    switch (op) {
      case 'oval':
        if (a.length !== 5 || !num(a[2], 0.1, 1300) || !num(a[3], 0.1, 1300) || !num(a[4], -360, 360))
          return fail()
        break
      case 'rect':
        if (a.length !== 5 || !num(a[2], 0.1, 1400) || !num(a[3], 0.1, 1400) || !num(a[4], 0, 700))
          return fail()
        break
      case 'poly':
        if (a.length < 6 || a.length % 2) return fail()
        break
      case 'line':
        if (a.length < 5 || a.length % 2 !== 1 || !num(a[0], 0.1, 500)) return fail()
        break
      case 'curve':
        if (a.length !== 9 || !num(a[0], 0.1, 500)) return fail()
        break
      default:
        return fail()
    }
  }
  return { background: o.background as string, layers: o.layers as Art['layers'] }
}
export type LocalRequest = { prompt: string; image?: string; seed?: number; bold?: boolean }
export type PhotoRecord = {
  prompt: string
  seed: number
  ms: number
  kind: 'remix' | 'create'
  model: string
  steps: number
  strength?: number
}
export type LocalResult = { image: string; record: PhotoRecord }

import type ManifoldModule from 'manifold-3d'
type Wasm = Awaited<ReturnType<typeof ManifoldModule>>
type XY = [number, number]
export const resolution = 64
export function checkStamp(mask: unknown): asserts mask is string {
  if (
    typeof mask !== 'string' ||
    mask.length !== resolution ** 2 ||
    /[^01]/.test(mask) ||
    !mask.includes('1')
  )
    throw Error('Draw a mark in the stamp before using it.')
}

/** March around ink with the solid on the left. Midpoints are integer pairs in
 * a doubled grid. Diagonally touching pixels get distinct corners. The CCW
 * exterior and CW holes are essential to the solid kernel's positive fill. */
export function stampPaths(mask: string) {
  checkStamp(mask)
  const n = resolution,
    pitch = 2 * n + 5
  const ink = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < n && y < n && mask[x + (n - y - 1) * n] === '1'
  const point = (x: number, y: number) => (y + 2) * pitch + (x + 2)
  const edges = new Map<number, number>()
  for (let y = -1; y < n; y++)
    for (let x = -1; x < n; x++) {
      const p = [ink(x, y), ink(x + 1, y), ink(x + 1, y + 1), ink(x, y + 1)]
      if (p.every((v) => v === p[0])) continue
      const a = x * 2,
        b = y * 2
      const mid = [point(a + 1, b), point(a + 2, b + 1), point(a + 1, b + 2), point(a, b + 1)]
      for (let i = 0; i < 4; i++) {
        if (!p[i] || p[(i + 1) % 4]) continue
        let j = (i + 3) % 4
        while (p[j]) j = (j + 3) % 4
        edges.set(mid[i], mid[j])
      }
    }
  if (edges.size > 1900)
    throw Error('This stamp has lots of tiny edges. Thicken the lines or choose a simpler picture.')
  const paths: XY[][] = []
  while (edges.size) {
    const first = edges.keys().next().value!
    let key = first
    const path: XY[] = []
    do {
      const next = edges.get(key)
      if (next === undefined) throw Error('This outline is open. Try drawing the shape again.')
      path.push([key % pitch, Math.floor(key / pitch)])
      edges.delete(key)
      key = next
    } while (key !== first)
    if (paths.length >= 100) throw Error('Too many little dots. Use fewer, bigger shapes.')
    paths.push(
      path.filter(([x, y], i) => {
        const [a, b] = path[(i + path.length - 1) % path.length],
          [c, d] = path[(i + 1) % path.length]
        return (a - x) * (d - y) !== (b - y) * (c - x)
      }),
    )
  }
  return paths
}

export function stampSolid(
  wasm: Wasm,
  feature: {
    mask?: string
    x: number
    y: number
    z: number
    angle?: number
    width: number
    depth: number
    height: number
  },
) {
  const { mask, width, depth, height, angle = 0, x, y, z } = feature
  checkStamp(mask)
  const paths = stampPaths(mask)
  const all = paths.flat()
  const xs = all.map((v) => v[0]),
    ys = all.map((v) => v[1])
  const left = Math.min(...xs),
    bottom = Math.min(...ys)
  const w = Math.max(...xs) - left,
    h = Math.max(...ys) - bottom
  const cs = Math.cos((angle * Math.PI) / 180),
    sn = Math.sin((angle * Math.PI) / 180)
  const profile = new wasm.CrossSection(
    paths.map((path) =>
      path.map(([a, b]) => {
        const u = width * ((a - left) / w - 0.5),
          v = depth * ((b - bottom) / h - 0.5)
        return [x + u * cs - v * sn, y + u * sn + v * cs] as XY
      }),
    ),
  )
  try {
    const extrusion = profile.extrude(height)
    try {
      if (extrusion.isEmpty() || extrusion.volume() <= 0) throw Error('Try a bolder stamp.')
      return extrusion.translate(0, 0, z)
    } finally {
      extrusion.delete()
    }
  } finally {
    profile.delete()
  }
}

export function exampleStamp(name: 'Star' | 'Heart' | 'Paw') {
  const n = resolution
  let mask = ''
  for (let i = 0; i < n * n; i++) {
    const x = ((i % n) + 0.5 - n / 2) / (n * 0.39),
      y = (n / 2 - Math.floor(i / n) - 0.5) / (n * 0.39)
    if (name === 'Heart') {
      mask += (x * x + y * y - 1) ** 3 <= x * x * y ** 3 ? '1' : '0'
    } else if (name === 'Paw') {
      const inside = (u: number, v: number, a: number, b: number) =>
        ((Math.abs(x) - u) / a) ** 2 + ((y - v) / b) ** 2 <= 1
      mask +=
        inside(0.16, -0.45, 0.57, 0.45) ||
        inside(0, -0.13, 0.42, 0.36) ||
        inside(0.78, 0.24, 0.225, 0.32) ||
        inside(0.29, 0.68, 0.215, 0.34)
          ? '1'
          : '0'
    } else {
      const phase = Math.abs((Math.atan2(x, y) * 5) / (2 * Math.PI))
      const slope = Math.abs(phase - Math.round(phase)) * 2
      mask += Math.hypot(x, y) < 1.15 / (1 + slope * 1.2) ? '1' : '0'
    }
  }
  return mask
}

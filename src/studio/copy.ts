import type { Design, SculptForm } from '../contracts'
import type { Model } from '../geometry'
import type { ImportedObject } from '../remix/types'

/** Take a deep snapshot of the original print parts. Keep negative cavity
 * shells, part order, vertex indices and the original editable design. */
export function modelSnapshot(model: Model): ImportedObject {
  return {
    name: model.name,
    warnings: [...model.warnings],
    parts: model.parts.map(({ name, color, geometry }) => {
      const v = geometry.getAttribute('position')
      if (!geometry.index || !v || v.itemSize !== 3 || v.array.length !== v.count * 3)
        throw Error('This part needs an indexed mesh. Export your model and open that copy first.')
      return {
        name,
        color,
        positions: Float32Array.from(v.array),
        indices: Uint32Array.from(geometry.index.array),
      }
    }),
  }
}

/** Explicit conversion, kept as a draft until the new solid passes review.
 * All primitive origins are moved together so the lowest point sits at Z=0. */
export function asEditable(d: Design): Design {
  if (!d.parts?.length || d.kind !== 'custom' || d.sculpt) throw Error('Choose a custom shape plan first.')
  const floor = Math.min(...d.parts.map((p) => p.center[2] - p.size[2] / 2))
  const forms = d.parts.map(({ shape, size, center, color }, i): SculptForm => {
    const [x, y, z] = center
    const [a, b, h] = size
    const base = { label: shape.charAt(0).toUpperCase() + shape.slice(1) + ' ' + (i + 1), color }
    if (shape === 'cone') {
      const r = Math.min(a, b) / 2
      // End at a short printable cap, since a loft cannot contain a zero-radius row.
      const tip = Math.max(0.8, Math.min(r / 2, 1.5))
      return {
        ...base,
        shape: 'loft',
        sections: [
          [z - floor - h / 2, x, y, r, r],
          [z - floor + h / 2, x, y, tip, tip],
        ],
      }
    }
    return {
      ...base,
      shape: shape === 'sphere' ? 'ball' : shape,
      center: [x, y, z - floor],
      size: shape === 'cylinder' ? [Math.min(a, b), Math.min(a, b), h] : [a, b, h],
      ...(shape === 'box' ? { round: Math.min(1, Math.min(...size) * 0.08) } : {}),
    }
  })
  return {
    kind: 'custom',
    name: d.name.slice(0, 48),
    size: Math.max(40, d.size),
    color: d.color,
    accent: d.accent,
    sculpt: { palette: [d.color, d.accent, '#ffc64b', '#102d47'], forms },
    smoothCurves: true,
  }
}

import type { ImportedObject, MeshEdit, RemixPlan } from './types'
export const mm = (dims: number[]) => dims.map((v) => Number(v.toFixed(2))).join(' × ') + ' mm'
export function initialEdit(object: ImportedObject, dimensions: number[]): MeshEdit {
  const palette = [...new Set(object.parts.map((p) => p.color.toLowerCase()))].slice(0, 4)
  return {
    name:
      (object.name
        .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, 56) || 'Model') + ' remix',
    size: Math.max(1, Math.min(210, Math.max(...dimensions))),
    stretch: [1, 1, 1],
    turns: [0, 0, 0],
    mirror: false,
    colors: object.parts.map((p) =>
      palette.includes(p.color.toLowerCase()) ? p.color.toLowerCase() : palette[0],
    ),
    bottomCut: 0,
    base: 0,
  }
}
export function proposedEdit(edit: MeshEdit, change: RemixPlan['change']): MeshEdit {
  const { color, turn, hole, ...rest } = change
  const next = { ...edit, ...rest }
  if (color) {
    next.colors = edit.colors.map(() => color.toLowerCase())
    if (edit.features) next.features = edit.features.map((f) => ({ ...f, color: undefined }))
  }
  if (turn) {
    const i = 'xyz'.indexOf(turn)
    next.turns = [...edit.turns]
    next.turns[i] = (next.turns[i] + 1) % 4
  }
  if (hole === null) delete next.hole
  else if (hole) next.hole = hole
  return next
}
export type SavedRemix = {
  source: string
  object: ImportedObject
  edit: MeshEdit
  original: [number, number, number]
}

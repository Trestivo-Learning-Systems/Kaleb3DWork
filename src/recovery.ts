import { kinds } from './contracts'
import type { Project, Save } from './storage'
import { validateForm } from './geometry/sculpt'
import { checkArt } from './picture/types'
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const image = (v: unknown) => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)
const range = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
const triple = (v: unknown, lo: number, hi: number) =>
  Array.isArray(v) && v.length === 3 && v.every((n) => range(n, lo, hi))
// A bad autosave must not keep a user out of their other projects. Skip
// broken records on read, leaving the stored copies intact for recovery.
export function usableProject(input: unknown): input is Project {
  try {
    const p = input as Project
    const d = p?.design
    if (
      !d ||
      !kinds.includes(d.kind) ||
      typeof d.name !== 'string' ||
      !range(d.size, 20, 180) ||
      !color(d.accent) ||
      !color(d.color)
    )
      return false
    if ([d.text, p.brief, p.note].some((v) => v !== undefined && typeof v !== 'string')) return false
    if ([p.photo, p.reference, p.side].some((v) => v !== undefined && !image(v))) return false
    if ((d.kind === 'tile' || p.trace) && !p.reference) return false
    if (
      d.parts !== undefined &&
      (!Array.isArray(d.parts) ||
        !d.parts.every(
          (a) =>
            a &&
            triple(a.center, -200, 200) &&
            triple(a.size, 0, 200) &&
            ['box', 'sphere', 'cylinder', 'cone'].includes(a.shape) &&
            Number.isInteger(a.color) &&
            a.color >= 0 &&
            a.color <= 3,
        ))
    )
      return false
    if (d.sculpt !== undefined) {
      const s = d.sculpt
      if (
        !Array.isArray(s.palette) ||
        s.palette.length !== 4 ||
        !s.palette.every(color) ||
        !Array.isArray(s.forms) ||
        !s.forms.length ||
        s.forms.length > 32
      )
        return false
      for (const form of s.forms) validateForm(form)
    }
    if (p.scan !== undefined) {
      const s = p.scan
      if (
        !p.trace ||
        d.kind !== 'custom' ||
        !Array.isArray(s.photos) ||
        !range(s.photos.length, 4, 24) ||
        !s.photos.every(image) ||
        !range(s.elevation, 0, 35) ||
        !range(s.sensitivity, 0, 100) ||
        !range(s.distance, 2, 20) ||
        !range(s.trim ?? 0, 0, 30) ||
        typeof s.reverse !== 'boolean' ||
        (s.cropped !== undefined && typeof s.cropped !== 'boolean')
      )
        return false
    }
    if (p.drawing !== undefined) checkArt(p.drawing, p.drawing.background === 'photo')
    if (
      p.renderInfo !== undefined &&
      (typeof p.renderInfo.prompt !== 'string' || !Number.isFinite(p.renderInfo.seed))
    )
      return false
    return true
  } catch {
    return false
  }
}
export function usableSave(item: Save) {
  return item && typeof item.id === 'string' && Number.isFinite(item.date) && usableProject(item.project)
}
export function lastProject(items: Save[], quick: string | null) {
  const backup = items.find((s) => s.id === 'working')?.project
  if (quick) {
    try {
      const draft: unknown = JSON.parse(quick)
      if (usableProject(draft)) return { draft, damaged: false }
    } catch {
      /* Use the independent IndexedDB checkpoint. */
    }
    return { draft: backup, damaged: true }
  }
  return { draft: backup, damaged: false }
}

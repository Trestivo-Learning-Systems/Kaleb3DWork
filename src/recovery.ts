import { kinds } from './contracts'
import type { Project, Save } from './storage'
import { validateForm } from './geometry/sculpt'
import { validPhotoFit } from './geometry/photoLattice'
import { checkArt } from './picture/types'
const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const image = (v: unknown) => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v)
const jpegPrefix = 'data:image/jpeg;base64,'
function jpeg(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 4_000_000 || !v.startsWith(jpegPrefix)) return false
  const encoded = v.slice(jpegPrefix.length)
  return encoded.startsWith('/9j/') && encoded.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
}
const extraPhotos = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
function usableOtherPhotos(v: unknown): v is Project['otherPhotos'] {
  return (
    v === undefined ||
    (extraPhotos(v) &&
      Object.keys(v).every(
        (key) => (key === 'front' || key === 'rear') && (v[key] === undefined || jpeg(v[key])),
      ))
  )
}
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
      (d.smoothCurves !== undefined && typeof d.smoothCurves !== 'boolean') ||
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
    return usableOtherPhotos(p.otherPhotos) && (d.photoFit === undefined || !!validPhotoFit(d))
  } catch {
    return false
  }
}
export function usableSave(item: Save) {
  return item && typeof item.id === 'string' && Number.isFinite(item.date) && usableProject(item.project)
}
export function recoverProject(input: unknown): Project | undefined {
  if (usableProject(input)) return input
  const project = input as Project | null
  if (!project?.design) return undefined
  // Keep the raw checkpoint available and strip only invalid optional data.
  const { photoFit, ...base } = project.design
  const { otherPhotos: optionalPhotos, ...core } = project
  const photos: Project['otherPhotos'] = {}
  if (extraPhotos(optionalPhotos)) {
    for (const direction of ['front', 'rear'] as const) {
      const uri = optionalPhotos[direction]
      if (jpeg(uri)) photos[direction] = uri
    }
  }
  const editable = {
    ...core,
    design: photoFit === undefined || validPhotoFit(project.design) ? project.design : base,
    ...(Object.keys(photos).length ? { otherPhotos: photos } : {}),
  }
  if (usableProject(editable)) return editable
}
export function recoverSave(input: unknown): Save | undefined {
  const item = input as Save | null
  if (!item || typeof item.id !== 'string' || !Number.isFinite(item.date)) return undefined
  const project = recoverProject(item.project)
  if (project) return project === item.project ? item : { ...item, project }
}
export function lastProject(items: Save[], quick: string | null) {
  const backup = recoverProject(items.find((s) => s.id === 'working')?.project)
  if (quick) {
    try {
      const draft: unknown = JSON.parse(quick)
      const recovered = recoverProject(draft)
      if (recovered) return { draft: recovered, damaged: recovered !== draft }
    } catch {
      /* Use the independent IndexedDB checkpoint. */
    }
    return { draft: backup, damaged: true }
  }
  return { draft: backup, damaged: false }
}

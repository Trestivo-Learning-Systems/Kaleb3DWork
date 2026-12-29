import catalog from './catalog.json'
import type { TopMaterial } from '../ad5x'
import type { ImportedObject, MeshEdit, ModelFile } from '../remix/types'

export type Sample = {
  id: string
  name: string
  family: string
  material: TopMaterial
  note: string
  color: string
  dimensions: number[]
  bytes: number
  sha256: string
  axis?: number[]
  tuneRadius?: number
}
export const samples = catalog as Sample[]
export const findSample = (id?: string) => (id ? samples.find((s) => s.id === id) : undefined)
export const arena = (s: Sample) => s.id.startsWith('arena-')
export const preview = (s: Sample) => './assets/sample-' + s.id + '.png'
export async function sampleFile(item: Sample, signal: AbortSignal): Promise<ModelFile> {
  if (findSample(item.id) !== item) throw Error('Pick a sample from this library.')
  const r = await fetch('./assets/sample-' + item.id + '.gz', { signal })
  if (!r.ok || !r.body) throw Error('I couldn’t find this piece. Try installing the full kit again.')
  const reader = r.body.pipeThrough(new DecompressionStream('gzip')).getReader()
  const data = new Uint8Array(item.bytes)
  let i = 0
  for (;;) {
    const b = await reader.read()
    if (b.done) break
    if (i + b.value.length > data.length) {
      await reader.cancel()
      throw Error('This sample is damaged.')
    }
    data.set(b.value, i)
    i += b.value.length
  }
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
  if (i !== data.length || hash !== item.sha256)
    throw Error('This piece did not match the original. Reinstall the full kit.')
  return { name: item.name + '.stl', data }
}
export function sampleObject(s: Sample, obj: ImportedObject): ImportedObject {
  if (obj.parts.length !== 1) throw Error('This sample should have exactly one piece.')
  return {
    ...obj,
    sampleId: s.id,
    name: s.name,
    parts: [{ ...obj.parts[0], name: s.name, color: s.color }],
    warnings: [s.note],
  }
}
export function adjustment(s: Sample) {
  if (s.id === 'arena-mech')
    return {
      label: 'Mech height',
      hint: 'Grow the armor above the dock. The sliding foot stays the same.',
      min: -10,
      max: 15,
    }
  if (s.family === 'Arena · Walls')
    return {
      label: 'Wall height',
      hint: 'Change all six walls by the same amount for a level rim. The tab width stays the same.',
      min: -10,
      max: 15,
    }
  if (s.tuneRadius && s.axis?.length === 2)
    return {
      label: 'Rim reach',
      hint: 'Stretch just the outside band. Keep the center socket the same size. Check balance with a slow hand spin.',
      min: -10,
      max: 15,
    }
}
export function changedFit(edit: MeshEdit, original: number[]) {
  return (
    Math.abs(edit.size - Math.max(...original)) > 0.001 ||
    edit.mirror ||
    edit.stretch.some((x) => x !== 1) ||
    edit.bottomCut !== 0 ||
    edit.base !== 0 ||
    !!edit.hole
  )
}
// Operate in the original part frame. Moving the rim must never rescale the socket.
export function tunePart(obj: ImportedObject, value: number): ImportedObject {
  const sample = findSample(obj.sampleId)
  const mode = sample && adjustment(sample)
  if (
    !sample ||
    !mode ||
    !Number.isInteger(value) ||
    value < mode.min ||
    value > mode.max ||
    obj.parts.length !== 1
  )
    throw Error('Pick a smaller adjustment from the sample slider.')
  const part = obj.parts[0],
    p = part.positions.slice()
  for (let i = 0; i < p.length; i += 3) {
    if (sample.tuneRadius && sample.axis) {
      const dx = p[i] - sample.axis[0],
        dy = p[i + 1] - sample.axis[1],
        r = Math.hypot(dx, dy)
      const fixed = sample.tuneRadius * 0.85
      if (r > fixed) {
        const delta = ((r - fixed) * value) / 100 / r
        p[i] += dx * delta
        p[i + 1] += dy * delta
      }
    } else {
      const fixed = sample.id === 'arena-mech' ? 17 : 0
      p[i + 2] += (Math.max(0, p[i + 2] - fixed) * value) / 100
    }
  }
  return { ...obj, parts: [{ ...part, positions: p }] }
}

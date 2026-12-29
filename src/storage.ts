import { recoverSave } from './recovery'
import type { Design } from './contracts'
export type Project = {
  design: Design
  photo?: string
  renderInfo?: import('./picture/types').PhotoRecord
  drawing?: import('./picture/types').Art
  brief?: string
  reference?: string
  side?: string
  otherPhotos?: { front?: string; rear?: string }
  view?: 'front' | 'angle'
  note?: string
  trace?: boolean
  scan?: import('./sculpt/scan').ScanSet
  rounded?: { depth: number; contrast: number; fill?: boolean }
}
export type Save = { id: string; date: number; project: Project }
const open = () =>
  new Promise<IDBDatabase>((ok, fail) => {
    const req = indexedDB.open('kaleb-studio-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((done, fail) => {
      const tx = db.transaction('projects', mode),
        req = run(tx.objectStore('projects'))
      tx.oncomplete = () => done(req.result)
      tx.onabort = tx.onerror = () => fail(tx.error)
    })
  } finally {
    db.close()
  }
}
export const shelf = async (skipped?: () => void) => {
  const records = (await transaction('readonly', (s) => s.getAll())) as Save[]
  const good = records.map(recoverSave).filter((item): item is Save => !!item)
  if (good.length !== records.length) skipped?.()
  return good.sort((a, b) => b.date - a.date)
}
export const saveProject = (project: Project, id = crypto.randomUUID() as string) =>
  transaction('readwrite', (s) => s.put({ id, date: Date.now(), project }))
export const forget = (id: string) => transaction('readwrite', (s) => s.delete(id))

export async function jpeg(input: string | File) {
  if (
    typeof input !== 'string' &&
    (!['image/png', 'image/jpeg', 'image/webp'].includes(input.type) || input.size > 12 * 1024 * 1024)
  )
    throw Error('Choose a JPG, PNG or WebP under 12 MB.')
  const img = new Image(),
    url = typeof input === 'string' ? input : URL.createObjectURL(input)
  try {
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas'),
      ratio = Math.min(1, 1024 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * ratio))
    canvas.height = Math.max(1, Math.round(img.height * ratio))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f2f7fa'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.91)
  } finally {
    if (typeof input !== 'string') URL.revokeObjectURL(url)
  }
}
export function imageBytes(uri: string) {
  return Uint8Array.from(atob(uri.split(',')[1]), (c) => c.charCodeAt(0))
}

import type { SavedRemix } from './edits'
export type Listing = { id: string; name: string; time: number; source: string; size: string }
async function library<T>(
  write: boolean,
  job: (store: IDBObjectStore, index: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('kaleb3d.modelCopies', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('models')
      r.result.createObjectStore('index')
    }
    r.onerror = () => no(Error('Could not open your model copies.'))
    r.onsuccess = () => ok(r.result)
  })
  try {
    return await new Promise<T>((ok, no) => {
      const tx = db.transaction(['models', 'index'], write ? 'readwrite' : 'readonly')
      tx.onabort = () => no(Error('Could not update your copies. Check free space on this PC.'))
      let result: IDBRequest<T>
      try {
        result = job(tx.objectStore('models'), tx.objectStore('index'))
      } catch (e) {
        tx.abort()
        no(e)
        return
      }
      tx.oncomplete = () => ok(result.result)
    })
  } finally {
    db.close()
  }
}
export const listCopies = async () =>
  ((await library(false, (_, index) => index.getAll())) as Listing[]).sort((a, b) => b.time - a.time)
export const loadCopy = (id: string): Promise<SavedRemix> => library(false, (s) => s.get(id))
export const saveCopy = async (
  { source, edit, object, original }: SavedRemix,
  size: string,
  draft = false,
) => {
  const id = draft ? 'draft' : crypto.randomUUID()
  await library(true, (s, index) => {
    index.put(
      { id, name: draft ? 'Last edit · ' + edit.name : edit.name, time: Date.now(), source, size },
      id,
    )
    return s.put({ source, edit, object, original }, id)
  })
}
export const deleteCopy = (id: string) =>
  library(true, (s, index) => {
    index.delete(id)
    return s.delete(id)
  })

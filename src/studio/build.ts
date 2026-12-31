import type { Design } from '../contracts'
import type { Model } from '../geometry'
import { unpack } from '../remix/transport'

export function previewModel(design: Design, signal?: AbortSignal): Promise<Model> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      worker.terminate()
    }
    const fail = (reason: string) => {
      stop()
      reject(new Error(reason))
    }
    const abort = () => fail('Stopped building this preview.')
    const timer = setTimeout(() => fail('Preview took too long. Try fewer shapes.'), 90000)
    if (signal?.aborted) return abort()
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) return reject(new Error(data.error))
      try {
        resolve(unpack(data.model))
      } catch (e) {
        reject(e)
      }
    }
    worker.onerror = () => fail('The 3D preview could not start. Close other previews and try again.')
    try {
      worker.postMessage(design)
    } catch {
      fail('I could not read this design. Try a new shape.')
    }
  })
}

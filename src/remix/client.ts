import type { Printer } from '../print/profiles'
import type { Model } from '../geometry'
import { pack, type Job, type Result } from './transport'
export function processJob<J extends Job>(job: J, signal?: AbortSignal): Promise<Result<J>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      worker.terminate()
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
    const fail = (message: string) => {
      stop()
      reject(Error(message))
    }
    const cancel = () => fail('Canceled. Your model is unchanged.')
    const timer = setTimeout(() => fail('This model took too long. Try opening a smaller part.'), 120000)
    if (signal?.aborted) return cancel()
    signal?.addEventListener('abort', cancel)
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = () => fail('This model could not be processed. Try a smaller file.')
    try {
      worker.postMessage(job)
    } catch {
      fail('Please try opening this file again.')
    }
  })
}
export async function sendCopy(
  model: Model,
  format: '3mf' | 'stl' | 'flash',
  printer: Printer,
  single = false,
  signal?: AbortSignal,
  sampleMaterial?: import('../ad5x').TopMaterial,
) {
  const data = await processJob(
    {
      kind: 'write',
      model: pack(model),
      format: format === 'stl' ? 'stl' : '3mf',
      single,
      printer,
      sampleMaterial,
    },
    signal,
  )
  if (signal?.aborted) return false
  return window.studio.deliver(model.name, format, data, true)
}

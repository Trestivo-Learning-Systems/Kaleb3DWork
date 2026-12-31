import { buildModel, exportStl } from '../geometry'
import { pack } from '../remix/transport'
import type { Design } from '../contracts'

self.onmessage = async ({ data }: MessageEvent<Design>) => {
  try {
    const model = await buildModel(data)
    if (data.sculpt) exportStl(model)
    const packed = pack(model)
    const buffers = new Set<ArrayBuffer>()
    for (const part of [...packed.parts.map((p) => p.geometry), packed.stlSolid]) {
      if (!part) continue
      buffers.add(part.positions.buffer as ArrayBuffer)
      buffers.add(part.indices.buffer as ArrayBuffer)
    }
    self.postMessage({ model: packed }, { transfer: [...buffers] })
  } catch (e) {
    self.postMessage({
      error: e instanceof Error ? e.message.slice(0, 650) : 'Try undoing your last change.',
    })
  }
}

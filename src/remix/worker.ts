import { readFile } from './readFile'
import { originalSize, editMesh, previewDetail } from './mesh'
import { initialEdit } from './edits'
import { finCoupon, finTrial } from '../print/fins'
import { pack, unpack, packMesh, unpackMesh, type Job } from './transport'
import { printerProject } from '../ad5x'
import { exportStl } from '../geometry'
async function run(job: Job) {
  if (job.kind === 'tool') return packMesh(await previewDetail(job.feature))
  if (job.kind === 'fins') {
    const solid = job.solid === 'coupon' ? (await finCoupon()).stlSolid! : unpackMesh(job.solid)
    const { model, ...result } = await finTrial(solid, job.pose, job.printer)
    return { ...result, model: pack(model) }
  }
  if (job.kind === 'read') return readFile(job.file, job.trail)
  if (job.kind === 'write') {
    const model = unpack(job.model)
    return job.format === 'stl'
      ? exportStl(model)
      : printerProject(model, job.printer, job.single, job.sampleMaterial)
  }
  const original = originalSize(job.object)
  const edit = job.edit || initialEdit(job.object, original)
  const model = await editMesh(job.object, edit)
  const longest = Math.max(...original)
  if (longest > 210 || longest < 1)
    model.warnings.unshift('I adjusted this model to fit. Check the size before you print it.')
  if (new Set(job.object.parts.map((p) => p.color.toLowerCase())).size > 4)
    model.warnings.unshift('This model uses more than four colors. Extra colors started as the first color.')
  return { original, edit, model: pack(model) }
}
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    self.postMessage({ result: await run(data) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message.slice(0, 350) : 'Try a different model.' })
  }
}

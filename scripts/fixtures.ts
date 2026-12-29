import sharp from 'sharp'
import { samplingSize, tileDesign, tileFromPixels } from '../src/geometry/tile'
import { ad5xProject } from '../src/ad5x'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { starter, templateKeys } from '../src/concept'
import { buildModel, exportStl, export3mf } from '../src/geometry'
import { measureMesh } from '../src/analysis'
import type { Design } from '../src/contracts'
const library = path.resolve(process.env.KALEB_MODEL_LIBRARY || '/Users/djame/Documents/3D Models')
const folder = path.join(
  library,
  'Kaleb3DWork',
  'AD5X Studio V1',
  'Working',
  new Date().toISOString().replace(/[:.]/g, '-'),
)
mkdirSync(folder, { recursive: true })
const examples: Array<[string, Design]> = templateKeys.map((k) => [k, starter(k)])
if (existsSync('src/demo.json'))
  examples.push(
    ...Object.entries(JSON.parse(readFileSync('src/demo.json', 'utf8')) as Record<string, Design>),
  )
examples.push(['robot-test', starter('robot')])
const picture = 'output/playwright/rocket-picture.jpg'
if (existsSync(picture)) examples.push(['tile', tileDesign])
const index: Record<string, unknown> = {}
for (const [id, d] of examples) {
  if (!/^[a-z0-9-]+$/.test(id)) throw Error('Invalid test id')
  const save = (ext: string, bytes: Uint8Array | string) => {
    writeFileSync(path.join(folder, id + '.' + ext), bytes, { flag: 'wx' })
    return createHash('sha256').update(bytes).digest('hex')
  }
  try {
    let registration
    let model
    if (id === 'tile') {
      const file = readFileSync(picture)
      const { width, height } = await sharp(file).metadata()
      const [w, h] = samplingSize(width, height, d.size)
      const rgba = await sharp(file).resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
      registration = {
        reference: save('jpg', file),
        crop: [0, 0, width, height],
        pixelGrid: [w, h],
        rgba: save('rgba', rgba),
        units: 'mm',
        longSide: d.size,
        orientation: 'Top of image is +Y. Dark pixels rise toward +Z. No hidden surfaces inferred.',
        recipe: 'Local heightfield on a 2 mm solid base, 2.4 mm contrast range.',
      }
      model = tileFromPixels(d, { width, height, rgba })
    } else model = await buildModel(d)
    index[id] = {
      registration,
      design: save('json', JSON.stringify(d, null, 2)),
      dimensions: model.dimensions,
      parts: id === 'robot-test' ? [model.design.color] : model.parts.map((p) => p.color),
      stl: save('stl', exportStl(model)),
      project: save('3mf', ad5xProject(model, id === 'robot-test')),
      measure: measureMesh(model),
    }
  } catch (e) {
    index[id] = { error: String(e) }
    process.exitCode = 1
  }
}
writeFileSync(path.join(folder, 'fixtures.json'), JSON.stringify(index, null, 2))
console.log(folder)

// Replay a local CPU silhouette fit without provider access.
// node --import tsx scripts/rebuild-fit.mts design.json gentle.cage.json new-output-directory
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { decodeSculpt } from '../desktop/ai/sculpt'
import { buildSculpt } from '../src/geometry/sculpt'
import { exportStl } from '../src/geometry'
import { ad5xProject } from '../src/ad5x'
import { measureMesh } from '../src/analysis'

const [source, field, output] = process.argv.slice(2)
if (!source || !field || !output || process.argv.length !== 5) {
  throw Error('Supply a design JSON, a photo grid JSON and a new output directory.')
}
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
async function input(path: string, limit: number) {
  const info = await stat(path)
  if (!info.isFile() || info.size > limit) throw Error('Unexpected input type or size.')
  const bytes = await readFile(path)
  return { value: JSON.parse(bytes.toString('utf8')), hash: digest(bytes) }
}

const plan = await input(source, 200_000)
const fieldData = await input(field, 5_000_000)
const raw = plan.value
if (raw?.kind !== 'custom' || !raw.sculpt || raw.heading) throw Error('Use an unrotated custom sculpture.')
const design = decodeSculpt(
  { name: raw.name, palette: raw.sculpt.palette, forms: raw.sculpt.forms },
  raw.size,
)
const grid = fieldData.value.grid ?? fieldData.value
const baseline = await buildSculpt(design)
const seed = digest(exportStl(baseline))
if (grid.stl !== seed) throw Error('This grid was fitted to a different source mesh.')
const calibrated = await buildSculpt(design, { grid, frame: baseline.planFrame! })
const stl = exportStl(calibrated)
const project = ad5xProject(calibrated)
const measurements = measureMesh(calibrated)
const receipt = {
  design: plan.hash,
  field: fieldData.hash,
  seed,
  stl: digest(stl),
  project: digest(project),
  dimensions: calibrated.dimensions,
  warnings: calibrated.warnings,
  measurements,
  sliced: false,
  printed: false,
}
await mkdir(output, { recursive: false })
for (const [name, bytes] of [
  ['model.stl', stl],
  ['model.3mf', project],
  ['receipt.json', JSON.stringify(receipt, null, 2) + '\n'],
] as const)
  await writeFile(join(output, name), bytes, { flag: 'wx' })
console.log('Rebuilt the sculpture. Inspect the contact patches and slice in Flash Studio before printing.')

// Generate a new, unsliced comparison from an existing STL in millimeters.
// All printer and file choices come from the local operator.
import { readFile, stat, mkdir, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { BufferGeometry, BufferAttribute } from 'three'
import { readFile as parse } from '../src/remix/readFile'
import { finCoupon, finTrial, trialStl, trialAllowed, poses, printPose, type Pose } from '../src/print/fins'
import { stock } from '../src/print/profiles'
import { ad5xProject } from '../src/ad5x'
import { exportStl } from '../src/geometry'

const [input, dir, machine, nozzle, angle, ...other] = process.argv.slice(2)
if (
  !input ||
  !dir ||
  !['ad5x', 'x2d'].includes(machine) ||
  !['0.2', '0.25', '0.4', '0.6'].includes(nozzle) ||
  !Object.hasOwn(poses, angle) ||
  other.length
)
  throw Error(
    'Usage: node --import tsx scripts/fin-trial.mts <part.stl|--coupon> <new-folder> <ad5x|x2d> <nozzle-mm> <flat|left|right|front|back>',
  )
const printer =
  machine === 'ad5x'
    ? { ...stock, nozzle: Number(nozzle) }
    : {
        ...stock,
        name: 'X2D',
        id: 'x2d',
        width: 256,
        depth: 256,
        height: 261,
        slots: 2,
        nozzle: Number(nozzle),
        slicer: 'other' as const,
      }
if (
  input !== '--coupon' &&
  (extname(input).toLowerCase() !== '.stl' || (await stat(input)).size > 64 * 1024 * 1024)
)
  throw Error('Select an STL in mm up to 64 MB.')
const source = input !== '--coupon' ? await readFile(input) : exportStl(await finCoupon())
const decoded = await parse({ name: 'Source.stl', data: source })
if (!('objects' in decoded)) throw Error('Select one solid STL.')
const part = decoded.objects[0].parts[0]
const g = new BufferGeometry()
g.setAttribute('position', new BufferAttribute(part.positions, 3))
g.setIndex(new BufferAttribute(part.indices, 1))
const pose = angle as Pose
const { model, ...r } = await finTrial(g, pose, printer)
const bare = printPose(g, pose),
  allowed = trialAllowed(r)
const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
const files: Record<string, Uint8Array> = { 'bare.stl': exportStl(bare) }
if (input === '--coupon') files['reference.stl'] = source
if (allowed) files['with-fins.stl'] = trialStl({ model, ...r })
if (machine === 'ad5x' && nozzle === '0.4') {
  files['bare.3mf'] = ad5xProject(bare, true)
  if (allowed) files['with-fins.3mf'] = ad5xProject(model, true)
}
const report = {
  input: basename(input),
  sourceHash: hash(source),
  printer,
  pose,
  allowed,
  ...r,
  hashes: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, hash(b)])),
  engineHashes: Object.fromEntries(
    await Promise.all(
      [
        'scripts/fin-trial.mts',
        'src/print/fins.ts',
        'src/print/finPlacement.ts',
        'src/geometry/index.ts',
        'src/analysis.ts',
        'src/ad5x.ts',
      ].map(async (n) => [n, hash(await readFile(n))]),
    ),
  ),
  nativeSlice: 'unchecked',
  physicalTest: 'untested',
  note: 'One-color trial only. Check profile, clearances, support coverage and removal. AD5X 0.4 mm projects start with PLA and tree supports enabled. Only change supports on a copy.',
}
await mkdir(dir)
for (const [name, bytes] of Object.entries(files)) await writeFile(join(dir, name), bytes, { flag: 'wx' })
await writeFile(join(dir, 'trial.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log({
  dir,
  pose,
  allowed,
  fins: r.fins.length,
  finished: r.finished,
  bare: r.bare,
  withFins: r.withFins,
})

// Export reviewed sample meshes through the same path used by the editor.
import path from 'node:path'
import os from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { samples, sampleObject, adjustment, arena } from '../src/samples/library'
import { readFile } from '../src/remix/readFile'
import { editMesh, originalSize } from '../src/remix/mesh'
import { initialEdit } from '../src/remix/edits'
import { stock, checkSize } from '../src/print/profiles'
import { printerProject } from '../src/ad5x'
import { exportStl } from '../src/geometry'
import assert from 'node:assert/strict'
const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const base = path.resolve(
  process.env.KALEB_MODEL_LIBRARY || path.join(os.homedir(), 'Documents', '3D Models'),
  'Kaleb3DWork/AD5X Samples/Working',
)
mkdirSync(base, { recursive: true })
const output = mkdtempSync(path.join(base, 'run-'))
console.log(output)
const projects = []
let failures = 0

for (const s of samples) {
  try {
    const bytes = readFileSync('public/assets/sample-' + s.id + '.gz')
    const data = gunzipSync(bytes)
    assert.equal(hash(data), s.sha256)
    const result = await readFile({ name: s.id + '.stl', data })
    assert('objects' in result && result.objects.length === 1)
    const obj = sampleObject(s, result.objects[0])
    const original = originalSize(obj)
    const mode = adjustment(s)
    const extra = !!mode

    for (const tune of extra ? [0, 15, -10] : [0]) {
      const edit = initialEdit(obj, original)
      edit.name = s.name
      edit.tune = tune
      const model = await editMesh(obj, edit)
      assert(checkSize(stock, model.dimensions).fits)
      if (!tune)
        assert.deepEqual(
          model.dimensions.map((n) => +n.toFixed(2)),
          s.dimensions,
        )
      const file =
        s.id +
        (tune === 0
          ? ''
          : arena(s)
            ? tune > 0
              ? '-taller'
              : '-shorter'
            : tune > 0
              ? '-wider-rim'
              : '-narrower-rim')
      const stl = exportStl(model)
      const project = printerProject(model, stock, false, s.material)
      writeFileSync(path.join(output, file + '.3mf'), project)
      writeFileSync(path.join(output, file + '.stl'), stl)
      projects.push({
        file,
        id: s.id,
        material: s.material,
        dimensions: model.dimensions,
        tune,
        stl: hash(stl),
        project: hash(project),
        source: hash(bytes),
      })
      console.log('PASS', file)
    }
  } catch (e) {
    console.error('FAIL', s.id, String(e).slice(0, 300))
    failures++
  }
}
writeFileSync(path.join(output, 'projects.json'), JSON.stringify({ projects, failures }, null, 2))
assert.equal(failures, 0)

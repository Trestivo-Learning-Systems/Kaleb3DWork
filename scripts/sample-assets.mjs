// The public release carries these assets separately from the Git source history.
import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { unzipSync, zipSync } from 'fflate'
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const hash = (b) => createHash('sha256').update(b).digest('hex')
const catalog = read('src/samples/catalog.json')
const version = read('package.json').version
const file = 'release/Workbench-Samples-' + version + '.zip'
const restore = process.argv[2] === 'restore'
const root = process.argv[2] === 'dist' ? 'dist/ui/assets' : 'public/assets'
const expected = catalog.flatMap((s) => ['sample-' + s.id + '.gz', 'sample-' + s.id + '.png'])
const max = 110 * 1024 * 1024
let remaining = max
const restored = restore
  ? unzipSync(fs.readFileSync(process.argv[3] || file), {
      filter: (entry) => {
        assert(expected.includes(entry.name) && entry.originalSize > 0)
        remaining -= entry.originalSize
        assert(remaining >= 0)
        return true
      },
    })
  : null
const entries = {}
for (const s of catalog) {
  assert(/^[a-z0-9-]+$/.test(s.id) && s.bytes <= 50_000_084)
  const base = 'sample-' + s.id
  for (const ext of ['.png', '.gz']) {
    const name = base + ext
    const data = restored ? restored[name] : fs.readFileSync(path.join(root, name))
    assert(data?.length, name)
    if (ext === '.png') assert.equal(hash(data), s.previewHash, name)
    else {
      const bytes = gunzipSync(data, { maxOutputLength: s.bytes })
      assert.equal(bytes.length, s.bytes)
      assert.equal(hash(bytes), s.sha256, name)
    }
    entries[name] = data
  }
}
if (restore) for (const [name, data] of Object.entries(entries)) fs.writeFileSync(path.join(root, name), data)
const actual = fs.readdirSync(root).filter((f) => /^sample-.*\.(gz|png)$/.test(f))
assert.deepEqual(actual.sort(), expected.sort(), 'Unexpected files in the sample library')
if (process.argv[2] === 'pack') {
  const data = zipSync(entries, { level: 0 })
  assert(data.length < max)
  fs.writeFileSync(file, data)
  console.log(file, hash(data))
}
console.log(catalog.length, 'sample meshes and previews match their catalog.')

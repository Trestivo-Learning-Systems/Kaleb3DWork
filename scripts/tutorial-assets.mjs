// The installed family-v1 library remains immutable between releases. Only the
// eight named music editions travel inside both application archives.
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { tsImport } from 'tsx/esm/api'

const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
const lessons = read('src/tutorials/lessons.json')
const catalog = read('docs/tutorial-videos.json').videos
const { retainedSpec } = await tsImport('../desktop/retainedAssets.ts', import.meta.url)
export const legacy = retainedSpec.videos.map(({ name }) => 'dist/ui/assets/' + name)
export const editions = lessons.map(({ file }) => 'dist/ui/assets/' + file)
export function checkTutorials() {
  const proof = read('output/verification/tutorial-media.json')
  const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
  assert.equal(lessons.length, 8)
  assert.deepEqual(
    lessons.map(({ id }) => id),
    Object.keys(catalog),
  )
  const assets = 'dist/ui/assets/'
  const media = readdirSync(assets)
    .filter((s) => /\.(webm|mov|mp4|mkv)$/i.test(s))
    .map((name) => assets + name)
  assert.deepEqual(media.sort(), [...legacy, ...editions].sort(), 'Check the set of bundled lessons')
  for (const { name, sha256 } of retainedSpec.videos) {
    assert.equal(hash(assets + name), sha256, name)
    assert.equal(hash('public/assets/' + name), sha256, name)
  }
  for (const { file, id } of lessons) {
    assert.match(file, /^lesson-[a-z]+\.webm$/)
    assert.equal(file, 'lesson-' + id + '.webm')
    assert.equal(proof[id].mp4, catalog[id].sha256)
    assert.equal(hash(assets + file), proof[id].webm)
    assert(proof[id].checks.decoded && Object.values(proof[id].checks).every(Boolean))
  }
}

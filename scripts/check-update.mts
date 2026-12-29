/** Test the published public feed, including actual bytes. Never start an installer. */
import { strict as assert } from 'node:assert'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { latest, verifyDownload, download, newer, releaseRoot } from '../desktop/updateFeed'
const base = await mkdtemp(path.join(tmpdir(), 'kaleb-public-check-'))
try {
  const expected = JSON.parse(await readFile('output/verification/core.json', 'utf8'))
  const release = await latest()
  assert.equal(release.version, expected.version)
  assert.equal(release.bytes, expected.bytes)
  assert.equal(release.sha256, expected.sha256)
  assert.equal(release.file, expected.artifact)
  assert(!newer(release.version, expected.version))
  assert(newer(release.version, '0.5.1'))
  const { file } = await download(release, base, new AbortController().signal, () => {})
  await verifyDownload(release, file)
  const results = {
    checked: new Date().toISOString(),
    status: 'passed',
    origin: releaseRoot,
    ...release,
    signature: true,
    download: true,
    secondRead: true,
    executed: false,
  }
  await writeFile('output/verification/public-update.json', JSON.stringify(results, null, 2))
  console.log(results)
} finally {
  await rm(base, { recursive: true, force: true })
}

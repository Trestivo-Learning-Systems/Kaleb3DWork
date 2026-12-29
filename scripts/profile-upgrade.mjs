// Exercise old -> new Chromium storage in an isolated, credential-free profile.
import { _electron } from 'playwright'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
const source = path.resolve(process.argv[2])
const target = path.resolve('release/core/win-unpacked/resources/app.asar')
const tmp = await mkdtemp(path.join(os.tmpdir(), 'workbench-upgrade-'))
const user = path.join(tmp, 'first')
let app
async function run(asar, profile) {
  app = await _electron.launch({ args: ['--user-data-dir=' + profile, asar] })
  const p = await app.firstWindow()
  await p.locator('.device').waitFor()
  return p
}
const result = {
  status: 'started',
  before: createHash('sha256')
    .update(await readFile(source))
    .digest('hex'),
  after: createHash('sha256')
    .update(await readFile(target))
    .digest('hex'),
}
try {
  const p = await run(source, user)
  assert.equal(await p.title(), process.argv[3] === 'workbench' ? 'Kaleb’s 3D Workbench' : 'Kaleb3DWork')
  await p.getByRole('button', { name: 'Rocket', exact: true }).click()
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await p.getByText('Saved to My builds', { exact: true }).waitFor()
  await p.getByTitle('Set up spools').click()
  await p.getByPlaceholder('Example: sky blue').fill('Ocean blue')
  await p.getByRole('button', { name: 'Done', exact: true }).click()
  await app.close()
  const q = await run(target, user)
  assert.equal(await q.title(), 'Kaleb’s 3D Workbench')
  await q.getByRole('button', { name: 'My builds', exact: true }).click()
  await q.locator('.savedGrid').getByText('Rocket', { exact: true }).first().waitFor({ timeout: 7000 })
  await q.getByRole('button', { name: 'Close', exact: true }).click()
  await q.locator('.device').click()
  assert.equal(await q.getByPlaceholder('Example: sky blue').inputValue(), 'Ocean blue')
  result.project = result.spool = true
  await app.close()
  const r = await run(target, path.join(tmp, 'second'))
  await r.getByRole('button', { name: 'My builds', exact: true }).click()
  await r.waitForTimeout(350)
  assert.equal(await r.locator('.savedGrid button').count(), 0)
  assert.equal(await r.evaluate(() => localStorage.getItem('kaleb3d.ad5x.spools.v1')), null)
  result.separateProfile = true
  result.status = 'passed'
  await writeFile('output/verification/profile-upgrade.json', JSON.stringify(result, null, 2))
  console.log(result)
} catch (e) {
  if (app?.windows()[0]) console.error((await app.windows()[0].locator('body').innerText()).slice(-490))
  throw e
} finally {
  await app?.close().catch(() => {})
  await rm(tmp, { recursive: true, force: true })
}

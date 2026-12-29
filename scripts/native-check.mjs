// Run the real local render pipeline in a fresh desktop profile. Never call an online provider.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'picture-check-'))
const asar = process.env.KALEB_ASAR
const start = async () => _electron.launch({ args: ['--user-data-dir=' + profile, asar || '.'] })
let app = await start()
const out = path.resolve('output/native')
fs.mkdirSync(out, { recursive: true })
const hash = (b) => createHash('sha256').update(b).digest('hex')
const record = {
  platform: process.platform,
  time: new Date().toISOString(),
  asar: asar ? hash(fs.readFileSync(asar)) : undefined,
  errors: [],
  files: {},
}
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(12000)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const shot = async (n) => p.screenshot({ path: path.join(out, n + '.png'), scale: 'css' })
  p.on('pageerror', (e) => record.errors.push(e.message))
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1366, 768)
    globalThis.attempts = 0
    globalThis.fetch = async () => {
      globalThis.attempts++
      throw Error('Unexpected network request')
    }
  })
  await p.locator('.picture img').waitFor()
  await click('Photo')
  await click('Create on this PC')
  await p
    .getByLabel('Local picture description')
    .fill(
      'A small round bright blue ceramic teapot with an orange handle and a yellow lid. Full object in the center on white, side view, product photography.',
    )
  const render = async (id, action) => {
    const begin = Date.now()
    await click(action)
    await btn('Stop drawing').waitFor()
    await p.waitForTimeout(500)
    await shot(id + '-progress')
    await p.locator('button:has-text("Keep picture"),[role="alert"]').first().waitFor({ timeout: 490000 })
    if (await p.getByRole('alert').count()) throw Error(await p.getByRole('alert').innerText())
    const img = p.getByAltText('Local result')
    await img.evaluate(async (el) => el.decode())
    const bytes = Buffer.from((await img.getAttribute('src')).split(',')[1], 'base64')
    const picture = sharp(bytes),
      meta = await picture.metadata(),
      stats = await picture.stats()
    assert.equal(meta.width, 512)
    assert.equal(meta.height, 512)
    assert(stats.channels.some((c) => c.stdev > 8))
    record.files[id] = { ms: Date.now() - begin, sha256: hash(bytes), width: meta.width, height: meta.height }
    fs.writeFileSync(path.join(out, id + '.jpg'), bytes)
    await shot(id + '-ready')
    await click('Keep picture')
    await btn('Edit picture').waitFor()
  }
  await click('Create on this PC')
  await click('Stop drawing')
  await btn('Create on this PC').waitFor()
  record.cancel = true
  await render('kettle', 'Create on this PC')
  await click('Photo')
  await p.locator('input[type=file]').setInputFiles(path.resolve('output/art/redraw.jpg'))
  await click('Edit picture')
  await click('Remix on this PC')
  await p
    .getByLabel('Local picture description')
    .fill(
      'A small toy miniature purple submarine, bright blue glass windows and a yellow lightning bolt, modeled in smooth plastic, detailed scale model, full side view from afar centered on plain white, product photo',
    )
  await render('remixed', 'Remix on this PC')
  record.network = await app.evaluate(() => globalThis.attempts)
  assert.equal(record.network, 0)
  await app.close()
  app = await start()
  const resumed = await app.firstWindow()
  await resumed.getByRole('button', { name: 'Edit picture', exact: true }).waitFor({ timeout: 11000 })
  const restored = await resumed.locator('.picture img').getAttribute('src')
  assert.equal(hash(Buffer.from(restored.split(',')[1], 'base64')), record.files.remixed.sha256)
  record.persisted = true
  await resumed.getByRole('button', { name: 'My builds', exact: true }).click()
  await resumed.getByText('Clear my current work', { exact: true }).click()
  await resumed.getByRole('button', { name: 'Clear current draft' }).click()
  await resumed.getByRole('button', { name: 'Clear draft now' }).click()
  await resumed.getByText('Sunny Robot', { exact: true }).first().waitFor()
  await app.close()
  app = await start()
  const blank = await app.firstWindow()
  await blank.getByText('Sunny Robot', { exact: true }).first().waitFor()
  await blank.waitForTimeout(700)
  assert.equal(await blank.getByRole('button', { name: 'Edit picture', exact: true }).count(), 0)
  record.cleared = true
  assert.deepEqual(record.errors, [])
  record.status = 'passed'
} catch (e) {
  record.status = 'failed'
  record.failure = String(e).slice(0, 420)
  await app
    .windows()[0]
    ?.screenshot({ path: path.join(out, 'failure.png'), scale: 'css' })
    .catch(() => {})
  process.exitCode = 1
} finally {
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(record, null, 2))
  console.log(record.status, record.failure || record.files)
  await app.close().catch(() => {})
  fs.rmSync(profile, { recursive: true, force: true })
}

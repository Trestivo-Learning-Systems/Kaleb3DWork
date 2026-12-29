// Isolated SubQ consent test. Only synthetic local renders and a stubbed provider.
import { _electron } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-review-'))
const archive = path.resolve('release/win-unpacked/resources/app.asar')
const log = { asar: sha(fs.readFileSync(archive)), cases: [], status: 'running' }
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, archive] })
try {
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(24000)
  await app.evaluate(({ safeStorage, session }) => {
    globalThis.realCount = 0
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, cb) => {
      globalThis.realCount++
      cb({ cancel: true })
    })
    Object.defineProperties(safeStorage, {
      isAsyncEncryptionAvailable: { value: async () => true },
      encryptStringAsync: { value: async () => Buffer.from('opaque-test-id') },
      decryptStringAsync: { value: async () => ({ result: 'isolated-spin-test', shouldReEncrypt: false }) },
    })
    globalThis.reviews = []
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body)
      const pictures = body.messages[1].content
        .filter((x) => x.type === 'image_url')
        .map((x) => x.image_url.url)
      globalThis.reviews.push({ url, pictures, max: body.max_tokens, redirect: opts.redirect })
      const truncated = globalThis.reviews.length === 2
      return Response.json({
        choices: [
          {
            finish_reason: truncated ? 'length' : 'stop',
            message: { content: truncated ? 'Truncated test advice' : 'Try a plain backdrop.' },
          },
        ],
      })
    }
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const shots = Array.from({ length: 12 }, (_, i) =>
    path.resolve('release/Spin practice/Dino ' + String(i + 1).padStart(2, '0') + '.png'),
  )
  await page.locator('.picture img').waitFor()
  await click('Settings')
  await page.getByLabel('New API key').fill('isolated-spin-test')
  assert(await page.getByLabel('Forget this key when the app closes').isChecked())
  await click('Save settings')
  await page.getByText('Settings saved', { exact: true }).waitFor()
  await click('Photo')
  await page.locator('input[type=file]').last().setInputFiles(shots[0])
  await click('Draft from photo')
  await click('Photo spin')
  await page.getByLabel('Add photos').setInputFiles(shots.slice(1))
  await page.locator('.photoScanOverlay').nth(11).waitFor()
  for (const n of [0, 1]) {
    await click('Build photo spin')
    const coach = page.locator('.scanCoach')
    await coach.waitFor()
    const promised = Number((await coach.innerText()).match(/photos 1 and (\d+)/)?.[1])
    assert(promised >= 2 && promised <= 12)
    const urls = await page
      .locator('.photoScanResultPhotos img')
      .evaluateAll((all) => all.map((img) => img.src))
    assert.equal(await app.evaluate(() => globalThis.reviews.length), n)
    await click('Ask SubQ')
    await coach.getByRole('status').waitFor()
    assert((await coach.innerText()).includes(n ? 'could not finish' : 'Try a plain backdrop.'))
    assert(!(await coach.innerText()).includes('Truncated test advice'))
    const reviews = await app.evaluate(() => globalThis.reviews)
    assert.equal(reviews.length, n + 1)
    const { url, pictures, max, redirect } = reviews[n]
    assert.equal(url, 'https://api.subq.ai/v1/chat/completions')
    assert.equal(redirect, 'error')
    assert.equal(max, 9000)
    assert.equal(pictures.length, 3)
    assert.equal(pictures[0], urls[0], 'Unexpected first photo')
    assert.equal(pictures[1], urls[promised - 1], 'Unexpected second photo')
    assert(!urls.includes(pictures[2]))
    const dims = await page.evaluate(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return [img.width, img.height]
    }, pictures[2])
    assert.deepEqual(dims, [1562, 944])
    log.cases.push({
      response: n ? 'length' : 'stop',
      secondPhoto: promised,
      hashes: pictures.map((p) => sha(Buffer.from(p.split(',')[1], 'base64'))),
      sheet: dims,
    })
    if (!n) await click('Undo scan')
  }
  await click('Use this scan')
  await page.getByRole('button', { name: 'Check my model', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  assert.equal(await app.evaluate(() => globalThis.realCount), 0)
  assert.equal(await app.evaluate(() => globalThis.reviews.length), 2)
  log.status = 'passed'
  console.log(
    'No upload before consent. Both requests matched the named photo pair and a six-view sheet. Truncated reply withheld, no auto retry, local model retained. No actual requests.',
  )
} finally {
  fs.writeFileSync('output/verification/scan-review.json', JSON.stringify(log, null, 2))
  await app.close()
  fs.rmSync(profile, { recursive: true, force: true })
}

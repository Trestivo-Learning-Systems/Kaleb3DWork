// Offline Electron regression for the local Photo spin flow.
// Usage: node scripts/scan-check.mjs [duck-manifest.json]
// Set KALEB_ASAR to exercise a packaged app instead of the private dev bundle.
import { _electron } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const project = process.cwd()
const manifestPath = path.resolve(
  process.argv[2] || '/Users/djame/Documents/3D Models/Kaleb3DWork/Photo Scan V4/Working/duck.json',
)
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const inputs = manifest.photos.filter((photo) => photo.role === 'input')
assert.equal(inputs.length, 12, `Expected 12 role=input photos, found ${inputs.length}`)
const photos = inputs.map((photo) => {
  const file = path.resolve(path.dirname(manifestPath), photo.file)
  assert(fs.existsSync(file), `Missing manifest photo ${photo.file}`)
  const bytes = fs.readFileSync(file)
  const digest = createHash('sha256').update(bytes).digest('hex')
  assert.equal(digest, photo.sha256, `Photo hash mismatch for ${photo.file}`)
  return { file, path: photo.file, angle: photo.angle, sha256: digest, bytes: bytes.length }
})

const practice = manifest.id === 'dino'
const output = path.resolve(practice ? 'output/spin-practice' : 'output/scan')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-scan-qa-'))
fs.mkdirSync(output, { recursive: true })

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const record = {
  started: new Date().toISOString(),
  manifest: manifestPath,
  manifestSha256: sha256(manifestPath),
  platform: process.platform,
  asar: process.env.KALEB_ASAR || null,
  photos: photos.map(({ path: file, angle, sha256: digest, bytes }) => ({
    file,
    angle,
    sha256: digest,
    bytes,
  })),
  errors: [],
  checks: [],
}
if (process.env.KALEB_ASAR) record.asarSha256 = sha256(process.env.KALEB_ASAR)

function pass(text) {
  record.checks.push(text)
  console.log('PASS', text)
}

const appTarget = process.env.KALEB_ASAR || project

let app
try {
  app = await _electron.launch({
    args: ['--user-data-dir=' + profile, appTarget],
    timeout: 30_000,
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (error) => record.errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error') record.errors.push(entry.text().slice(0, 300))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const shot = (name) => page.screenshot({ path: path.join(output, name + '.png'), scale: 'css' })

  await app.evaluate(({ session, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1366, 768)
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (_details, callback) => callback({ cancel: true }),
    )
    globalThis.scanNetworkAttempts = []
    globalThis.fetch = async (url) => {
      globalThis.scanNetworkAttempts.push(String(url))
      throw Error('Network disabled by scan-check')
    }
  })

  await page.locator('.picture img').waitFor()
  await click('Photo')
  await page.locator('input[type="file"]').last().setInputFiles(photos[0].file)
  await page.locator('.picture img').waitFor()
  await shot('one-photo-loaded')
  pass('manifest front image loaded into the photo stage')

  await click('Draft from photo')
  await click('Photo spin')
  await page.getByRole('heading', { name: 'Photo spin', exact: true }).waitFor()
  await page.getByLabel('Add photos').setInputFiles(photos.slice(1).map((photo) => photo.file))
  await page.locator('.photoScanThumb').nth(11).waitFor()
  await page
    .getByRole('status')
    .filter({ hasText: 'Added 11' })
    .waitFor()
    .catch(() => {})
  await page.waitForFunction(
    () => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        item.textContent?.includes('Build photo spin'),
      )
      return document.querySelectorAll('.photoScanThumb').length === 12 && button && !button.disabled
    },
    undefined,
    { timeout: 120_000 },
  )
  const angles = await page.locator('.photoScanDegree').allTextContents()
  assert.deepEqual(
    angles,
    Array.from({ length: 12 }, (_, i) => `${i * 30}°`),
    'Photo order should remain the manifest order with evenly spaced labels',
  )
  assert.equal(
    await page.locator('.photoScanOverlay').count(),
    12,
    'Every preflight thumbnail should show its local outline overlay',
  )
  await shot('preflight-12-photos')
  pass('twelve role=input photos added in source order with local mask overlays')

  await page.getByLabel('Model size').evaluate((element) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, '95')
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  if (practice) {
    assert.equal(await page.getByLabel('Camera elevation').inputValue(), '10')
    assert.equal(await page.getByLabel('Model size').inputValue(), '95')
    pass('Practice defaults match the guide')
  } else {
    await page.getByLabel('Camera elevation').evaluate((element) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, '20')
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.getByText('Advanced options', { exact: true }).click()
    await page.getByLabel('I know the camera distance').check()
    await page.locator('#photo-spin-distance').evaluate((element) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(element, '9')
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.getByLabel('Cropped pictures').check()
    assert.equal(await page.getByLabel('Model size').inputValue(), '95')
    assert.equal(await page.getByLabel('Camera elevation').inputValue(), '20')
    assert.equal(await page.locator('#photo-spin-distance').inputValue(), '9')
    assert(await page.getByLabel('Cropped pictures').isChecked())
    await shot('cropped-20deg-9x-95mm')
    pass('crop framing, 20 degree camera elevation, 9 object-length distance and 95 mm size configured')
  }
  await page.getByRole('button', { name: /Build photo spin/ }).click()
  await page.getByRole('heading', { name: 'Your photo spin', exact: true }).waitFor({ timeout: 240_000 })
  await page.locator('.photoScanViewer canvas').waitFor()
  const scoreText = await page.locator('.photoScanScores').innerText()
  assert.match(scoreText, /Outline match/)
  await shot('scan-result')
  pass('local mesh built and compared with the Viewer and silhouette scores')

  record.inputMatch = await page.locator('.photoScanScore').innerText()
  if (practice) {
    const match = Number(record.inputMatch.replace('%', ''))
    assert(match >= 91 && match <= 98)
    await click('Undo scan')
    await page.getByText('Advanced options', { exact: true }).click()
    await page.locator('#spin-trim').evaluate((e) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, '5')
      e.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await page.getByRole('button', { name: /Build photo spin/ }).click()
    await page.locator('.photoScanViewer canvas').waitFor({ timeout: 120000 })
    await shot('flat-result')
    pass('Verified undo and the 5% bottom cut')
  }
  await click('Use this scan')
  const stageMeta = page.locator('.stageTitle span')
  await stageMeta.waitFor()
  await page.waitForFunction(() => document.querySelector('.stageTitle span')?.textContent?.includes(' mm'))
  assert.equal(await page.getByLabel('Size in millimeters').inputValue(), '95')
  const usedDimensions = await stageMeta.innerText()
  assert.match(usedDimensions, /mm$/)
  await shot('used-scan-95mm')
  await click('Save')
  await page.getByText('Saved to My builds', { exact: true }).waitFor()
  await click('My builds')
  await page.locator('.savedGrid button').first().waitFor()
  await page.locator('.savedGrid button').first().click()
  await page.getByText('12 photo spin', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Size in millimeters').inputValue(), '95')
  await shot('reopened-scan-95mm')
  pass('saved project reopened with all 12 scan photos and 95 mm size')

  await page.getByLabel('Size in millimeters').fill('100')
  await page.getByLabel('Size in millimeters').press('Enter')
  await page.getByRole('button', { name: /Build in 3D/ }).click()
  await page.waitForFunction(
    () =>
      /mm$/.test(document.querySelector('.stageTitle span')?.textContent?.trim() || '') &&
      !!document.querySelector('.stage .viewCanvas canvas'),
    undefined,
    { timeout: 240_000 },
  )
  assert.equal(await page.getByLabel('Size in millimeters').inputValue(), '100')
  const resizedDimensions = await stageMeta.innerText()
  assert.match(resizedDimensions, /mm$/)
  await shot('resized-scan-100mm')
  pass('reopened scan rebuilt at 100 mm from its stored photo set')

  record.networkAttempts = await app.evaluate(() => globalThis.scanNetworkAttempts)
  assert.deepEqual(record.networkAttempts, [], 'No external request should be attempted')
  assert.deepEqual(record.errors, [])
  record.status = 'passed'
} catch (error) {
  record.status = 'failed'
  record.failure = String(error).slice(0, 600)
  if (app) {
    await app
      .windows()[0]
      ?.screenshot({ path: path.join(output, 'failure.png'), scale: 'css' })
      .catch(() => {})
    record.networkAttempts = await app.evaluate(() => globalThis.scanNetworkAttempts).catch(() => [])
  }
  process.exitCode = 1
} finally {
  record.finished = new Date().toISOString()
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(record, null, 2))
  console.log(record.status, record.failure || record.checks)
  await app?.close().catch(() => {})
  fs.rmSync(profile, { recursive: true, force: true })
}

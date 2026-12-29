// Adversarial but non-exploitative offline QA for the packaged Photo spin flow.
// Inputs are limited to release/Spin practice and a synthetic invalid text file.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const appAsar = path.resolve(process.env.KALEB_ASAR || 'release/win-unpacked/resources/app.asar')
assert(fs.existsSync(appAsar), `Packaged ASAR is missing: ${appAsar}`)
const practiceDir = path.resolve('release/Spin practice')
const inputPhotos = Array.from({ length: 12 }, (_, i) =>
  path.join(practiceDir, `Dino ${String(i + 1).padStart(2, '0')}.png`),
)
for (const file of inputPhotos) assert(fs.existsSync(file), `Missing practice photo ${file}`)
const output = path.resolve('output/scan-stress')
const badFile = path.join(os.tmpdir(), `kaleb-invalid-practice-${process.pid}.txt`)
fs.mkdirSync(output, { recursive: true })
fs.writeFileSync(badFile, 'Synthetic non-image input for file validation test.\n')
const uniqueDir = path.join(output, 'unique-practice-derivatives')
fs.mkdirSync(uniqueDir, { recursive: true })
const uniqueExtras = []
for (let i = 0; i < 26; i++) {
  const destination = path.join(uniqueDir, `Dino variant ${String(i + 1).padStart(2, '0')}.png`)
  await sharp(inputPhotos[(i + 4) % inputPhotos.length])
    .modulate({ brightness: 0.88 + i * 0.012 })
    .png()
    .toFile(destination)
  uniqueExtras.push(destination)
}

const record = {
  started: new Date().toISOString(),
  appAsar,
  asarSha256: createHash('sha256').update(fs.readFileSync(appAsar)).digest('hex'),
  practicePhotos: inputPhotos.map((file) => ({
    name: path.basename(file),
    sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  })),
  checks: [],
  errors: [],
  networkAttempts: [],
}
let app
let profile
let appIndex = 0

function pass(label) {
  record.checks.push(label)
  console.log('PASS', label)
}

async function launch() {
  profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-scan-stress-'))
  app = await _electron.launch({ args: ['--user-data-dir=' + profile, appAsar], timeout: 30_000 })
  const page = await app.firstWindow()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (error) => record.errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error') record.errors.push(entry.text().slice(0, 280))
  })
  await app.evaluate(({ session, BrowserWindow }, index) => {
    BrowserWindow.getAllWindows()[0].setContentSize(index === 0 ? 1366 : 900, index === 0 ? 768 : 600)
    session.defaultSession.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (_details, callback) => callback({ cancel: true }),
    )
    globalThis.stressNetworkAttempts = []
    globalThis.fetch = async (url) => {
      globalThis.stressNetworkAttempts.push(String(url))
      throw Error('Network disabled by scan-stress')
    }
  }, appIndex++)
  return page
}

async function close() {
  await app?.close().catch(() => {})
  app = undefined
  if (profile && fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true })
  profile = undefined
}

async function openSpin(page, front) {
  await page.locator('.picture img').waitFor()
  await page.getByRole('button', { name: 'Photo', exact: true }).click()
  await page.locator('input[type="file"]').last().setInputFiles(front)
  await page.locator('.picture img').waitFor()
  await page.getByRole('button', { name: 'Draft from photo', exact: true }).click()
  await page.getByRole('button', { name: 'Photo spin', exact: true }).click()
  await page.getByRole('heading', { name: 'Photo spin', exact: true }).waitFor()
}

async function readyForBuild(page, expected) {
  await page.waitForFunction(
    (count) => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        item.textContent?.includes('Build photo spin'),
      )
      return document.querySelectorAll('.photoScanThumb').length === count && button && !button.disabled
    },
    expected,
    { timeout: 90_000 },
  )
}

const screenshot = (page, name) => page.screenshot({ path: path.join(output, name + '.png'), scale: 'css' })
let page
try {
  // Case 1 stresses invalid and mixed inputs, under-minimum removal/replacement, cap, ordering, and cancellation.
  page = await launch()
  await openSpin(page, inputPhotos[0])
  const mixed = [inputPhotos[1], badFile, inputPhotos[2], inputPhotos[3]]
  await page.getByLabel('Add photos').setInputFiles(mixed)
  await page.locator('.photoScanThumb').nth(3).waitFor()
  await page.getByRole('status').filter({ hasText: 'could not be opened' }).waitFor()
  assert.equal(await page.locator('.photoScanThumb').count(), 4, 'Valid images should survive a mixed batch')
  assert.equal(await page.getByLabel('Replace photo 3').count(), 1)
  assert.equal(await page.getByRole('button', { name: 'Remove photo 3', exact: true }).count(), 1)
  pass('mixed file batch retained valid photos and exposed replacement/removal at four views')

  await page.getByRole('button', { name: 'Remove photo 4', exact: true }).click()
  assert.equal(await page.locator('.photoScanThumb').count(), 3)
  assert.equal(await page.getByRole('button', { name: 'Remove photo 3', exact: true }).count(), 1)
  assert.equal(await page.getByLabel('Replace photo 3').count(), 1)
  assert.equal(await page.getByRole('button', { name: /Build photo spin/ }).isDisabled(), true)
  await page.getByLabel('Replace photo 3').setInputFiles(inputPhotos[3])
  await page.getByLabel('Add photos').setInputFiles(inputPhotos[4])
  await readyForBuild(page, 4)
  pass('under-minimum removal stayed recoverable with replace and add controls')

  await page.getByLabel('Add photos').setInputFiles(inputPhotos[4])
  await page.getByText(/Same as photo 4/).waitFor()
  assert(await page.getByRole('button', { name: /Build photo spin/ }).isDisabled())
  await page.getByRole('button', { name: 'Remove photo 5', exact: true }).click()
  await readyForBuild(page, 4)
  pass('duplicate input was flagged and could be removed before scoring')
  const excessive = uniqueExtras
  await page.getByLabel('Add photos').setInputFiles(excessive)
  await readyForBuild(page, 24)
  assert.equal(await page.locator('.photoScanThumb').count(), 24, 'Photo cap should be exact')
  await page.getByRole('status').filter({ hasText: 'limit is 24' }).waitFor()
  const originalFirst = await page
    .locator('.photoScanThumb')
    .first()
    .locator('img')
    .first()
    .getAttribute('src')
  await page.getByRole('button', { name: 'Move photo 1 later', exact: true }).click()
  const movedFirst = await page.locator('.photoScanThumb').first().locator('img').first().getAttribute('src')
  assert.notEqual(originalFirst, movedFirst, 'Move later should change the first image')
  await page.getByRole('button', { name: 'Remove photo 24', exact: true }).click()
  assert.equal(await page.locator('.photoScanThumb').count(), 23)
  await page.getByLabel('Replace photo 1', { exact: true }).setInputFiles(inputPhotos[6])
  await page.setViewportSize({ width: 900, height: 600 }).catch(() => {})
  await screenshot(page, 'small-window-23-photos')
  assert.equal(await page.getByLabel('Replace photo 1', { exact: true }).count(), 1)
  pass('24-photo cap, reordering, removal and replacement worked on a small display')

  // Trigger a local build, stop it, then retry immediately to exercise cancellation state.
  await page.getByRole('button', { name: /Build photo spin/ }).click()
  await page.getByRole('status').waitFor()
  await page.getByRole('button', { name: 'Back to capture settings', exact: true }).click()
  await page.locator('.photoScanThumb').nth(22).waitFor()
  assert.equal(await page.locator('.photoScanThumb').count(), 23)
  await page.getByRole('button', { name: /Build photo spin/ }).click()
  const progressVisible = await page
    .locator('.photoScanWorking')
    .isVisible()
    .catch(() => false)
  record.quickRestartInitiallyStarted = progressVisible
  if (progressVisible) {
    await page.getByRole('button', { name: 'Back to capture settings', exact: true }).click()
    pass('quick retry started after returning from the first cancelled build')
  } else {
    record.quickRestartBug = 'Immediate retry click was ignored while prior build was unwinding.'
    await screenshot(page, 'quick-retry-ignored')
    throw Error('Retry was ignored after Stop')
  }
  assert.equal(
    await page.locator('.photoScanThumb').count(),
    23,
    'Back to settings should preserve every selected photo',
  )
  await screenshot(page, 'back-retained-23')
  await close()

  // Case 2 checks stale preflight thumbnails, save/reopen, and a post-reopen resize from the packaged app.
  page = await launch()
  await openSpin(page, inputPhotos[0])
  await page.getByLabel('Add photos').setInputFiles(inputPhotos.slice(1))
  await readyForBuild(page, 12)
  await page.getByText('Advanced options', { exact: true }).click()
  await page.getByLabel('Outline sensitivity').evaluate((input) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '65')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByLabel('Outline sensitivity').evaluate((input) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '50')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await readyForBuild(page, 12)
  assert.equal(
    await page.locator('.photoScanOverlay').count(),
    12,
    'Rapid sensitivity changes should not leave stale/missing overlays',
  )
  await screenshot(page, 'sensitivity-restored-12')

  await page.getByLabel('Camera elevation').evaluate((input) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '20')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByLabel('I know the camera distance').check()
  await page.locator('#photo-spin-distance').evaluate((input) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '9')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByLabel('Cropped pictures').check()
  await page.getByRole('button', { name: /Build photo spin/ }).click()
  await page.getByRole('heading', { name: 'Your photo spin', exact: true }).waitFor({ timeout: 240_000 })
  await page.getByRole('button', { name: 'Use this scan', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.stageTitle span')?.textContent?.includes(' mm'))
  assert.equal(await page.getByLabel('Size in millimeters').inputValue(), '90')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.getByText('Saved to My builds', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'My builds', exact: true }).click()
  await page.locator('.savedGrid button').first().click()
  await page.getByText('12 photo spin', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Size in millimeters').inputValue(), '90')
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
  await screenshot(page, 'reopened-resized-100')
  pass('sensitivity race, saved/reopened scan and 100 mm rebuild all passed')

  record.networkAttempts = await app.evaluate(() => globalThis.stressNetworkAttempts)
  assert.deepEqual(record.networkAttempts, [])
  assert.deepEqual(record.errors, [])
  record.status = record.quickRestartBug ? 'passed-with-issue' : 'passed'
} catch (error) {
  record.status = 'failed'
  record.failure = String(error).slice(0, 700)
  if (page && app) {
    await page.screenshot({ path: path.join(output, 'failure.png'), scale: 'css' }).catch(() => {})
    record.networkAttempts = await app
      .evaluate(() => globalThis.stressNetworkAttempts)
      .catch(() => record.networkAttempts)
  }
  process.exitCode = 1
} finally {
  record.finished = new Date().toISOString()
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(record, null, 2))
  console.log(record.status, record.failure || record.checks)
  await close()
  if (fs.existsSync(badFile)) fs.unlinkSync(badFile)
}

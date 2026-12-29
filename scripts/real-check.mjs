// Packaged Electron regression rehearsal for the real-photo sculpture flow.
// All provider traffic is replaced in the main process. Network requests are blocked.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const root = process.cwd()
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-real-qa-'))
const out = path.resolve('output/real')
const packetPath =
  '/Users/djame/Documents/3D Models/Kaleb3DWork/Real Photo V3/Working/Benchmarks/SetA/lamp.json'
const packet = JSON.parse(fs.readFileSync(packetPath, 'utf8'))
const fixtureDir = path.resolve(path.dirname(packetPath), '../../Recorded')
const frontPath = packet.images.front.file
const sidePath = packet.images.side.file
assert(fs.existsSync(frontPath), `Front reference is missing: ${frontPath}`)
assert(fs.existsSync(sidePath), `Side reference is missing: ${sidePath}`)

function rawFixture(name) {
  const file = path.join(fixtureDir, `${name}.json`)
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(typeof record.raw, 'string', `${name} has no raw model JSON`)
  // Validate only the plain model/review payload field. Never inspect key files or fixture reply metadata.
  JSON.parse(record.raw)
  return record.raw
}
const draftRaw = rawFixture('lamp1')
const reviewOneRaw = rawFixture('lamp-r1')
const reviewTwoRaw = rawFixture('lamp-r2')
const isolatedKey = 'isolated-real-photo-test-key'

function sha(value) {
  return createHash('sha256').update(value).digest('hex')
}

fs.mkdirSync(out, { recursive: true })
const result = {
  started: new Date().toISOString(),
  platform: process.platform,
  asar: process.env.KALEB_ASAR || null,
  references: {
    front: { sha256: sha(fs.readFileSync(frontPath)), bytes: fs.statSync(frontPath).size },
    side: { sha256: sha(fs.readFileSync(sidePath)), bytes: fs.statSync(sidePath).size },
  },
  calls: [],
  errors: [],
}
if (process.env.KALEB_ASAR) result.asarSha256 = sha(fs.readFileSync(process.env.KALEB_ASAR))

let app
try {
  app = await _electron.launch({
    args: ['--user-data-dir=' + profile, process.env.KALEB_ASAR || '.'],
    timeout: 20_000,
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', (error) => result.errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error') result.errors.push(entry.text().slice(0, 300))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const see = (name) => page.getByText(name, { exact: true }).first().waitFor()
  const shot = (name) => page.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })

  await app.evaluate(
    ({ safeStorage, session, BrowserWindow }, args) => {
      const jpegDimensionsInMain = (buffer) => {
        if (buffer[0] !== 0xff || buffer[1] !== 0xd8) throw Error('Expected JPEG SOI')
        const frameMarkers = new Set([
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
        ])
        let i = 2
        while (i + 4 < buffer.length) {
          while (buffer[i] === 0xff) i++
          const marker = buffer[i++]
          if (marker === 0xd9 || marker === 0xda) break
          if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
          const length = buffer.readUInt16BE(i)
          if (frameMarkers.has(marker))
            return { width: buffer.readUInt16BE(i + 5), height: buffer.readUInt16BE(i + 3) }
          i += length
        }
        throw Error('JPEG frame dimensions were not found')
      }
      BrowserWindow.getAllWindows()[0].setContentSize(1366, 768)
      Object.defineProperties(safeStorage, {
        isAsyncEncryptionAvailable: { value: async () => true },
        encryptStringAsync: { value: async (value) => Buffer.from('isolated:' + value) },
        decryptStringAsync: { value: async () => ({ result: args.key, shouldReEncrypt: false }) },
      })
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ['http://*/*', 'https://*/*'] },
        (_details, callback) => callback({ cancel: true }),
      )
      globalThis.realCalls = []
      globalThis.realStubErrors = []
      globalThis.realReplies = args.replies.slice()
      globalThis.realPhase = 'initial'
      globalThis.fetch = async (url, options = {}) => {
        if (url !== 'https://api.subq.ai/v1/chat/completions') throw Error('Blocked unexpected fetch target')
        if (options.redirect !== 'error') throw Error('Provider fetch did not reject redirects')
        if (options.headers?.authorization !== 'Bearer ' + args.key)
          throw Error('Provider fetch did not use the isolated fake key')
        if (globalThis.realCalls.length >= 5) throw Error('Regression request cap exceeded')
        const body = JSON.parse(options.body)
        const user = body.messages?.[1]?.content
        if (!Array.isArray(user)) throw Error('Expected image-bearing user message')
        const images = user.filter((item) => item.type === 'image_url').map((item) => item.image_url?.url)
        try {
          const dimensions = images.map((uri) => {
            if (typeof uri !== 'string' || !uri.startsWith('data:image/jpeg;base64,'))
              throw Error('Unexpected image payload')
            const bytes = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
            return {
              ...jpegDimensionsInMain(bytes),
              bytes: bytes.length,
              sha256: process
                .getBuiltinModule('node:crypto')
                .createHash('sha256')
                .update(bytes)
                .digest('hex'),
            }
          })
          const isReview = dimensions.length === 3
          if (!isReview && dimensions.length !== 2)
            throw Error('Expected two input photos or three review images')
          if (isReview) {
            const prompt = user.find((item) => item.type === 'text')?.text
            if (!prompt?.includes('Measured mesh bounds') || !prompt.includes('Estimated bed contact'))
              throw Error('Expected measured mesh bounds and bed contact in the review request')
            const sheet = dimensions[2]
            if (sheet.width !== 1562 || sheet.height !== 944)
              throw Error(`Wrong mesh sheet size ${sheet.width}x${sheet.height}`)
            const bytes = Buffer.from(images[2].slice(images[2].indexOf(',') + 1), 'base64')
            const reviewIndex = globalThis.realCalls.filter((call) => call.kind === 'review').length + 1
            process
              .getBuiltinModule('node:fs')
              .writeFileSync(
                process.getBuiltinModule('node:path').join(args.out, `review-sheet-${reviewIndex}.jpg`),
                bytes,
              )
          }
          const call = {
            kind: isReview ? 'review' : 'draft',
            phase: globalThis.realPhase,
            imageCount: dimensions.length,
            imageDimensions: dimensions.map(({ width, height }) => [width, height]),
            imageSha256: dimensions.map((entry) => entry.sha256),
            model: body.model,
            reasoning_effort: body.reasoning_effort,
            max_tokens: body.max_tokens,
            redirect: options.redirect,
          }
          globalThis.realCalls.push(call)
          const next = globalThis.realReplies.shift()
          if (typeof next !== 'string') throw Error('Provider replay queue was exhausted')
          if (globalThis.realPhase === 'cancel-check' && isReview)
            await new Promise((resolve) => setTimeout(resolve, 1200))
          return new Response(
            JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: next } }] }),
            {
              status: 200,
              headers: { 'content-type': 'application/json' },
            },
          )
        } catch (error) {
          globalThis.realStubErrors.push(String(error))
          throw error
        }
      }
    },
    { key: isolatedKey, replies: [draftRaw, reviewOneRaw, reviewTwoRaw, reviewOneRaw, reviewTwoRaw], out },
  )

  await page.locator('.picture img').waitFor()
  await click('Settings')
  await page.getByLabel('New API key').fill(isolatedKey)
  const sessionOnly = page.getByLabel('Forget this key when the app closes')
  assert(await sessionOnly.isChecked(), 'The test key should stay session-only')
  await click('Save settings')
  await see('Settings saved')

  await click('Photo')
  await page.locator('input[type="file"]').last().setInputFiles(frontPath)
  await page.locator('.picture img').waitFor()
  await shot('photo-added')
  await click('Draft from photo')
  await page.getByLabel('Right side photo').setInputFiles(sidePath)
  await click('Straight on')
  await page.getByLabel('Sculpture size').evaluate((element) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(element, '130')
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page
    .getByLabel('What matters most?')
    .fill(
      'Keep the wide stone base, brass joints, curved arm, and bell shade. Make the thin arm sturdy and preserve the lamp profile.',
    )
  await page.getByText('130 mm', { exact: true }).first().waitFor()
  await shot('draft-preflight')

  await click('Draft and refine with SubQ')
  await page.getByRole('button', { name: 'Start auto refinement', exact: true }).waitFor()
  const saveCredits = page.getByRole('checkbox', { name: 'Save credits', exact: true })
  assert(!(await saveCredits.isChecked()), 'New drafts should default to the full review')
  await page.getByText('Up to 3 requests will use your SubQ credits.', { exact: true }).waitFor()
  await shot('start-auto-refinement')
  await saveCredits.check()
  await page.getByText('Up to 2 requests will use your SubQ credits.', { exact: true }).waitFor()
  await saveCredits.uncheck()
  await page.getByText('Up to 3 requests will use your SubQ credits.', { exact: true }).waitFor()
  assert.deepEqual(
    await app.evaluate(() => globalThis.realCalls),
    [],
    'No provider request may happen before Start auto refinement',
  )
  await click('Start auto refinement')
  await page.getByText('Compare your models', { exact: true }).waitFor()
  await page.getByText('What I measured', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Use this model', exact: true }).waitFor()
  await shot('compare-models')

  result.calls = await app.evaluate(() => globalThis.realCalls)
  assert.equal(result.calls.length, 3, 'One draft and exactly two reviews should be sent')
  assert.deepEqual(
    result.calls.map((call) => call.kind),
    ['draft', 'review', 'review'],
  )
  assert.equal(result.calls[0].imageCount, 2)
  assert(result.calls.slice(1).every((call) => call.imageCount === 3))
  assert(
    result.calls
      .slice(1)
      .every((call) => call.imageDimensions[2][0] === 1562 && call.imageDimensions[2][1] === 944),
  )
  assert(result.calls.every((call) => call.model === 'subq-savant-1.5' && call.reasoning_effort === 'low'))
  assert.equal(result.calls[0].max_tokens, 24000)
  assert(result.calls.slice(1).every((call) => call.max_tokens === 24000))
  await click('Use this model')
  await page.getByRole('button', { name: 'Undo', exact: true }).waitFor()
  await click('Undo')
  await page.getByRole('button', { name: 'Redo', exact: true }).waitFor()
  await click('Redo')
  await click('Save')
  await see('Saved to My builds')
  await shot('saved-model')

  // A second, existing-model run should stop after its in-flight review and never start review two.
  await click('Revise with SubQ')
  await click('Auto refine with SubQ')
  await page.getByRole('button', { name: 'Start auto refinement', exact: true }).waitFor()
  assert(!(await saveCredits.isChecked()), 'Existing models should default to the full review')
  await page.getByText('Up to 2 requests will use your SubQ credits.', { exact: true }).waitFor()
  await saveCredits.check()
  await page.getByText('Up to 1 request will use your SubQ credits.', { exact: true }).waitFor()
  await saveCredits.uncheck()
  await page.getByText('Up to 2 requests will use your SubQ credits.', { exact: true }).waitFor()
  await app.evaluate(() => {
    globalThis.realPhase = 'cancel-check'
  })
  const beforeRepeat = await app.evaluate(() => globalThis.realCalls.length)
  await click('Start auto refinement')
  await page.getByRole('button', { name: 'Stop after this step', exact: true }).waitFor()
  let repeatReviewStarted = false
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await app.evaluate(() => globalThis.realCalls.length)) > beforeRepeat) {
      repeatReviewStarted = true
      break
    }
    await page.waitForTimeout(50)
  }
  assert(repeatReviewStarted, 'The repeat review request should start before stopping it')
  await page.getByRole('button', { name: 'Stop after this step', exact: true }).click()
  await page.getByRole('button', { name: 'Auto refine with SubQ', exact: true }).waitFor()
  await page.waitForTimeout(500)
  const afterCancel = await app.evaluate(() => globalThis.realCalls)
  assert.equal(
    afterCancel.length - beforeRepeat,
    1,
    'The repeated run should send only its in-flight review request',
  )
  assert.equal(afterCancel.at(-1).kind, 'review')
  assert.equal(afterCancel.at(-1).imageCount, 3)
  assert.equal(afterCancel.at(-1).max_tokens, 24000)
  assert.deepEqual(afterCancel.at(-1).imageDimensions[2], [1562, 944])
  result.cancel = {
    requested: true,
    repeatReviewRequests: afterCancel.length - beforeRepeat,
    stoppedBeforeNextReview: true,
  }
  result.calls = afterCancel
  await shot('cancel-after-review')
  result.status = 'passed'
} catch (error) {
  result.status = 'failed'
  result.failure = String(error).slice(0, 500)
  await app
    ?.windows()[0]
    ?.screenshot({ path: path.join(out, 'failure.png'), scale: 'css' })
    .catch(() => {})
  if (app) {
    const state = await app
      .evaluate(() => ({ calls: globalThis.realCalls, stubErrors: globalThis.realStubErrors }))
      .catch(() => undefined)
    if (state) {
      result.calls = state.calls
      result.stubErrors = state.stubErrors
    }
  }
  process.exitCode = 1
} finally {
  result.finished = new Date().toISOString()
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2))
  console.log(result.status, result.failure || result.calls)
  await app?.close().catch(() => {})
  fs.rmSync(profile, { recursive: true, force: true })
}

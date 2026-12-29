// Failure recovery in a disposable desktop profile. This transport never reaches the network.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-draw-'))
const asar = process.env.KALEB_ASAR
const out = path.resolve('output/drawing')
fs.mkdirSync(out, { recursive: true })
const hash = (data) => createHash('sha256').update(data).digest('hex')
const report = { asar: asar ? hash(fs.readFileSync(asar)) : undefined, checks: [], errors: [], files: {} }
const brief = 'I want a beyblade battle spinning top.'
const dog = 'a cute little beagel dog'
const style = {
  rim: '#1F6BFF',
  accent: '#FF3B30',
  hub: '#FFD60A',
  fins: 6,
  emblem: 'bolt',
  direction: 'right',
}
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, asar || '.'] })
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => report.errors.push(e.message))
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const wait = (text) => p.getByText(text, { exact: true }).waitFor()
  const say = p.getByLabel('Picture instructions')
  const send = () => click('Send to SubQ and draw')
  const start = async (text) => {
    await click('Photo')
    await click('Draw with SubQ')
    await say.fill(text)
  }
  const snapshot = async (name) => {
    const image = p.getByAltText('Picture preview')
    await image.waitFor()
    assert.deepEqual(
      await image.evaluate(async (img) => {
        await img.decode()
        return [img.naturalWidth, img.naturalHeight]
      }),
      [1000, 1000],
    )
    const bytes = Buffer.from((await image.getAttribute('src')).split(',')[1], 'base64')
    fs.writeFileSync(path.join(out, name + '.jpg'), bytes)
    report.files[name] = hash(bytes)
    await p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
  }
  const dogArt = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : null
  if (dogArt) report.fixtureHash = hash(fs.readFileSync(process.argv[2]))
  await app.evaluate(
    ({ safeStorage, BrowserWindow }, { style, dogArt }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1000, 650)
      Object.defineProperties(safeStorage, {
        isAsyncEncryptionAvailable: { value: async () => true },
        encryptStringAsync: { value: async () => Buffer.from('example-only') },
        decryptStringAsync: { value: async () => ({ result: 'example-only', shouldReEncrypt: false }) },
      })
      globalThis.calls = []
      const responses = ['length', 'auth', 'ok', 'late', 'edit', 'late', 'length', 'dog']
      globalThis.fetch = async (url, options) => {
        if (
          url !== 'https://api.subq.ai/v1/chat/completions' ||
          options.headers.authorization !== 'Bearer example-only'
        )
          throw Error('Unplanned destination')
        const body = JSON.parse(options.body)
        globalThis.calls.push(body.max_tokens)
        const id = responses.shift()
        if (id === 'auth') return new Response('untrusted provider error: example-only', { status: 401 })
        if (id === 'late')
          await new Promise((done) => {
            globalThis.complete = done
            globalThis.lastSignal = options.signal
          })
        const choice =
          id === 'length'
            ? { finish_reason: 'length', message: { content: null } }
            : {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify(
                    id === 'dog'
                      ? dogArt
                      : id === 'edit'
                        ? { background: '#ffffff', layers: [['oval', '#5599ff', 500, 500, 260, 230, 0]] }
                        : style,
                  ),
                },
              }
        return new Response(JSON.stringify({ choices: [choice] }))
      }
    },
    { style, dogArt },
  )
  await p.locator('.picture img').waitFor()
  await click('Settings')
  await p.getByLabel('New API key').fill('example-only')
  await click('Save settings')
  await wait('Settings saved')
  await start(brief)
  assert(await p.getByRole('checkbox', { name: /Quick top design/ }).isChecked())
  await send()
  const error = p.locator('.artLab [role="alert"]')
  await error.waitFor()
  assert.match(await error.innerText(), /drawing space/)
  assert.doesNotMatch(await error.innerText(), /key/i)
  assert.equal(await say.inputValue(), brief)
  await p.screenshot({ path: path.join(out, 'limit.png'), scale: 'css' })
  report.checks.push('Missing content with a length stop preserves the prompt and identifies the limit')
  await send()
  await p.getByText(/didn’t accept the key/).waitFor()
  assert.doesNotMatch(await error.innerText(), /example-only|provider error/)
  report.checks.push('401 gives a distinct error without service text or credential')
  await send()
  await snapshot('battle-top')
  await click('Keep picture')
  await click('Edit picture')
  await p.getByLabel('Drawing color 1', { exact: true }).waitFor()
  await snapshot('restored')
  assert.equal(report.files.restored, report.files['battle-top'])
  report.checks.push('Replayed SubQ top is editable after keep and reopen')
  await click('Close')
  await start(brief)
  await send()
  const held = () => app.evaluate(() => !!globalThis.lastSignal && !globalThis.lastSignal.aborted)
  const waitForHeld = async () => {
    const until = Date.now() + 5000
    while (!(await held())) {
      if (Date.now() > until) throw Error('Expected a pending SubQ call')
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  await waitForHeld()
  await click('Use free top sketch instead')
  await snapshot('free')
  assert.notEqual(report.files.free, report.files['battle-top'])
  assert(await app.evaluate(() => globalThis.lastSignal.aborted))
  await p
    .getByRole('status')
    .filter({ hasText: /free starter sketch/ })
    .waitFor()
  await say.fill('Make it a blue circle')
  await click('Share and edit with SubQ')
  await click('Before')
  await app.evaluate(() => globalThis.complete())
  await snapshot('after-late')
  assert.equal(report.files.free, report.files['after-late'])
  report.checks.push('Free sketch needs no second call and a late response cannot replace it')
  await click('Close')
  await start(dog)
  assert.equal(await p.getByRole('checkbox', { name: /Quick top design/ }).count(), 0)
  await send()
  await waitForHeld()
  await click('Stop drawing')
  assert(await app.evaluate(() => globalThis.lastSignal.aborted))
  assert.equal(await say.inputValue(), dog)
  await send()
  await error.waitFor()
  await app.evaluate(() => globalThis.complete())
  assert.match(await error.innerText(), /drawing space/)
  await click('Try this idea on my PC')
  assert.equal(await p.getByLabel('Local picture description').inputValue(), dog)
  await click('Close')
  report.checks.push('Beagle description carries over to the local generator without a paid retry')
  if (dogArt) {
    await start(dog)
    await send()
    await snapshot('beagle')
    await click('Keep picture')
    await click('Draft from photo')
    await wait('Share with SubQ and draft')
    report.checks.push('Beagle replay renders and reaches photo-to-3D handoff')
  }
  report.budgets = await app.evaluate(() => globalThis.calls)
  assert.deepEqual(report.budgets, [2400, 2400, 2400, 2400, 24000, 24000, 24000, ...(dogArt ? [24000] : [])])
  assert.deepEqual(report.errors, [])
  report.status = 'passed'
  console.log(report)
} catch (e) {
  const p = app.windows()[0]
  if (p) console.error((await p.locator('body').innerText()).slice(-410))
  throw e
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2))
  await app.close()
  fs.rmSync(profile, { recursive: true, force: true })
}

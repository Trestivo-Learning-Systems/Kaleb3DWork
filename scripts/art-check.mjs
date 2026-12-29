// Rehearse actual provider replies in the desktop UI using a disposable vault
// and a no-network main-process transport. The test never reads real keys.
import { _electron } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'drawing-qa-'))
const asar = process.env.KALEB_ASAR
const start = () => _electron.launch({ args: ['--user-data-dir=' + profile, asar || '.'] })
let app = await start()
const out = path.resolve('output/art')
fs.mkdirSync(out, { recursive: true })
const hash = (b) => createHash('sha256').update(b).digest('hex')
const record = {
  platform: process.platform,
  time: new Date().toISOString(),
  asar: asar ? hash(fs.readFileSync(asar)) : undefined,
  errors: [],
  files: {},
}
const input = (n) => JSON.parse(fs.readFileSync('tests/scenes/' + n + '.json', 'utf8'))
const replies = ['ship', 'redraw', 'loose', 'joined', 'recolor'].map(input)
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(10000)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const shot = async (n) => p.screenshot({ path: path.join(out, n + '.png'), scale: 'css' })
  p.on('pageerror', (e) => record.errors.push(e.message))
  await app.evaluate(({ safeStorage, BrowserWindow }, replies) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1366, 768)
    Object.defineProperties(safeStorage, {
      isAsyncEncryptionAvailable: { value: async () => true },
      encryptStringAsync: { value: async () => Buffer.from('sample-cipher') },
      decryptStringAsync: { value: async () => ({ result: 'isolated-example', shouldReEncrypt: false }) },
    })
    globalThis.requests = []
    globalThis.fetch = async (url, options) => {
      if (
        url !== 'https://api.subq.ai/v1/chat/completions' ||
        options.redirect !== 'error' ||
        options.headers.authorization !== 'Bearer isolated-example'
      )
        throw Error('Unexpected service')
      const { messages } = JSON.parse(options.body)
      globalThis.requests.push({
        images: messages[1].content.length - 1,
        hasLayers: messages[1].content[0].text.includes('Current drawing:'),
        ...(messages[1].content[0].text.includes('Requested repair feedback:') ? { repair: true } : {}),
      })
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(replies.shift()) } }],
        }),
      )
    }
  }, replies)
  await p.locator('.picture img').waitFor()
  await click('Settings')
  await p.getByLabel('New API key').fill('isolated-example')
  assert(await p.getByLabel('Forget this key when the app closes').isChecked())
  await click('Save settings')
  await p.getByText('Settings saved', { exact: true }).waitFor()
  const render = async (id, brief) => {
    await p.getByLabel('Picture instructions').fill(brief)
    await click(id === 'ship' ? 'Send to SubQ and draw' : 'Share and edit with SubQ')
    await p.getByRole('button', { name: 'Keep picture' }).waitFor()
    const img = p.getByAltText('Picture preview')
    const dimensions = await img.evaluate(async (el) => {
      await el.decode()
      return [el.naturalWidth, el.naturalHeight]
    })
    assert.deepEqual(dimensions, [1000, 1000])
    const data = Buffer.from((await img.getAttribute('src')).split(',')[1], 'base64')
    record.files[id] = hash(data)
    fs.writeFileSync(path.join(out, id + '.jpg'), data)
    await shot(id)
    if (id !== 'ship') {
      await click('Before')
      await click('After')
    }
    await click('Keep picture')
    await p.getByRole('button', { name: 'Edit picture', exact: true }).waitFor()
  }
  await click('Photo')
  await click('Draw with SubQ')
  await render(
    'ship',
    'Draw a small orange research submarine with a domed blue window, fins, a periscope and three bright portholes. Side view, plain white background.',
  )
  await p.waitForTimeout(300)
  await p.reload()
  await click('Edit picture')
  await p.getByLabel('Drawing color 1', { exact: true }).waitFor()
  await render(
    'redraw',
    'Make the orange hull purple and paint a yellow lightning bolt on the side. Keep the windows and the rest of the submarine.',
  )
  await click('Draft from photo')
  await p.getByRole('button', { name: 'Share with SubQ and draft' }).waitFor()
  await shot('picture-to-sculpt')
  await click('Straight on')
  await p
    .getByLabel('What matters most?')
    .fill('Keep three windows, a periscope and the bolt. Connect all the parts.')
  await p.getByLabel('Sculpture size').evaluate((el) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '120')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await p.getByText('120 mm', { exact: true }).first().waitFor()
  await click('Share with SubQ and draft')
  await click('Build in 3D')
  const problem = p.locator('.buildIssue')
  await problem.waitFor()
  assert.match(await problem.innerText(), /4 detached positive solids/)
  await shot('detached')
  await p.getByLabel('What matters most?').fill('Join the fin and the two pieces of the bolt. Keep the rest.')
  await click('Share with SubQ and revise')
  await problem.waitFor({ state: 'detached' })
  await click('Build in 3D')
  await click('Check my model')
  await click('Try a display base')
  await click('Keep base')
  await click('Check my model')
  await p.locator('.reviewSheet').waitFor()
  await shot('repaired')
  record.files.views = hash(
    Buffer.from((await p.locator('.reviewSheet').getAttribute('src')).split(',')[1], 'base64'),
  )
  await click('Close')
  await click('Photo')
  await p.locator('input[type=file]').setInputFiles(path.resolve('src/sculpt/examples/dino3-front.jpg'))
  await click('Edit picture')
  await render(
    'recolor',
    'Make the dark blue body of this dinosaur bright green instead. Keep the light blue snout, golden belly, orange spikes and dark eyes.',
  )
  await click('Undo')
  await p.locator('.picture img').waitFor()
  record.calls = await app.evaluate(() => globalThis.requests)
  assert.deepEqual(record.calls, [
    { images: 0, hasLayers: false },
    { images: 1, hasLayers: true },
    { images: 1, hasLayers: false },
    { images: 1, hasLayers: false, repair: true },
    { images: 1, hasLayers: false },
  ])
  assert.deepEqual(record.errors, [])
  const prefs = await p.evaluate(() => window.studio.settings())
  assert.deepEqual(prefs.temporary, ['subq'])
  assert(!JSON.stringify(prefs).includes('isolated-example'))
  await app.close()
  app = await start()
  const fresh = await app.firstWindow()
  await fresh.locator('.picture img').waitFor()
  assert.deepEqual(await fresh.evaluate(async () => (await window.studio.settings()).connected), [])
  record.forgotOnExit = true
  record.status = 'passed'
} catch (e) {
  record.status = 'failed'
  record.failure = String(e).slice(0, 360)
  await app
    .windows()[0]
    ?.screenshot({ path: path.join(out, 'failure.png'), scale: 'css' })
    .catch(() => {})
  process.exitCode = 1
} finally {
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(record, null, 2))
  console.log(record.status, record.failure || record.calls)
  await app.close().catch(() => {})
  fs.rmSync(profile, { recursive: true, force: true })
}

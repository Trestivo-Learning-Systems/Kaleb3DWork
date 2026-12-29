// Isolated desktop replay. Pass the two locally recorded, public-example
// response files, never a credential. The optional CPU check stays offline.
// Use --render --studio-photo=path for a known gray-background test picture.
import { _electron } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-realism-'))
const target = process.env.KALEB_ASAR
const out = path.resolve('output/buddy')
fs.mkdirSync(out, { recursive: true })
const hash = (b) => createHash('sha256').update(b).digest('hex')
const report = { asar: target ? hash(fs.readFileSync(target)) : null, checks: [], errors: [] }
const record = (s) => {
  report.checks.push(s)
  console.log('PASS', s)
}
const first = 'a cute beagel dog',
  change = 'I want to make ti more realistic'
const longer = "L'ets make it look much more realistc as if it's a dogI see in teh real world."
const fixtures = process.argv
  .slice(2, 4)
  .map((file) => JSON.parse(fs.readFileSync(file, 'utf8')).log[0].calls.at(-1).content)
assert.equal(fixtures.length, 2)
const app = await _electron.launch({ args: ['--user-data-dir=' + root, target || '.'] })
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => report.errors.push(e.message))
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const input = p.getByLabel('Message your design buddy')
  const send = async (text) => {
    await input.fill(text)
    await input.press('Enter')
  }
  const shot = (name) => p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
  await app.evaluate(({ BrowserWindow, safeStorage }, replies) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1024, 680)
    Object.defineProperties(safeStorage, {
      isAsyncEncryptionAvailable: { value: async () => true },
      encryptStringAsync: { value: async () => Buffer.from('example-only') },
      decryptStringAsync: { value: async () => ({ result: 'example-only', shouldReEncrypt: false }) },
    })
    // Emulate only the processor and RAM counts for thread selection.
    // The CPU executable and weights still run on the actual test host.
    const os = process.getBuiltinModule('node:os')
    os.availableParallelism = () => 8
    os.totalmem = () => 16 * 1024 ** 3
    globalThis.requests = []
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body)
      const count = globalThis.requests.push([
        url,
        body.max_tokens,
        body.messages[1].content.includes('0.4 mm'),
      ])
      if (count === 4)
        await new Promise((done) => {
          globalThis.unblock = done
          globalThis.last = options.signal
        })
      return Response.json({
        choices: [
          {
            finish_reason: count === 2 ? 'length' : 'stop',
            message: { content: count === 1 ? replies[0] : count === 3 ? '{' : replies[1] },
          },
        ],
      })
    }
  }, fixtures)
  await p.locator('.picture img').waitFor()
  await click('Settings')
  await p.getByLabel('New API key').fill('example-only')
  await click('Save settings')
  await p.getByText('Settings saved', { exact: true }).waitFor()
  await send(first)
  await btn('Try photo style').waitFor()
  const art = async () => hash(await p.locator('.picture img').getAttribute('src'))
  const original = await art()
  await shot('start')
  for (const [phrase, label] of [
    [change, 'out of room'],
    [longer, 'couldn’t read'],
  ]) {
    await send(phrase)
    const brief = await p.getByLabel('Local picture description').inputValue()
    assert.match(brief, /cute beagle dog/)
    assert.doesNotMatch(brief, /dogI|Sunny Robot|beagel/)
    if (report.brief) assert.equal(brief, report.brief)
    report.brief = brief
    await p.getByText(/using 4 CPU threads/).waitFor()
    report.threadSelection = { simulatedLogicalProcessors: 8, simulatedGiB: 16, displayedThreads: 4 }
    await shot('choices')
    await click('Refine 3D shapes instead')
    await p.locator('.theirs').filter({ hasText: label }).waitFor()
    assert.equal(await input.inputValue(), phrase)
    assert.equal(await art(), original)
    assert.doesNotMatch(await p.locator('body').innerText(), /JSON|example-only/)
  }
  record('Both follow-ups keep the beagle. Truncation and a malformed reply preserve text and drawing.')
  await send('Make the ears longer')
  await click('Stop designing')
  assert.equal(await input.inputValue(), 'Make the ears longer')
  await send(change)
  await click('Refine 3D shapes instead')
  await p
    .locator('.theirs')
    .filter({ hasText: /cream blaze/ })
    .waitFor()
  assert(
    await app.evaluate(() => {
      globalThis.unblock()
      return globalThis.last.aborted
    }),
  )
  await p.waitForTimeout(210)
  assert.equal(
    await p
      .locator('.theirs')
      .filter({ hasText: /cream blaze/ })
      .count(),
    1,
  )
  assert.notEqual(await art(), original)
  const refined = await art()
  await shot('refined')
  record('Stopping discards late edits. A new request can finish before the canceled reply.')
  await click('Build in 3D')
  await btn('Check my model').waitFor({ timeout: 60000 })
  await click('Check my model')
  await p.locator('.reviewSheet').waitFor()
  await p.getByText('0.4 mm nozzle', { exact: true }).waitFor()
  const sheet = Buffer.from((await p.locator('.reviewSheet').getAttribute('src')).split(',')[1], 'base64')
  fs.writeFileSync(path.join(out, 'six-views.jpg'), sheet)
  report.sixViews = hash(sheet)
  await shot('check')
  await click('Close')
  record('The edited 15-part beagle builds. Six mesh views and stock nozzle advice are shown.')
  await send(longer)
  assert.equal(await p.getByLabel('Local picture description').inputValue(), report.brief)
  if (process.argv.includes('--render')) {
    await click('Create on this PC')
    await btn('Keep picture').waitFor({ timeout: 930000 })
    const picture = Buffer.from(
      (await p.getByAltText('Local result').getAttribute('src')).split(',')[1],
      'base64',
    )
    fs.writeFileSync(path.join(out, 'photo.jpg'), picture)
    report.image = hash(picture)
    await shot('photo')
    await click('Keep picture')
    await click('Draft from photo')
    await p.getByRole('dialog').waitFor()
    await btn('Find my colors').waitFor()
    await shot('draft')
    await click('Close')
    await click('Undo')
    assert.equal(await art(), refined)
    record('Local picture opens the 3D draft tool. Undo restores the model.')
  } else await click('Close')
  await send('Make it blue')
  await p.locator('.theirs').filter({ hasText: 'main color to blue' }).waitFor()
  await send('Make it 95 mm')
  await p.locator('.theirs').filter({ hasText: 'longest side to 95 mm' }).waitFor()
  await send(change)
  assert.match(await p.getByLabel('Local picture description').inputValue(), /cute beagle dog/)
  await click('Close')
  await click('Undo')
  await click('Undo')
  assert.equal(await art(), refined)
  record('A local color change and resize keep the original subject, support Undo and add no calls.')
  const testPhoto = process.argv.find((x) => x.startsWith('--studio-photo='))?.slice('--studio-photo='.length)
  if (testPhoto) {
    await click('Photo')
    await p.locator('input[type="file"]').last().setInputFiles(path.resolve(testPhoto))
    await click('Draft from photo')
    await p.getByLabel('What matters most?').fill('Keep my long ears and paws.')
    await click('Find my colors')
    await btn('Use these colors').waitFor()
    const colors = await p.getByLabel('Suggested spool colors').locator('code').allTextContents()
    assert(colors.length > 0 && colors.length <= 4)
    const brief = p.getByLabel('What matters most?')
    const originalBrief = await brief.inputValue()
    await click('Use these colors')
    const withColors = await brief.inputValue()
    assert(withColors.startsWith(originalBrief))
    assert(colors.every((c) => withColors.includes(c)))
    assert(await btn('Use these colors').isDisabled())
    report.swatches = colors
    await shot('palette')
    record('Local photo analysis adds color suggestions once and preserves the description.')
    await click('Draft and refine with SubQ')
    const outlines = p.getByRole('checkbox', { name: 'The green outlines look right' })
    await outlines.waitFor()
    assert(!(await outlines.isChecked()))
    await outlines.check()
    await shot('shadow-check')
    assert(await outlines.isChecked())
    report.checkedShadows = true
    await click('Back to photos')
    record('Shadow comparison needs confirmation. Selecting and leaving the preview sends no photos.')
  }
  const calls = await app.evaluate(() => globalThis.requests)
  assert.equal(calls.length, 5)
  for (const row of calls) assert.deepEqual(row, ['https://api.subq.ai/v1/chat/completions', 16000, true])
  assert.deepEqual(report.errors, [])
  record('Only explicit AI calls sent the active nozzle. The photo route added no provider requests.')
  report.status = 'passed'
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2))
  await app.close().catch(() => {})
  fs.rmSync(root, { recursive: true, force: true })
}

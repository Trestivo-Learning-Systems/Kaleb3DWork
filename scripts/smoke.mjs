import { _electron } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-smoke-'))
const out = path.resolve('output/playwright')
await fs.mkdir(out, { recursive: true })
const results = {
  time: new Date().toISOString(),
  platform: process.platform,
  tests: [],
  errors: [],
  source: {},
}
for (const f of ['desktop/main.cjs', 'desktop/preload.cjs', 'ui/index.html'])
  results.source[f] = createHash('sha256')
    .update(await fs.readFile('dist/' + f))
    .digest('hex')
if (process.env.KALEB_ASAR)
  results.source.asar = createHash('sha256')
    .update(await fs.readFile(process.env.KALEB_ASAR))
    .digest('hex')
const app = await _electron.launch({
  args: ['--user-data-dir=' + profile, process.env.KALEB_ASAR || '.'],
  timeout: 18000,
})
try {
  const p = await app.firstWindow()
  p.on('pageerror', (err) => results.errors.push(err.message))
  p.on('console', (entry) => {
    if (entry.type() === 'error') results.errors.push(entry.text().slice(0, 260))
  })
  p.setDefaultTimeout(12000)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = async (name) => button(name).click()
  const see = async (name) => p.getByText(name, { exact: true }).first().waitFor()
  const shot = async (name) => p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
  const size = async (w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
      [w, h],
    )
    await p.waitForTimeout(250)
  }
  const ok = (test) => {
    console.log('PASS', test)
    results.tests.push(test)
  }
  await see('Sunny Robot')
  await p.locator('.picture img').waitFor()
  const natural = await p.locator('.picture img').evaluate((im) => im.naturalWidth)
  assert(natural >= 700)
  const read = await p.evaluate(() => ({ node: typeof window.require, methods: Object.keys(window.studio) }))
  assert.equal(read.node, 'undefined')
  assert(!read.methods.some((k) => /credential|decrypt|secret/i.test(k)))
  ok('login-free startup, concept and isolated renderer')
  for (const [w, h] of [
    [950, 640],
    [1280, 690],
    [1366, 768],
    [1440, 900],
  ]) {
    await size(w, h)
    const layout = await p.evaluate(() =>
      [...document.querySelectorAll('.workspace,.editor,.editing,.buddy,.tiles,.stageHead')].map((e) => [
        e.className,
        e.scrollWidth - e.clientWidth,
        e.scrollHeight - e.clientHeight,
      ]),
    )
    assert(!layout.some(([, x]) => x > 2), JSON.stringify(layout))
    await shot('workspace-' + w)
  }
  ok('four laptop sizes')
  await click('Prompt tips')
  await shot('prompt-tips')
  await click('Try this prompt')
  assert.match(await p.getByLabel('Message your design buddy').inputValue(), /85 mm/)
  await p.getByLabel('Message your design buddy').fill('')
  await click('Prompt tips')
  await click('Remix the AI castle')
  await see('Twin-Tower Blue Castle')
  await shot('castle')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  await click('Check my model')
  await see('Mesh checked')
  await shot('castle-check')
  await click('Close')
  await click('Robot')
  ok('guided prompt and editable AI castle without sending a message')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  const canvas = p.locator('.viewCanvas canvas')
  await canvas.waitFor()
  await shot('mesh')
  const rect = await canvas.boundingBox()
  await p.mouse.move(rect.x + rect.width * 0.48, rect.y + rect.height * 0.5)
  await p.mouse.down()
  await p.mouse.move(rect.x + rect.width * 0.7, rect.y + rect.height * 0.6, { steps: 6 })
  await p.mouse.up()
  for (const side of ['Front', 'Right', 'Back', 'Left', 'Top', 'Angle']) await click(side)
  await p.getByTitle('Zoom in').click()
  await p.getByTitle('Reset view').click()
  ok('actual model, drag, zoom and six angles')
  await click('Check my model')
  await see('Mesh checked')
  const sheet = await p.locator('.reviewSheet').getAttribute('src')
  assert(sheet.startsWith('data:image/jpeg;base64,'))
  await fs.writeFile(path.join(out, 'robot-views.jpg'), Buffer.from(sheet.split(',')[1], 'base64'))
  await shot('checkup')
  await p.getByText('Could it tip over?').click()
  await p.locator('.balance svg').waitFor()
  await shot('balance')
  await p.getByText('Could it tip over?').click()
  await click('Flash Studio guide')
  await see('AD5X guide')
  await shot('guide')
  await p.getByLabel('Slot for color 1').selectOption('1')
  await p.getByLabel('Slot for color 2').selectOption('1')
  await p.getByText(/Two colors use the same slot/).waitFor()
  await p.getByText(/This project starts with 1.75/).waitFor()
  await click('One-color test')
  assert.equal(await p.locator('.guideColors select').count(), 1)
  assert.equal(await p.getByLabel('Slot for color 1').inputValue(), '')
  await click('Need a reminder about channel colors?')
  await see('Match the preview to the printer')
  ok('IFS practice match, mismatch hints, single color and troubleshooting')
  await click('Spools')
  await see('Channel 1')
  await p.getByPlaceholder('Example: sky blue').fill('Test sky')
  await shot('spools')
  await click('Keep guide on top')
  await button('Unpin guide').waitFor()
  await p.waitForTimeout(300)
  await shot('pinned')
  await click('Unpin guide')
  await click('Done')
  ok('mesh inspection into settings, pinning and spool entry')
  await click('Settings')
  await see('Studio settings')
  await shot('settings')
  const key = p.getByLabel('New API key')
  assert.equal(await key.inputValue(), '')
  await key.fill('synthetic-disposable-entry')
  assert.equal(await key.getAttribute('type'), 'password')
  await click('Show new key')
  assert.equal(await key.getAttribute('type'), 'text')
  await click('Close')
  await click('Settings')
  assert.equal(await p.getByLabel('New API key').inputValue(), '')
  await click('Close')
  ok('key entry mask, reveal new entry and discard unsaved text')
  await click('Rocket')
  await click('Undo')
  await see('Sunny Robot')
  await click('Redo')
  await click('Save')
  await see('Saved to My builds')
  await click('Vase')
  await click('My builds')
  await p.locator('.savedGrid button').first().click()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  await p.reload()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  await p.getByTitle('Set up spools').click()
  assert.equal(await p.getByPlaceholder('Example: sky blue').inputValue(), 'Test sky')
  await click('Done')
  ok('undo, redo, local build shelf, resume and spool persistence')
  await p.getByLabel('Message your design buddy').fill('A blue robot 80 mm tall')
  await click('Make picture')
  await p.locator('.draftLink').waitFor()
  assert.equal(await p.getByLabel('Size in millimeters').inputValue(), '80')
  await shot('offline-design')
  await click('Ask')
  await p.getByLabel('Message your design buddy').fill('What is AI?')
  await click('Ask buddy')
  await p.locator('.theirs').nth(1).waitFor()
  await click('Back to starters')
  await click('Design')
  ok('offline conversation and explicit picture stage')
  for (const name of ['Rocket', 'Spinner', 'Vase', 'Tray', 'Name tag']) {
    await click(name)
    await click('Build in 3D')
    await button('Check my model').waitFor()
    await click('Check my model')
    await see('Mesh checked')
    await shot(name.replace(' ', '-') + '-check')
    const src = await p.locator('.reviewSheet').getAttribute('src')
    await fs.writeFile(
      path.join(out, name.replace(' ', '-') + '-views.jpg'),
      Buffer.from(src.split(',')[1], 'base64'),
    )
    await click('Close')
  }
  ok('all six template builds and mesh view sheets')
  // Replace only the native save dialog so test exports stay in the temporary profile.
  await app.evaluate(({ dialog }, folder) => {
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled: false,
      filePath: folder + '/sample.' + opts.filters[0].extensions[0],
    })
  }, profile)
  for (const [label, extension] of [
    ['3MF model with color parts', '3mf'],
    ['One-color AD5X test project', '3mf'],
    ['STL model in one color', 'stl'],
    ['Idea picture as JPG', 'jpg'],
  ]) {
    await click('Export')
    await click(label)
    await p.locator('dialog').waitFor({ state: 'detached' })
    const file = path.join(profile, 'sample.' + extension)
    const data = await fs.readFile(file)
    assert.ok(data.byteLength > 300)
    if (extension === '3mf') assert.equal(data.readUInt32LE(), 0x04034b50)
    if (extension === 'jpg') assert.equal(data.readUInt16BE(), 0xffd8)
    if (extension === 'stl') assert.equal(84 + 50 * data.readUInt32LE(80), data.byteLength)
    await fs.unlink(file)
  }
  ok('desktop file export of color 3MF, single 3MF, STL and JPEG')
  await click('Rocket')
  await click('Export')
  await click('Idea picture as JPG')
  await p.locator('dialog').waitFor({ state: 'detached' })
  await click('Name tag')
  await click('Photo')
  await p.locator('input[type=file]').setInputFiles(path.join(profile, 'sample.jpg'))
  await click('Draft from photo')
  await see('Use this photo for a draft?')
  await button('Select and set up SubQ').waitFor()
  await shot('draft-options')
  await click('Make a picture tile')
  await see('Picture tile')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  await click('Compare photo')
  await p.locator('.comparison canvas').waitFor()
  await p.waitForTimeout(150)
  await shot('picture-tile')
  await click('Back to my tile')
  await click('Check my model')
  await see('Mesh checked')
  await shot('tile-check')
  await click('Close')
  await click('Undo')
  await button('Draft from photo').waitFor()
  await click('Undo')
  ok('local image preview, no-key gate, raised tile mesh and undo')
  // Load a synthetic saved reference draft to verify comparison with no credentials.
  await p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('kaleb-studio-v1', 1)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const tx = db.transaction('projects', 'readwrite')
    const reference = document.querySelector('.picture img').src
    tx.objectStore('projects').put({
      id: 'comparison',
      date: Date.now() + 5000,
      project: {
        design: {
          kind: 'tag',
          name: 'My comparison',
          size: 80,
          text: 'KALEB',
          color: '#8b5bd2',
          accent: '#ffffff',
        },
        reference,
      },
    })
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = reject
    })
    db.close()
  })
  await p.reload()
  await p.locator('.picture img').waitFor()
  await click('My builds')
  await p.getByText('My comparison', { exact: true }).click()
  await click('Compare photo')
  await p.locator('.comparison img').nth(1).waitFor()
  await click('Close')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  await click('Compare photo')
  await p.locator('.comparison canvas').waitFor()
  await p.waitForTimeout(150)
  await shot('compare')
  await click('Describe a change')
  assert.match(await p.getByLabel('Message your design buddy').inputValue(), /Keep the same/)
  ok('compare saved reference to picture and interactive mesh, then refine')
  assert.deepEqual(results.errors, [])
  await size(1366, 768)
  await click('Photo')
  await button('Try dinosaur').waitFor()
  await shot('practice')
  await click('Try dinosaur')
  await see('Spiky Dino')
  await click('Edit parts')
  await p.getByLabel('Choose a piece').selectOption('15')
  await p.getByLabel('Control point').selectOption('5')
  const editor = p.getByRole('dialog')
  await editor.getByRole('button', { name: 'Right', exact: true }).click()
  await shot('bend')
  await click('Undo change')
  await editor.getByText('More ways to edit').click()
  await click('Make a copy')
  assert.equal(await p.getByLabel('Choose a piece').inputValue(), '16')
  await click('Remove piece')
  await click('Undo change')
  await click('Undo change')
  await click('Keep changes')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  await click('Compare photo')
  await click('Match my photos')
  await button('Keep this fit').waitFor()
  await p.waitForTimeout(200)
  await shot('local-fit')
  await click('Original')
  await click('Suggested fit')
  await click('Keep this fit')
  await button('Check my model').waitFor()
  await click('Compare photo')
  await p.locator('.comparison canvas').waitFor()
  await p.waitForTimeout(120)
  await shot('fitted-dino')
  await click('Close')
  await click('Refine from photos')
  await p.locator('.sixMini').waitFor()
  await button('Select and set up SubQ').waitFor()
  await shot('consent')
  await click('Close')
  await click('Undo')
  await button('Build in 3D').waitFor()
  ok('practice dinosaur, bend editing, copy and remove, undo, fit preview and six-view consent')
  await click('Photo')
  await click('Try biplane')
  await click('Build in 3D')
  await click('Check my model')
  await click('Try a display base')
  await button('Keep base').waitFor()
  await button('Keep base').scrollIntoViewIfNeeded()
  await shot('stand')
  await click('Keep base')
  await click('Check my model')
  await see('Mesh checked')
  assert.equal(await button('Try a display base').count(), 0)
  await shot('standing-plane')
  await click('Close')
  await click('Save')
  await see('Saved to My builds')
  await p.reload()
  await see('Toy Biplane')
  await click('Edit parts')
  assert.equal(await p.locator('option').filter({ hasText: 'Display base' }).count(), 1)
  await click('Keep changes')
  ok('practice plane, balance warning, base preview and correction, saved editable part')
  assert.deepEqual(results.errors, [])
  results.status = 'passed'
} catch (err) {
  results.status = 'failed'
  results.failure = String(err).slice(0, 1200)
  const win = app.windows()[0]
  if (win) await win.screenshot({ path: path.join(out, 'failure.png'), scale: 'css' }).catch(() => {})
  throw err
} finally {
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(results, null, 2))
  await app.close()
  await fs.rm(profile, { recursive: true, force: true })
}

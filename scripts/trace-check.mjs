// Exercise the full two-photo workflow offline, including the exact file bytes written by the app.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { _electron } from 'playwright'
import assert from 'node:assert/strict'
const root = path.resolve('../../3D Models/Kaleb3DWork/Photo Sculpt V2/Working')
const id = process.argv[2] || 'trace'
if (!['trace', 'rounded', 'shipround', 'remixround'].includes(id)) throw Error('Choose a reference.')
const single = id !== 'trace'
const boat = id === 'shipround' || id === 'remixround'
const original = boat
  ? path.join(root, 'Benchmarks', 'illustration-v1')
  : path.join(root, 'Benchmarks', '20261228-synthetic-multiview-r1', 'blue-chubby-dinosaur')
const folder = path.join(root, new Date().toISOString().replace(/[:.]/g, '-') + '-' + id)
fs.mkdirSync(folder)
console.log(folder)
const file = (n) => path.join(folder, n)
const hash = (b) => createHash('sha256').update(b).digest('hex')
const save = (n, bytes) => {
  fs.writeFileSync(file(n), bytes, { flag: 'wx' })
  return hash(bytes)
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-qa-'))
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, process.env.KALEB_ASAR || '.'] })
const record = {
  id,
  reference: original,
  view: single ? 'front' : 'pair',
  subject: boat ? 'ship' : 'dino',
  hashes: {},
  errors: [],
}
if (process.env.KALEB_ASAR) record.hashes.asar = hash(fs.readFileSync(process.env.KALEB_ASAR))
try {
  const p = await app.firstWindow()
  p.on('pageerror', (e) => record.errors.push(e.message))
  p.setDefaultTimeout(12000)
  await app.evaluate(({ BrowserWindow, dialog }, folder) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1366, 768)
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled: false,
      filePath: folder + '/model.' + opts.filters[0].extensions[0],
    })
  }, folder)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const shot = async (name) => {
    record.hashes[name] = save(name + '.png', await p.screenshot({ scale: 'css' }))
  }
  await p.locator('.picture img').waitFor()
  assert.deepEqual(await p.evaluate(async () => (await window.studio.settings()).connected), [])
  await click('Photo')
  const source =
    id === 'remixround' ? path.resolve('output/native/gentle.png') : path.join(original, 'front.jpg')
  await p.locator('input[type=file]').setInputFiles(source)
  await click('Draft from photo')
  await click('Straight on')
  if (single) {
    await click('Round this outline offline')
    if (id === 'rounded') await p.getByLabel('Fill holes inside the outline').check()
    await p.getByLabel('Rounded depth').press('ArrowRight')
    await p.waitForTimeout(350)
    await shot('outlines')
    for (const value of [75, 100, 125, 145, 45]) {
      if (await btn('Use my outline').isEnabled()) break
      await p.getByLabel('Ignore shadows').evaluate((el, n) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, n)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
      await p.waitForTimeout(300)
    }
    await shot('shape')
    await click('Use my outline')
  } else {
    await p.getByLabel('Right side photo').setInputFiles(path.join(original, 'right.jpg'))
    await btn('Trace both outlines offline').waitFor()
    await shot('two-photos')
    await click('Trace both outlines offline')
    await p.locator('.comparison img').nth(1).waitFor()
    await shot('outlines')
    await click('Use these outlines')
  }
  await click('Build in 3D')
  await p.locator('.error,[role=alert]').or(btn('Check my model')).first().waitFor()
  if (!(await btn('Check my model').count()))
    throw Error((await p.locator('.error,[role=alert]').first().innerText()).slice(0, 300))
  await shot('mesh')
  await click('Compare photo')
  await p.locator('.comparison canvas').waitFor()
  await p.waitForTimeout(180)
  await shot('compare')
  if (!single) await click('Right side')
  await p.waitForTimeout(200)
  await shot('side')
  await click('Close')
  await click('Check my model')
  const sheet = await p.locator('.reviewSheet').getAttribute('src')
  record.hashes.sheet = save('views.jpg', Buffer.from(sheet.split(',')[1], 'base64'))
  await shot('review')
  await click('Close')
  for (const name of ['3MF model with color parts', 'STL model in one color']) {
    await click('Export')
    await click(name)
    await p.locator('dialog').waitFor({ state: 'detached' })
  }
  const project = await p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('kaleb-studio-v1', 1)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const req = db.transaction('projects').objectStore('projects').get('working')
    const r = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return r.project
  })
  assert(project.trace)
  if (single) {
    assert.equal(project.rounded.depth, 37)
    if (id === 'rounded') assert(project.rounded.fill)
    record.rounded = project.rounded
  }
  if (id === 'remixround') save('source.png', fs.readFileSync(source))
  record.hashes.design = save('design.json', JSON.stringify(project.design, null, 2))
  for (const [name, ref] of [
    ['front', project.reference],
    ['right', project.side],
  ]) {
    if (!ref) continue
    record.hashes[name] = hash(
      fs.readFileSync(name === 'front' ? source : path.join(original, name + '.jpg')),
    )
    record.hashes[name + 'Sample'] = save(name + '.jpg', Buffer.from(ref.split(',')[1], 'base64'))
  }
  record.hashes.stl = hash(fs.readFileSync(file('model.stl')))
  record.hashes.project = hash(fs.readFileSync(file('model.3mf')))
  record.parts = [project.design.color.toUpperCase()]
  await click('Save')
  await p.getByText('Saved to My builds', { exact: true }).waitFor()
  await click('My builds')
  await p.locator('.savedGrid button').first().click()
  await p.getByText(single ? 'Rounded outline plan' : 'Two-view outline plan', { exact: true }).waitFor()
  assert.deepEqual(record.errors, [])
  record.status = 'passed'
} catch (e) {
  record.failure = String(e).slice(0, 500)
  await app
    .windows()[0]
    ?.screenshot({ path: file('failed.png'), scale: 'css' })
    .catch(() => {})
  console.log(record.failure)
  process.exitCode = 1
} finally {
  save('result.json', JSON.stringify(record, null, 2))
  await app.close()
  fs.rmSync(profile, { recursive: true, force: true })
}

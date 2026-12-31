import sharp from 'sharp'
import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-designlab-'))
const out = path.resolve(process.env.DETAIL_OUTPUT || 'output/verification/designlab')
const exportsDir = process.env.DETAIL_MODELS || root
for (const dir of [out, exportsDir]) await fs.mkdir(dir, { recursive: true })
const hash = async (f) =>
  createHash('sha256')
    .update(await fs.readFile(f))
    .digest('hex')
const proof = {
  status: 'testing',
  package: process.env.KALEB_ASAR ? await hash(process.env.KALEB_ASAR) : 'dev',
  checks: [],
  exports: {},
  errors: [],
}
const pass = (name) => {
  console.log('PASS', name)
  proof.checks.push(name)
}
const app = await _electron.launch({ args: ['--user-data-dir=' + root, process.env.KALEB_ASAR || '.'] })
const p = await app.firstWindow()
p.setDefaultTimeout(14000)
p.on('pageerror', (e) => proof.errors.push(e.message))
p.on('console', (e) => {
  if (e.type() === 'error') proof.errors.push(e.text().slice(0, 225))
})
p.on('request', (r) => {
  if (/^https?:/i.test(r.url())) proof.errors.push(new URL(r.url()).origin)
})
const btn = (name, scope = p) => scope.getByRole('button', { name, exact: typeof name === 'string' })
const click = (name, scope) => btn(name, scope).click()
const shot = async (name) => {
  await p.waitForTimeout(220)
  await p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
}
const size = async (w, h) => {
  await app.evaluate(
    ({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y),
    [w, h],
  )
  await p.waitForTimeout(150)
}
const write = async (name, by) => {
  const file = path.join(exportsDir, name)
  try {
    await fs.access(file)
    throw Error('Use an empty model trial folder')
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
  await by()
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fs.stat(file)).size > 200) break
    } catch {}
    await p.waitForTimeout(100)
  }
  await p.waitForTimeout(150)
  proof.exports[name] = await hash(file)
}
const lab = p.locator('.designLab'),
  lens = p.locator('dialog.detailLens')
const load = async (name) => {
  await click(name, lab)
  await lab.locator('canvas').first().waitFor()
  await lab.locator('button.primary:enabled').waitFor()
}
try {
  await size(950, 640)
  await click('Design lab')
  await load('Biscuit the Beagle')
  await shot('lab-950')
  assert(await lab.evaluate((el) => el.scrollWidth <= el.clientWidth + 2))
  await size(1280, 740)
  for (const name of [
    'Biscuit the Beagle',
    'Mira Moon Explorer',
    'Pip the Little Dragon',
    'A round base',
    'A simple block',
  ]) {
    await load(name)
    await shot(name.split(' ').join('-'))
  }
  pass('All illustrated starters and the simple bases build with the local preview worker')
  await click('Use model', lab)
  await click('Measure and look inside')
  await click('Top', lens)
  const surface = lens.locator('.viewCanvas canvas')
  const rect = await surface.boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  const delta = (Math.min(rect.width, rect.height) / (1.47 * 60)) * 10
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 60, y + 32, { steps: 5 })
  await p.mouse.move(x, y)
  await p.mouse.up()
  assert.equal(await lens.locator('.lensPins g:visible').count(), 0)
  await click('Top', lens)
  await p.mouse.click(x - delta, y)
  await p.mouse.click(x + delta, y)
  const measure = async () => parseFloat(await lens.locator('.lensReadout > b').innerText())
  assert(Math.abs((await measure()) - 20) < 0.3)
  await click('Clay', lens)
  await shot('ruler')
  await click('Edges', lens)
  await click('Angle', lens)
  await shot('mesh-inspect')
  await click('Inside', lens)
  await p.waitForFunction(() => document.querySelector('.cutCanvas')?.width > 300)
  const cut = await lens.locator('canvas.cutCanvas').boundingBox()
  const half = Math.min(cut.width / 60, cut.height / 42) * 0.76 * 30
  await p.mouse.click(cut.x + cut.width / 2 - half, cut.y + cut.height / 2)
  await p.mouse.click(cut.x + cut.width / 2 + half, cut.y + cut.height / 2)
  assert(Math.abs((await measure()) - 60) < 0.01)
  await shot('cross-section')
  for (const axis of ['X', 'Y', 'Z']) {
    await click(axis, lens)
    await lens.locator('input[type=range]').press('ArrowRight')
    assert.equal(await lens.locator('.lensReadout > b').count(), 0)
  }
  await p.keyboard.press('Escape')
  await lens.waitFor({ state: 'detached' })
  pass('Surface picks, drag suppression, 20 mm span, snapped 60 mm section, resets on all axes')
  await click('Design lab')
  await load('Biscuit the Beagle')
  await click('Use model', lab)
  await shot('biscuit-studio')
  for (const [ext, label] of [
    ['3mf', '3MF model with color parts'],
    ['stl', 'STL model in one color'],
  ]) {
    await click('Export')
    await write('Biscuit.' + ext, () => click(label))
    await p.getByText('Save a file', { exact: true }).waitFor({ state: 'hidden' })
  }
  pass('The main Studio exports a real sculpture as a multicolor 3MF and a fused STL')
  await click('Design lab')
  await load('Workshop badge')
  await click('Use model', lab)
  await size(950, 640)
  await shot('badge-studio-950')
  await click('Modify a copy')
  const rx = p
    .locator('dialog')
    .filter({ has: p.locator('.rxPreview') })
    .first()
  await click('Details', rx)
  await click('Letters', rx)
  await click('Top', rx)
  const badge = rx.locator('.viewCanvas canvas')
  await badge.click()
  await rx.getByLabel(/Letters or numbers/).fill('Kaleb 3D!')
  await rx.getByLabel('Width (mm)', { exact: true }).fill('42')
  await rx.getByLabel('Use a separate color').check()
  await shot('lettering-950')
  await click('Preview and keep', rx)
  await p.getByText(/Preview updated/).waitFor()
  await size(1320, 800)
  await click('Top', rx)
  await shot('badge-top')
  await click('Measure and look inside', rx)
  await click('Inside', lens)
  await shot('badge-inside')
  await p.keyboard.press('Escape')
  await lens.waitFor({ state: 'detached' })
  assert(await rx.isVisible())
  for (const ext of ['3mf', 'stl']) await write('Badge.' + ext, () => click('Save ' + ext.toUpperCase(), rx))
  await click('Close', rx)
  await p.getByText('Workshop badge', { exact: true }).first().waitFor()
  await click('Edit parts')
  await p.getByText('Shape by shape', { exact: true }).waitFor()
  assert.equal(await p.getByLabel('Choose a piece').locator('option').count(), 3)
  await click('Keep changes')
  await btn('Check my model').waitFor()
  pass(
    'Studio → independent copy → pick face → raised letters → nested inspector → two exports → editable original',
  )
  await click('Design lab')
  await load('A round base')
  await click('Edit parts', lab)
  const panel = p.locator('.partWorkbench')
  await click('Curve', panel)
  await click('View from Top', panel)
  const face = panel.locator('.viewCanvas canvas')
  const b = await face.boundingBox()
  await p.mouse.click(b.x + b.width / 2 + Math.min(b.width, b.height) * 0.195, b.y + b.height / 2)
  await btn('Keep changes', panel).waitFor()
  await panel.locator('button.primary:enabled').waitFor()
  assert.equal(await p.getByLabel('Choose a piece').inputValue(), '1')
  await p.getByLabel('Control point').selectOption('1')
  await click('Insert point', panel)
  assert.equal(await p.getByLabel('Control point').locator('option').count(), 5)
  await click('Real 3D', panel)
  await panel.getByText('More ways to edit').click()
  await p.getByLabel('Radial copies').selectOption('6')
  await click('Repeat around center', panel)
  await panel.locator('button.primary:enabled').waitFor()
  assert.equal(await p.getByLabel('Choose a piece').locator('option').count(), 7)
  await shot('curve-array')
  await click('Keep changes', panel)
  await btn('Check my model').waitFor()
  pass('Direct surface placement, inserted curve bend and six-copy radial array')
  await click('Design lab')
  await load('A simple block')
  await click('Use model', lab)
  await click('Modify a copy')
  await click('Details', rx)
  await click('Stamp', rx)
  const pad = rx.locator('.stampPad')
  await click('Clear', pad)
  const sketch = pad.locator('canvas')
  await sketch.scrollIntoViewIfNeeded()
  const c = await sketch.boundingBox()
  const move = (x, y) => p.mouse.move(c.x + c.width * x, c.y + c.height * y, { steps: 5 })
  await move(0.2, 0.55)
  await p.mouse.down()
  await move(0.38, 0.73)
  await move(0.78, 0.25)
  await p.mouse.up()
  await shot('stamp-drawing')
  await click('Undo stroke', pad)
  await click('Paw', pad)
  await rx.getByLabel('Use a separate color').check()
  await click('Apply detail', rx)
  await p.getByText(/Preview updated/).waitFor()
  await click('Top', rx)
  await shot('stamp-top')
  for (const ext of ['3mf', 'stl']) await write('Paw.' + ext, () => click('Save ' + ext.toUpperCase(), rx))
  pass('Draw, undo, apply a two-color stamp and export as 3MF and fused STL')
  await click('Details', rx)
  await click('Letters', rx)
  await click('Front', rx)
  await rx.getByLabel(/Letters or numbers/).fill('Biscuit')
  await rx.getByLabel('Width (mm)', { exact: true }).fill('38')
  await rx.getByLabel('Use a separate color').check()
  await badge.click()
  await rx.getByText(/Blue sticks out/).waitFor()
  await shot('wall-preview')
  await click('Apply detail', rx)
  await rx.locator('.rxToolStatus').waitFor({ state: 'detached' })
  assert.equal(await rx.locator('.rxSize').innerText(), '60 × 43.3 × 25.2 mm')
  await click('Front', rx)
  await shot('wall-letters')
  await click('Details', rx)
  await click('Stamp', rx)
  const picture = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><rect width="140" height="140" fill="white"/><circle r="54" cx="70" cy="70" stroke="#555" stroke-width="20" fill="none"/><path d="M40 70 L60 90 L98 50" stroke="black" stroke-width="12" fill="none"/></svg>',
    ),
  )
    .png()
    .toBuffer()
  await rx
    .getByLabel('Trace a picture')
    .setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: picture })
  await rx.getByLabel('Darkness').press('ArrowRight')
  await rx.getByLabel('Action', { exact: true }).selectOption('cut')
  await rx.getByLabel('Width (mm)', { exact: true }).fill('14')
  await rx.getByLabel('Depth / letter height (mm)', { exact: true }).fill('14')
  await click('Right', rx)
  await badge.click()
  await rx.getByText(/Orange cuts in/).waitFor()
  await shot('etch-preview')
  await click('Apply detail', rx)
  await rx.locator('.rxToolStatus').waitFor({ state: 'detached' })
  await click('Right', rx)
  await shot('wall-etching')
  await click('Angle', rx)
  await shot('name-block')
  for (const ext of ['3mf', 'stl'])
    await write('NameBlock.' + ext, () => click('Save ' + ext.toUpperCase(), rx))
  pass('Place colored letters on the front. Trace a PNG and engrave the right face. Export both formats.')
  assert.deepEqual(proof.errors, [])
  proof.status = 'passed'
} catch (e) {
  proof.status = 'failed'
  proof.failure = String(e).slice(0, 650)
  await shot('failure').catch(() => {})
  console.log((await p.locator('body').innerText()).slice(-620))
  throw e
} finally {
  await fs.writeFile(path.join(out, 'detail.json'), JSON.stringify(proof, null, 2))
  await app.close()
  await fs.rm(root, { recursive: true, force: true })
}

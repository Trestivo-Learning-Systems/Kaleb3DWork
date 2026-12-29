import { _electron } from 'playwright'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
const target = process.env.KALEB_ASAR
const out = path.resolve('output/printers')
await fs.mkdir(out, { recursive: true })
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-printer-'))
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, target || '.'], timeout: 30000 })
const p = await app.firstWindow()
p.setDefaultTimeout(9000)
const report = {
  asar: target
    ? createHash('sha256')
        .update(await fs.readFile(target))
        .digest('hex')
    : null,
  checks: [],
  errors: [],
}
const pass = (what) => {
  report.checks.push(what)
  console.log('Pass', what)
}
p.on('pageerror', (e) => report.errors.push(e.message))
const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const click = async (name) => button(name).click()
const label = (name) => p.getByLabel(name, { exact: true })
const shot = async (name) => p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
const save = (file) =>
  app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
const portable = async (file, single = false) => {
  const members = unzipSync(await fs.readFile(file))
  assert.deepEqual(Object.keys(members).sort(), ['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels'])
  const xml = strFromU8(members['3D/3dmodel.model'])
  assert(!/gcode|AD5X|printer_settings/i.test(xml))
  assert.equal(xml.match(/displaycolor=/g).length === 1, single)
}
const spool = p.getByPlaceholder('Example: sky blue')
const slots = p.locator('.guide__channel-head')
const printers = async () => {
  await p.locator('.device').click()
  await click('Printers')
}
const refresh = async () => {
  await p.reload()
  await p.locator('.device').waitFor()
}
try {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(950, 640))
  await p.locator('.device').waitFor()
  await p.evaluate(() =>
    localStorage.setItem('kaleb3d.ad5x.spools.v1', JSON.stringify([{ color: 'Sea blue' }])),
  )
  await p.locator('.device').click()
  assert.equal(await spool.inputValue(), 'Sea blue')
  assert.equal(await slots.count(), 4)
  await click('Add or switch printer')
  await p.getByText('Compare nozzle sizes', { exact: true }).click()
  const comparison = p.locator('.nozzleComparison')
  assert.match(await comparison.innerText(), /0.2 mm.*Tiny lettering/)
  assert.match(await comparison.innerText(), /0.25 mm.*Fine detail on the AD5X/)
  assert.match(await comparison.innerText(), /0.6 mm.*Chunky parts/)
  assert.match(await comparison.locator('.current').innerText(), /0.4 mm.*Everyday models/)
  assert.equal(await p.locator('.printerName').textContent(), 'AD5X')
  await p.getByTitle('Copy AD5X').click()
  assert.equal(await label('Nozzle (mm)').inputValue(), '0.4')
  await label('Nozzle (mm)').fill('0.25')
  await p.getByText(/Start with details about 0.5 mm wide/).waitFor()
  await click('Cancel')
  assert.equal(await p.locator('.printerName').textContent(), 'AD5X')
  pass('Size comparison keeps the stock profile selected. Copy shows advice for the edited nozzle.')
  await click('Add printer')
  await label('Printer name').fill('Mini')
  await click('Save printer')
  await p.locator('.printers [role=alert]').waitFor()
  for (const [field, value] of [
    ['Width X (mm)', '60'],
    ['Depth Y (mm)', '65'],
    ['Height Z (mm)', '30'],
    ['Nozzle (mm)', '0.6'],
  ])
    await label(field).fill(value)
  await label('Printer name').fill('ad5x')
  await click('Save printer')
  await p.getByText(/That name is taken/).waitFor()
  await label('Printer name').fill('Mini')
  await shot('create')
  await click('Save printer')
  await p.getByText('Mini guide').waitFor()
  pass('Legacy AD5X notes survive. Invalid dimensions and duplicate names rejected.')
  await click('Spools')
  assert.equal(await slots.count(), 1)
  assert.equal(await spool.inputValue(), '')
  await spool.fill('Gold')
  await click('Done')
  await refresh()
  await p.locator('.device').click()
  assert.equal(await spool.inputValue(), 'Gold')
  await click('Show the safe steps')
  assert(!/IFS/.test(await p.locator('.guide').innerText()))
  await click('Done')
  pass('Custom selection, isolated notes and generic filament help persist.')
  await click('Build in 3D')
  await button('Check my model').waitFor()
  await click('Check my model')
  await p.locator('.printerFit.tooBig').waitFor()
  await click('Print guide')
  assert.equal(await p.locator('.guideColors select').count(), 1)
  await p
    .locator('.guide p')
    .filter({ hasText: /Start with details about 1.2 mm wide/ })
    .waitFor()
  assert(!/AD5X|IFS|Flash Studio|Tree supports start on/.test(await p.locator('.guide').innerText()))
  await shot('size')
  const single = path.join(profile, 'single.3mf')
  await save(single)
  await click('Save 3MF for my slicer')
  await p.locator('.guide').waitFor({ state: 'detached' })
  await portable(single, true)
  pass('Oversize warning, single-spool fallback and portable one-color 3MF.')
  const color = path.join(profile, 'colors.3mf')
  await save(color)
  await click('Export')
  await click('3MF model with color parts')
  await p.locator('dialog').waitFor({ state: 'detached' })
  await portable(color)
  await click('Open model')
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, color)
  await click(/Browse any folder/)
  await p.locator('.rxSize').waitFor()
  const edited = path.join(profile, 'copy.3mf')
  await save(edited)
  await click('Save 3MF')
  await p.getByText(/3MF copy saved/).waitFor()
  await portable(edited)
  await click('Check six views')
  await click('Print guide')
  await click('Printers')
  await p.getByTitle('Edit Mini').click()
  await p.getByRole('combobox', { name: 'Build plate' }).selectOption('circle')
  await label('Diameter (mm)').fill('150')
  await label('Height Z (mm)').fill('180')
  await label('Spool slots').fill('3')
  await p.getByRole('combobox', { name: 'Slicer' }).selectOption('flash')
  await click('Save printer')
  await click('Spools')
  assert.equal(await slots.count(), 3)
  assert.equal(await spool.inputValue(), 'Gold')
  await click('Flash Studio')
  assert(!/AD5X|IFS|Tree supports start on/.test(await p.locator('.guide').innerText()))
  await p.getByText(/Fits the listed build volume/).waitFor()
  pass('Custom color 3MF reimport, worker export, round plate and Flash Studio option.')
  await click('Printers')
  await p.getByTitle('Copy Mini').click()
  await label('Printer name').fill('A long printer name for a small PC')
  await click('Save printer')
  await click('Keep guide on top')
  await button('Unpin guide').waitFor()
  await p.waitForTimeout(300)
  await shot('pinned')
  assert(await p.locator('.guide__tabs').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await click('Unpin guide')
  await p.waitForTimeout(300)
  await shot('printers')
  await p.getByTitle('Delete A long printer name for a small PC').click()
  await click('Keep')
  await p.getByTitle('Delete A long printer name for a small PC').click()
  await click('Remove printer')
  await p.getByText('AD5X guide').waitFor()
  await click('Spools')
  assert.equal(await spool.inputValue(), 'Sea blue')
  await click('Close guide')
  await p.locator('.rxSize').waitFor()
  pass('Copy, narrow window, cancel and confirm deletion, stock fallback and intact imported model.')
  await refresh()
  await click('Settings')
  await p.locator('.printerSettings > summary').click()
  await click(/Mini.*nozzle/)
  await click('Close')
  await refresh()
  assert.equal(await p.locator('.printerName').textContent(), 'Mini')
  await p.evaluate(() => localStorage.setItem('kaleb3d.printers.v1', '{broken'))
  await refresh()
  await p.locator('.device').click()
  await click('Restore AD5X')
  await p.getByText('AD5X guide').waitFor()
  assert(
    await p.evaluate(() =>
      Object.keys(localStorage).some(
        (k) => k.includes('printers.v1.damaged-') && localStorage.getItem(k) === '{broken',
      ),
    ),
  )
  pass('Settings switch and recovery of damaged profile data with backup.')
  assert.deepEqual(report.errors, [])
  report.status = 'passed'
  await fs.writeFile(path.join(out, 'results.json'), JSON.stringify(report, null, 2))
} catch (e) {
  await shot('failure').catch(() => {})
  console.log((await p.locator('body').innerText()).slice(-950))
  throw e
} finally {
  await app.close()
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 3 })
}

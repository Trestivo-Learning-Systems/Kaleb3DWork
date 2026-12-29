import { _electron } from 'playwright'
import path from 'node:path'
import fs from 'node:fs/promises'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
const out = path.resolve('output/samples')
await fs.mkdir(out, { recursive: true })
const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'k3d-samples-'))
const asar = process.env.KALEB_ASAR
const app = await _electron.launch({ args: ['--user-data-dir=' + folder, asar || '.'] })
const p = await app.firstWindow()
const checks = [],
  errors = []
const pass = (x) => {
  checks.push(x)
  console.log('Pass', x)
}
p.setDefaultTimeout(15000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push('external request')
})
const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (name) => btn(name).click()
const shot = async (name) => {
  await p.waitForTimeout(230)
  await p.screenshot({ path: out + '/' + name + '.png', scale: 'css' })
}
const resize = (w, h) =>
  app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h])
const choose = async (id) => {
  await p.locator('[data-piece="' + id + '"]').click()
  await p.waitForSelector('.rxSize,.rxError')
  assert.equal(
    await p.locator('.rxError').count(),
    0,
    (await p.locator('.rxError').allInnerTexts()).join(','),
  )
}
const save = async (material) => {
  const file = path.join(folder, material + '.3mf')
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
  await click('Save 3MF')
  await p.getByText(/3MF copy saved/).waitFor()
  const project = unzipSync(await fs.readFile(file))
  const cfg = JSON.parse(strFromU8(project['Metadata/project_settings.config']))
  assert.deepEqual(cfg.filament_type, [material])
  assert.equal(cfg.wall_loops, '4')
  assert.equal(cfg.sparse_infill_density, '40%')
  assert.equal(cfg.printer_model, 'Flashforge AD5X')
}
try {
  const catalog = JSON.parse(await fs.readFile('src/samples/catalog.json'))
  await resize(950, 640)
  await btn('Tops & arena').waitFor()
  assert.equal(await p.title(), 'Kaleb’s 3D Workbench')
  assert(await p.evaluate(() => document.querySelector('.topbar').scrollWidth <= innerWidth))
  await shot('studio')
  await click('Tops & arena')
  assert.equal(await p.locator('.sampleCards button').count(), catalog.length - 9)
  await shot('library')
  await p.getByLabel('Search samples').fill('No matches expected')
  await p.getByText(/No matches\./).waitFor()
  await p.getByLabel('Search samples').fill('Turtle')
  assert((await p.locator('.sampleCards button').count()) > 0)
  pass('Small screen, branded title, gallery count and search')
  await click('KJ arena')
  await p.locator('.howBuild summary').click()
  assert.equal(await p.locator('.sampleCards button').count(), 9)
  await p.getByLabel('With four mechs').check()
  await click('Mechs 0/4')
  await btn('Mechs 1/4').waitFor()
  await shot('arena-guide')
  await resize(1366, 825)
  await p.locator('.howBuild summary').click()
  await shot('arena')
  await choose('arena-bowl')
  assert.match(await p.locator('.rxSize').innerText(), /^204 × 204/)
  await save('PLA')
  pass('Arena assembly guide and 204 mm center exported for AD5X')
  await click('Samples')
  await click('KJ arena')
  await choose('arena-mech')
  const size = await p.locator('.rxSize').innerText()
  await p.getByLabel('Mech height').press('End')
  await click('Try blue')
  await click('Apply changes')
  await p.locator('.rxSuccess').waitFor()
  assert.notEqual(await p.locator('.rxSize').innerText(), size)
  await shot('mech')
  await click('Undo model edit')
  await p.getByText(size, { exact: true }).waitFor()
  await click('Redo model edit')
  await p.locator('.rxSuccess').waitFor()
  await click('Save copy')
  await p.getByText(/Saved in My builds/).waitFor()
  await p.reload()
  await click('Open model')
  await btn(/Guardian mech remix/)
    .filter({ hasText: /^Guardian/ })
    .first()
    .click()
  assert.equal(await p.getByLabel('Mech height').inputValue(), '15')
  await click('Plan an improvement')
  assert.match(await p.locator('textarea.rxInput').inputValue(), /Guardian mech/)
  pass('Mech tuning, undo, redo, save, reload and unsent AI suggestion')
  await click('Samples')
  await p.locator('.howBuild summary').click()
  await btn('Mechs 1/4').waitFor()
  await click('Spinning tops')
  const ring = catalog.find((s) => s.tuneRadius)
  if (ring) {
    await choose(ring.id)
    await p.getByLabel('Rim reach').press('End')
    await click('Apply changes')
    await p.locator('.rxSuccess').waitFor()
    await shot('rim')
    await click('Samples')
    pass('Rim adjustment on a real ring')
  }
  await choose(catalog.find((s) => s.material === 'PETG' && s.name.includes('Turtle')).id)
  await save('PETG')
  await click('Check six views')
  await p.locator('.rxReview img').waitFor()
  await shot('views')
  await click('Flash Studio guide')
  await p.getByText(/AD5X · 0.4 mm nozzle · PETG/).waitFor()
  pass('PETG part, matching 3MF, six views and print guide')
  assert.deepEqual(errors, [])
  await fs.writeFile(
    out + '/results.json',
    JSON.stringify(
      {
        asar: asar
          ? createHash('sha256')
              .update(await fs.readFile(asar))
              .digest('hex')
          : null,
        checks,
        errors,
        count: catalog.length,
        status: 'passed',
      },
      null,
      2,
    ),
  )
} catch (e) {
  await shot('failure')
  console.error((await p.locator('body').innerText()).slice(-420), errors)
  throw e
} finally {
  await app.close()
  await fs.rm(folder, { recursive: true, force: true })
}

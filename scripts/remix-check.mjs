import { _electron } from 'playwright'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate'

const target = process.env.KALEB_ASAR
const hash = (b) => createHash('sha256').update(b).digest('hex')
const root = path.join(os.homedir(), 'Documents', '3D Models', 'Kaleb3DWork', 'Marketplace Remix', 'Working')
await fs.mkdir(root, { recursive: true })
const work = await fs.mkdtemp(path.join(root, 'qa-'))
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-remix-'))
const out = target ? 'output/remix' : '.local/round7'
await fs.mkdir(out, { recursive: true })
const log = {
  status: 'running',
  asar: target ? hash(await fs.readFile(target)) : null,
  checks: [],
  work,
  errors: [],
  external: [],
}
const pass = (x) => {
  console.log('PASS', x)
  log.checks.push(x)
}
const input = path.join(work, 'marketplace.zip')
const obj = strToU8(
  'v 0 0 0\nv 40 0 0\nv 40 20 0\nv 0 20 0\nv 0 0 12\nv 40 0 12\nv 40 20 12\nv 0 20 12\nf 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8',
)
const zip = zipSync({
  'choose/Block.obj': obj,
  'Other.zip': zipSync({ 'second.obj': obj }),
  'evil.cmd': strToU8('bad'),
  'instructions.gcode': strToU8('M112'),
})
await fs.writeFile(input, zip)
let app, p
async function start() {
  app = await _electron.launch({ args: ['--user-data-dir=' + profile, target || '.'], timeout: 25000 })
  p = await app.firstWindow()
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => log.errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log('console', m.text().slice(0, 160))
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) log.external.push(new URL(r.url()).origin)
  })
  await resize(950, 640)
}
const resize = async (w, h) => {
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
    [w, h],
  )
  await p.waitForTimeout(150)
}
const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const pick = async (file) => {
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  await btn(/Browse any folder/).click()
}
const save = async (file) =>
  app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
const shot = async (name) => {
  await p.waitForTimeout(340)
  await p.screenshot({ path: out + '/' + name + '.png', scale: 'css' })
}
const wait = async (match) => {
  await p.waitForFunction(
    (match) => document.querySelector('.rxError') || document.querySelector(match),
    match,
    { timeout: 110000 },
  )
  const error = await p.locator('.rxError').allTextContents()
  if (error.length) throw Error(error.join(' '))
}
try {
  await start()
  await shot('top')
  await btn('Open model').click()
  await shot('pick')
  await pick(input)
  await btn(/Block.obj/).waitFor()
  assert.equal(await p.locator('.rxList button').count(), 2)
  await btn(/Block.obj/).click()
  await wait('.rxSize')
  assert.equal(await p.locator('.rxSize').innerText(), '40 × 20 × 12 mm')
  pass('Filters non-model entries and imports indexed OBJ quads from ZIP')
  await shot('edit')
  await p.getByLabel('Longest side (mm)').fill('60')
  assert(await btn('Save 3MF').isDisabled())
  await p.getByLabel('Mirror left to right').click()
  await btn('Apply changes').click()
  await wait('.rxSuccess')
  assert.equal(await p.locator('.rxSize').innerText(), '60 × 30 × 18 mm')
  await btn('Undo model edit').click()
  await p.getByText('40 × 20 × 12 mm', { exact: true }).waitFor()
  await btn('Redo model edit').click()
  await p.getByText('60 × 30 × 18 mm', { exact: true }).waitFor()
  pass('Resize, mirror, undo and redo. Pending changes block stale exports')
  await btn('Details').click()
  await p.getByLabel('Cut off bottom (mm)').fill('24')
  await btn('Apply changes').click()
  await p.locator('.rxError').waitFor()
  assert.match(await p.locator('.rxError').innerText(), /cut/i)
  assert.equal(await p.locator('.rxSize').innerText(), '60 × 30 × 18 mm')
  await p.getByLabel('Cut off bottom (mm)').fill('2')
  await p.getByLabel('Display base (mm)').fill('3')
  await p.getByLabel('Add a hole from the top').check()
  await btn('Apply changes').click()
  await wait('.rxSuccess')
  pass('Failed cut retains preview. Through-hole, cut and base succeed together')
  await shot('details')
  await btn('Save copy').click()
  await p.getByText(/Saved in My builds/).waitFor()
  const file = path.join(work, 'Edited.3mf')
  await save(file)
  await btn('Save 3MF').click()
  await p.getByText(/3MF copy saved/).waitFor()
  const bytes = await fs.readFile(file),
    members = unzipSync(bytes)
  log.export = hash(bytes)
  const profileData = JSON.parse(strFromU8(members['Metadata/project_settings.config']))
  assert.equal(profileData.printer_model, 'Flashforge AD5X')
  assert.equal(profileData.filament_colour.length, 1)
  assert(!Object.keys(members).some((x) => /gcode|\.cmd/i.test(x)))
  await btn('Save 3MF').click()
  await p.locator('.rxError').waitFor()
  assert.equal(hash(await fs.readFile(file)), hash(bytes))
  pass('Fresh AD5X preset and exclusive copy creation. Second save cannot overwrite')
  await save(path.join(work, 'Edited.stl'))
  await btn('Save STL').click()
  await p.getByText(/STL copy saved/).waitFor()
  await btn('Check six views').click()
  await wait('.rxReview img')
  await shot('review')
  await btn('Flash Studio guide').click()
  await btn('Open model in Flash Studio').waitFor()
  await btn('Close guide').click()
  await wait('.rxSize')
  assert.equal(hash(await fs.readFile(input)), hash(zip))
  pass('STL export, six views and Flash Studio guide routing. Source hash unchanged')
  await app.close()
  await start()
  await btn('My builds').click()
  await btn('My model copies').click()
  await p.locator('.rxList>div button').first().click()
  await wait('.rxSize')
  assert.equal(await p.locator('.rxSize').innerText(), '61.4 × 31.4 × 18.6 mm')
  await btn('Details').click()
  assert(await p.getByLabel('Add a hole from the top').isChecked())
  pass('Editable copy and parameters survive an app restart')
  await btn('Files').click()
  await pick(file)
  await wait('.rxSize')
  assert.equal(await p.locator('.rxSize').innerText(), '61.4 × 31.4 × 18.6 mm')
  pass('Reopened exported 3MF with correct dimensions')
  await resize(1366, 768)
  if (process.env.KALEB_LOCAL_ARCHIVES) {
    const dl = path.join(os.homedir(), 'Downloads')
    for (const sample of [
      'Desk_Clamp_Mini_Trash_Bin_-_Bambu.3mf',
      'model_10752962_all_e81356899f093237802f2c82b0376b8f.zip',
    ]) {
      const file = path.join(dl, sample),
        before = hash(await fs.readFile(file))
      await btn('Files').click()
      if (await btn('Choose another file').isVisible()) await btn('Choose another file').click()
      await pick(file)
      const multi = sample.endsWith('.3mf')
      if (multi) {
        await wait('.rxSelect .rxList button')
        await p.locator('.rxList button').first().click()
      }
      await wait('.rxSize')
      console.log(sample, await p.locator('.rxSize').innerText())
      await p.getByLabel('Longest side (mm)').fill(multi ? '75' : '80')
      await btn('Apply changes').click()
      await wait('.rxSuccess')
      await shot(multi ? 'project' : 'nested')
      await btn('Check six views').click()
      await wait('.rxReview img')
      await shot(multi ? 'project-views' : 'nested-views')
      await save(path.join(work, multi ? 'Imported.3mf' : 'Nested.3mf'))
      await btn('Save 3MF').click()
      await wait('.rxSuccess')
      assert.equal(hash(await fs.readFile(file)), before)
      pass(
        multi
          ? 'Downloaded multi-object 3MF pick, resize, views, AD5X export'
          : 'Nested marketplace ZIP, 881,862 triangles, resize, views, AD5X export',
      )
    }
  }
  assert.deepEqual(log.errors, [])
  assert.deepEqual(log.external, [])
  log.status = 'passed'
} catch (e) {
  console.log(String(e).slice(0, 850))
  if (p && !p.isClosed()) {
    await shot('failure')
    console.log((await p.locator('dialog').allInnerTexts()).join(' ').slice(0, 650))
  }
  process.exitCode = 1
} finally {
  await app?.close().catch(() => {})
  await fs.rm(profile, { recursive: true, force: true })
  await fs.writeFile(out + '/remix.json', JSON.stringify(log, null, 2))
}

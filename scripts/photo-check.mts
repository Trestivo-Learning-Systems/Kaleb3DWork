// Replays a validated local SubQ plan. No credentials or networking.
import fs from 'node:fs'
import { unzipSync } from 'fflate'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { _electron } from 'playwright'
import { decodeSculpt } from '../desktop/ai/sculpt'
import { buildModel, exportStl } from '../src/geometry'
import { ad5xProject } from '../src/ad5x'
import { measureMesh } from '../src/analysis'
import assert from 'node:assert/strict'
const [input, subject, view = 'pair'] = process.argv.slice(2)
if (!['dino', 'plane', 'ship'].includes(subject) || !['pair', 'angle', 'front'].includes(view))
  throw Error('Expected a JSON plan, dino, ship or plane and pair, front or angle.')
const workspace = path.resolve('../../3D Models/Kaleb3DWork/Photo Sculpt V2/Working')
const source =
  subject === 'ship'
    ? path.join(workspace, 'Benchmarks', 'illustration-v1')
    : path.join(
        workspace,
        'Benchmarks',
        '20261228-synthetic-multiview-r1',
        subject === 'dino' ? 'blue-chubby-dinosaur' : 'sunny-toy-biplane',
      )
const id = path.basename(input).split('.')[0]
assert(/^[a-z0-9-]+$/.test(id))
const folder = path.join(workspace, new Date().toISOString().replace(/[:.]/g, '-') + '-' + id)
fs.mkdirSync(folder)
console.log(folder)
const raw = JSON.parse(fs.readFileSync(input, 'utf8'))
const d = raw.reply?.design || raw
const design = decodeSculpt(
  d.sculpt ? { name: d.name, palette: d.sculpt.palette, forms: d.sculpt.forms } : JSON.parse(raw.raw),
  d.size || (subject === 'dino' ? 114 : 130),
)
if ([0, 1, 2, 3].includes(d.heading)) design.heading = d.heading
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const save = (n: string, bytes: Uint8Array | string) => {
  fs.writeFileSync(path.join(folder, n), bytes, { flag: 'wx' })
  return hash(bytes)
}
const project = {
  design,
  reference: '',
  view: view === 'angle' ? 'angle' : 'front',
  side: undefined as string | undefined,
  note: raw.reply?.message || '',
}
const record: Record<string, any> = {
  subject,
  id,
  view,
  scale: 'longest side in mm',
  reference: source,
  hashes: {},
  events: raw.events || [],
  platform: process.platform,
}
const image = (name: string) => {
  const b = fs.readFileSync(path.join(source, name + '.jpg'))
  record.hashes[name] = hash(b)
  return 'data:image/jpeg;base64,' + b.toString('base64')
}
project.reference = image(project.view)
if (view === 'pair') project.side = image('right')
record.hashes.design = save('design.json', JSON.stringify(design, null, 2))
record.hashes.recipe = hash(fs.readFileSync('src/geometry/sculpt.ts'))
record.hashes.planner = hash(fs.readFileSync('desktop/ai/sculpt.ts'))
record.hashes.renderer = hash(fs.readFileSync('src/Viewer.tsx'))
if (process.env.KALEB_ASAR) record.hashes.asar = hash(fs.readFileSync(process.env.KALEB_ASAR))
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sculpt-qa-'))
let app
try {
  const model = await buildModel(design)
  record.dimensions = model.dimensions
  record.parts = model.parts.map((p) => p.color.toUpperCase())
  record.hashes.stl = save('model.stl', exportStl(model))
  record.hashes.project = save('model.3mf', ad5xProject(model))
  record.measure = measureMesh(model)
  console.log(
    model.dimensions,
    model.parts.map((p) => p.color),
    model.design.sculpt!.forms.length,
    record.measure.count,
  )
  if (!process.env.SKIP_UI) {
    app = await _electron.launch({ args: ['--user-data-dir=' + profile, process.env.KALEB_ASAR || '.'] })
    const p = await app.firstWindow()
    p.setDefaultTimeout(19000)
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    const btn = (name: string) => p.getByRole('button', { name, exact: true })
    const click = (name: string) => btn(name).click()
    const shot = async (name: string) => {
      const data = await p.screenshot({ scale: 'css' })
      record.hashes[name] = save(name + '.png', data)
    }
    await p.locator('.picture img').waitFor()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1366, 768))
    await app.evaluate(({ dialog }, directory) => {
      dialog.showSaveDialog = async (_win: unknown, opts: { filters: { extensions: string[] }[] }) => ({
        canceled: false,
        filePath: directory + '/desktop.' + opts.filters[0].extensions[0],
      })
    }, folder)
    await p.waitForTimeout(500)
    await p.evaluate(async (project) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('kaleb-studio-v1', 1)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const tx = db.transaction('projects', 'readwrite')
      tx.objectStore('projects').put({ id: 'working', date: Date.now(), project })
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve
        tx.onabort = reject
      })
      db.close()
      localStorage.removeItem('studio.draft')
    }, project)
    await p.reload()
    await btn('Edit parts').waitFor()
    await shot('picture')
    await click('Edit parts')
    await p.locator('.partPreview img').waitFor()
    await shot('parts')
    await click('Bigger')
    await click('Undo change')
    await click('Keep changes')
    await click('Build in 3D')
    await btn('Check my model').waitFor()
    await p.waitForTimeout(100)
    await shot('mesh')
    await click('Compare photo')
    await p.locator('.comparison canvas').waitFor()
    await p.waitForTimeout(120)
    await shot('compare')
    if (project.side) {
      await click('Right side')
      await p.waitForTimeout(120)
      await shot('side')
    }
    if (project.side) {
      await click('Match my photos')
      await p.locator('.fitChecks').waitFor()
      await p.waitForTimeout(100)
      await shot('fit')
      if (await btn('Original').count()) {
        await click('Original')
        await shot('before')
        await click('Suggested fit')
        record.suggestion = await p.locator('.fitNotes').innerText()
      }
      await click('Back to photos')
    }
    await p.getByRole('dialog').getByRole('button', { name: 'Revise with SubQ' }).click()
    await p.locator('.sixMini').waitFor()
    await shot('revise')
    await click('Close')
    for (const side of ['Front', 'Right', 'Back', 'Left', 'Top', 'Angle']) await click(side)
    await click('Check my model')
    const src = await p.locator('.reviewSheet').getAttribute('src')
    record.hashes.sheet = save('views.jpg', Buffer.from(src!.split(',')[1], 'base64'))
    await shot('review')
    await click('Close')
    for (const command of ['3MF model with color parts', 'STL model in one color']) {
      await click('Export')
      await click(command)
      await p.locator('dialog').waitFor({ state: 'detached' })
    }
    const desktopSTL = fs.readFileSync(path.join(folder, 'desktop.stl'))
    const desktopProject = fs.readFileSync(path.join(folder, 'desktop.3mf'))
    const members = (bytes: Uint8Array) =>
      Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, blob]) => [name, hash(blob)]))
    record.hashes.desktopStl = hash(desktopSTL)
    record.hashes.desktopProject = hash(desktopProject)
    record.contents = members(desktopProject)
    assert.equal(record.hashes.desktopStl, record.hashes.stl, 'desktop and engine STL bytes')
    assert.deepEqual(
      record.contents,
      members(fs.readFileSync(path.join(folder, 'model.3mf'))),
      'desktop and engine model, materials and settings',
    )
    record.exportParity = true
    assert.deepEqual(errors, [])
    record.status = 'passed'
  }
} catch (e) {
  record.failure = String(e).slice(0, 450)
  if (app) {
    const win = app.windows()[0]
    if (win) await win.screenshot({ path: path.join(folder, 'failed.png') }).catch(() => {})
  }
  console.log(record.failure)
  process.exitCode = 1
} finally {
  save('result.json', JSON.stringify(record, null, 2))
  await app?.close()
  fs.rmSync(profile, { recursive: true, force: true })
}

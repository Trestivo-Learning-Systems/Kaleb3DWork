import { _electron } from 'playwright'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-fin-'))
const out = process.env.FIN_OUTPUT || path.resolve('output/verification/fins')
await fs.mkdir(out, { recursive: true })
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const app = await _electron.launch({ args: ['--user-data-dir=' + root, process.env.KALEB_ASAR || '.'] })
const p = await app.firstWindow()
p.setDefaultTimeout(15000)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(new URL(r.url()).origin)
})
const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const fin = () => p.locator('dialog.finLab')
const shot = async (n) => {
  await p.screenshot({ path: path.join(out, n + '.png'), scale: 'css' })
}
const save = async (file) =>
  app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
  }, file)
try {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1100, 760))
  await btn('Build in 3D').click()
  await btn('Check my model').click()
  await btn(/Try support fins/).click()
  await fin().locator('canvas').waitFor()
  await btn('Hide orange fins').waitFor()
  assert(await btn('Save fin STL').isDisabled())
  await shot('robot')
  await btn('Try a test piece').click()
  await p.getByText('2 fins · 6 tiny teeth', { exact: true }).waitFor()
  await shot('coupon')
  await fin().getByRole('checkbox').check()
  const couponHashes = {}
  for (const kind of ['fin', 'plain']) {
    if (kind === 'plain') await btn('Hide orange fins').click()
    const testPath = path.join(root, kind + '.stl')
    await save(testPath)
    await btn('Save ' + kind + ' STL').click()
    await p.getByText(kind === 'plain' ? /Plain copy saved/ : /Fin copy saved/).waitFor()
    const data = await fs.readFile(testPath)
    couponHashes[kind] = hash(data)
    if (process.env.FIN_MODEL_DIR)
      await fs.writeFile(path.join(process.env.FIN_MODEL_DIR, kind + '.stl'), data, { flag: 'wx' })
  }
  assert.notEqual(couponHashes.fin, couponHashes.plain)
  await btn('Back to my model').click()
  await btn('Hide orange fins').waitFor()
  assert(await btn('Save fin STL').isDisabled())
  await btn('Hide orange fins').click()
  await btn('Show orange fins').click()
  await fin().getByRole('checkbox').check()
  await btn('Left 45°').click()
  await btn('Right 45°').click()
  await btn('Hide orange fins').waitFor()
  assert(await btn('Save fin STL').isDisabled())
  await fin().getByRole('checkbox').check()
  const file = path.join(root, 'test.stl')
  await save(file)
  await btn('Save fin STL').click()
  await p.getByText(/Fin copy saved/).waitFor()
  const bytes = await fs.readFile(file)
  assert.equal(bytes.length, 84 + 50 * bytes.readUInt32LE(80))
  await btn('Close fin trial').click()
  await btn('Close').click()
  await p.locator('.device').click()
  await btn('Add or switch printer').click()
  await btn('Add printer').click()
  for (const [field, value] of [
    ['Printer name', 'X2D'],
    ['Width X (mm)', '256'],
    ['Depth Y (mm)', '256'],
    ['Height Z (mm)', '261'],
    ['Nozzle (mm)', '0.4'],
  ]) {
    await p.getByLabel(field, { exact: true }).fill(value)
  }
  await btn('Save printer').click()
  await p.getByText('X2D guide').waitFor()
  await btn('Done').click()
  await btn('Open model').click()
  const input = process.env.FIN_INPUT || file
  const sourceHash = hash(await fs.readFile(input))
  await app.evaluate(({ dialog }, input) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [input] })
  }, input)
  await btn(/Browse any folder/).click()
  await btn('Check six views').click()
  await btn(/Try support fins/).click()
  await fin().locator('canvas').waitFor()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(950, 640))
  await fin().getByRole('button', { name: 'Front', exact: true }).click()
  assert.match(await fin().innerText(), /X2D · 0.4 mm/)
  assert.equal(await btn(/Open fin copy in Flash Studio/).count(), 0)
  await shot('imported')
  await btn('Try a test piece').click()
  await p.getByText('2 fins · 6 tiny teeth', { exact: true }).waitFor()
  await fin().getByRole('checkbox').check()
  const x2d = path.join(root, 'x2d.stl')
  await save(x2d)
  await btn('Save fin STL').click()
  await p.getByText(/Fin copy saved/).waitFor()
  assert.equal(hash(await fs.readFile(x2d)), couponHashes.fin)
  assert(
    await fin()
      .locator('.angleBar button')
      .evaluateAll((bs) => bs.every((b) => b.clientHeight < 40 && b.clientWidth >= b.scrollWidth)),
  )
  assert(await fin().evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await btn('Close fin trial').click()
  await btn('Keep editing').waitFor()
  assert.equal(sourceHash, hash(await fs.readFile(input)))
  assert.deepEqual(errors, [])
  const proof = {
    passed: true,
    couponHashes,
    x2dEqual: true,
    asar: process.env.KALEB_ASAR ? hash(await fs.readFile(process.env.KALEB_ASAR)) : null,
    stl: hash(bytes),
    input: sourceHash,
    errors,
  }
  console.log(proof)
  await fs.writeFile(path.join(out, 'flow.json'), JSON.stringify(proof, null, 2))
} catch (e) {
  await shot('error')
  console.log((await p.locator('body').innerText()).slice(-850), errors)
  throw e
} finally {
  await app.close()
  await fs.rm(root, { recursive: true, force: true })
}

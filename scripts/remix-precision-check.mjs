import { _electron } from 'playwright'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'

const out = path.resolve('.local/v1-remix/ui')
await fs.mkdir(out, { recursive: true })
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-precision-ui-'))
const input = path.join(temp, 'precision-cube.obj')
await fs.writeFile(
  input,
  `v 0 0 0\nv 20 0 0\nv 20 20 0\nv 0 20 0\nv 0 0 20\nv 20 0 20\nv 20 20 20\nv 0 20 20\nf 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n`,
)
const userData = path.join(out, 'profile')
await fs.rm(userData, { recursive: true, force: true })
let app
try {
  const target = process.env.KALEB_ASAR || '.'
  app = await _electron.launch({ args: [`--user-data-dir=${userData}`, target], timeout: 30000 })
  const page = await app.firstWindow()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => console.error('pageerror', error.message))
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(950, 640))
  await button('Open model').click()
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, input)
  await button(/Browse any folder/).click()
  await page.locator('.rxSize').waitFor()
  assert.equal(await page.locator('.rxSize').innerText(), '20 × 20 × 20 mm')
  await page.screenshot({ path: path.join(out, 'precision-before.png') })
  await button('Details').click()
  await button('Boss').click()
  assert.equal(await page.getByLabel('Feature name').inputValue(), 'Raised boss')
  await button('Preview and keep').click()
  await page.waitForFunction(() => document.querySelector('.rxError') || document.querySelector('.rxSuccess'))
  const error = await page.locator('.rxError').allTextContents()
  if (error.length) throw Error(error.join(' '))
  await page.getByText(/Preview updated/).waitFor()
  await page.getByText(/Raised boss/).waitFor()
  await page.screenshot({ path: path.join(out, 'precision-boss.png') })
  assert.equal(await page.locator('.rxSize').innerText(), '20 × 20 × 21.2 mm')
  await button('Details').click()
  await button('Letters').click()
  await page.getByLabel('Letters or numbers').fill('K3D')
  await page.screenshot({ path: path.join(out, 'precision-form.png') })
  await page.getByLabel('Width (mm)').scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(out, 'precision-dimensions.png') })
  await button('Preview and keep').click()
  await page.waitForFunction(() => document.querySelector('.rxError') || document.querySelector('.rxSuccess'))
  const letterError = await page.locator('.rxError').allTextContents()
  if (letterError.length) throw Error(letterError.join(' '))
  await page.getByText(/letters “K3D”/).waitFor()
  await button('Save copy').click()
  await page.getByText(/Saved in My builds/).waitFor()
  await app.close()
  app = await _electron.launch({
    args: [`--user-data-dir=${userData}`, process.env.KALEB_ASAR || '.'],
    timeout: 30000,
  })
  const reopened = await app.firstWindow()
  reopened.setDefaultTimeout(20000)
  await reopened.getByRole('button', { name: 'My builds' }).click()
  await reopened.getByRole('button', { name: 'My model copies' }).click()
  await reopened.locator('.rxList > div button').first().click()
  await reopened.locator('.rxSize').waitFor()
  await reopened.getByRole('button', { name: 'Details' }).click()
  await reopened.getByText(/letters “K3D”/).waitFor()
  await reopened.screenshot({ path: path.join(out, 'precision-reopened.png') })
  console.log('PASS precision feature UI, lettering, and saved-copy reopen')
} finally {
  if (app) await app.close().catch(() => {})
  await fs.rm(temp, { recursive: true, force: true })
}

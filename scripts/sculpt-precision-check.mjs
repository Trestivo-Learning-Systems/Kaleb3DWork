import { _electron } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve('.local/v1-sculpt')
await fs.mkdir(root, { recursive: true })
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'k3d-sculpt-precision-'))
const results = { status: 'running', viewport: [960, 640], checks: [], errors: [] }
let app
const pass = (name) => {
  results.checks.push(name)
  console.log('PASS', name)
}
try {
  app = await _electron.launch({
    args: [`--user-data-dir=${profile}`, process.env.KALEB_ASAR || '.'],
    timeout: 30000,
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => results.errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') results.errors.push(msg.text())
  })
  await app.evaluate(
    ({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows()[0].setContentSize(width, height),
    results.viewport,
  )
  await page.getByRole('button', { name: 'Photo', exact: true }).click()
  await page.getByRole('button', { name: 'Try dinosaur', exact: true }).click()
  await page.getByRole('button', { name: 'Edit parts', exact: true }).click()
  await page.getByText('Shape by shape', { exact: true }).waitFor()
  await page.screenshot({ path: path.join(root, 'editor-960x640.png'), scale: 'css' })
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'Editor has horizontal overflow at 960 px',
  )
  const keep = page.getByRole('button', { name: 'Keep changes', exact: false })
  assert(await keep.isDisabled(), 'Keep changes should require a successful real preview')
  pass('Editor layout fits 960 x 640 and confirmation starts gated')

  const positionX = page.getByRole('textbox', { name: 'Position X' })
  await positionX.fill('2.5')
  await page.getByRole('button', { name: 'Preview these exact values' }).click()
  assert(await keep.isDisabled(), 'Exact edits must invalidate the previous real preview')
  await page.waitForFunction(
    () => {
      const button = [...document.querySelectorAll('button')].find((element) =>
        element.textContent?.includes('Keep changes'),
      )
      return !!button && !button.hasAttribute('disabled')
    },
    null,
    { timeout: 90000 },
  )
  assert(
    await page.locator('.editorSolidViewer .viewCanvas canvas').count(),
    'Current real 3D preview canvas is missing',
  )
  const previewBounds = await page.locator('.editorPreviewFrame').boundingBox()
  assert(
    previewBounds && previewBounds.width < 540 && previewBounds.height <= 420 && previewBounds.height >= 240,
    'Real preview is not inside the compact editor frame',
  )
  assert.equal(await page.getByRole('button', { name: 'Real 3D', exact: true }).isEnabled(), true)
  pass('Debounced worker preview follows exact edits and unlocks only after success')
  await page.screenshot({ path: path.join(root, 'preview-960x640.png'), scale: 'css' })
  await keep.click()
  assert.equal(
    await page.getByText('Shape by shape', { exact: true }).count(),
    0,
    'Editor should close after keeping the valid preview',
  )
  assert.deepEqual(results.errors, [])
  pass('Keep sends the reviewed design and closes without browser errors')
  results.status = 'passed'
} catch (error) {
  results.status = 'failed'
  results.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  throw error
} finally {
  results.finishedAt = new Date().toISOString()
  await fs.writeFile(
    path.join(root, 'sculpt-precision-results.json'),
    JSON.stringify(results, null, 2) + '\n',
  )
  await app?.close().catch(() => {})
  await fs.rm(profile, { recursive: true, force: true })
}

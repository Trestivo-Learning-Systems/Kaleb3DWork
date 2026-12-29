// Explicit live GitHub check in an isolated installation of the packaged client.
import { _electron } from 'playwright'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const root = await mkdtemp(path.join(tmpdir(), 'kaleb-settings-qa-'))
const asar = path.resolve('release/win-unpacked/resources/app.asar')
const version = JSON.parse(await readFile('package.json')).version
const app = await _electron.launch({ args: ['--user-data-dir=' + root, asar] })
try {
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(950, 640))
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const check = page.getByRole('button', { name: 'Check for updates' })
  await check.waitFor()
  assert((await page.locator('.updatePanel').innerText()).includes(version))
  await check.click()
  await page.getByText('You’re up to date.', { exact: true }).waitFor({ timeout: 25000 })
  await page.screenshot({ path: 'output/verification/updates.png', scale: 'css' })
  const test = {
    version,
    status: 'passed',
    asar: createHash('sha256')
      .update(await readFile(asar))
      .digest('hex'),
    message: await page.locator('.updatePanel').innerText(),
  }
  await writeFile('output/verification/update-panel.json', JSON.stringify(test, null, 2))
  console.log(test)
} finally {
  await app.close()
  await rm(root, { recursive: true, force: true })
}

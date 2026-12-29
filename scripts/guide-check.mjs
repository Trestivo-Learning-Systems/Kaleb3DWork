import { chromium } from 'playwright'
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const chrome = process.env.KALEB_TEST_BROWSER
const browser = await chromium.launch({
  executablePath: fs.existsSync(chromium.executablePath()) ? undefined : chrome,
  headless: true,
})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('network')
  })
  await page.goto(pathToFileURL(path.resolve('output/verification/gallery.html')).href)
  assert.equal(await page.locator('img').count(), 12)
  await page.locator('img').evaluateAll((els) => Promise.all(els.map((e) => e.decode())))
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 820 })
    await page.locator('details').evaluateAll((els) => els.forEach((e) => (e.open = false)))
    await page.screenshot({ path: 'output/verification/lab-' + width + '.png' })
    await page.getByRole('link', { name: 'Match the shape' }).click()
    await page.locator('summary').last().click()
    assert(await page.locator('table').isVisible())
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  assert.deepEqual(errors, [])
  console.log('Guide images decoded, offline, desktop and mobile widths, navigation and table passed')
} finally {
  await browser.close()
}

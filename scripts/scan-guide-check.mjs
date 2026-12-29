import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
const browser = await chromium.launch({ executablePath: process.env.KALEB_TEST_BROWSER })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push('external request')
  })
  const study = JSON.parse(fs.readFileSync('output/verification/scan-results.json'))
  const offline = async (file) => {
    await page.goto(pathToFileURL(path.resolve(file)).href)
    await page.locator('img').evaluateAll((es) =>
      Promise.all(
        es.map((e) => {
          e.loading = 'eager'
          return e.decode()
        }),
      ),
    )
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 870 })
    await offline('release/Spin practice.html')
    await page.screenshot({ path: 'output/verification/spin-guide-' + width + '.png' })
    const sources = new Set()
    for (let n = 0; n < 12; n++) {
      assert((await page.locator('output').textContent()).includes(String(n * 30) + '°'))
      sources.add(
        await page.locator('#toy').evaluate(async (e) => {
          await e.decode()
          return e.src.slice(-512)
        }),
      )
      await page.locator('#next').click()
    }
    assert.equal(sources.size, 12)
    await page.locator('#prev').click()
    assert((await page.locator('output').textContent()).includes('330°'))
    await page.locator('summary').click()
    assert(await page.locator('#result').isVisible())
    await offline(study.report)
    await page.screenshot({ path: 'output/verification/spin-study-' + width + '.png' })
    assert.equal(await page.locator('article').count(), 10)
    await page.locator('a[href="#ceramic-cat"]').click()
    const s = page.locator('#ceramic-cat')
    await s.locator('summary').first().click()
    assert(await s.locator('details').first().locator('img').isVisible())
    await s.locator('summary').last().click()
    assert.equal(await s.locator('.all img').count(), 36)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  assert.deepEqual(errors, [])
  console.log(
    'Practice dinosaur and study checked offline at two widths. All pictures decoded. Twelve ordered frames, wraparound and reveal passed. Ten subjects and independent comparison panels checked.',
  )
} finally {
  await browser.close()
}

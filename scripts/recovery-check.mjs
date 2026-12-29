// Negative acceptance cases on throwaway Electron profiles. No credentials,
// hardware, real network calls, or normal saved projects are used.
import { _electron } from 'playwright'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const entry = process.env.KALEB_ASAR || '.'
const out = path.resolve(process.argv[2] || 'output/recovery')
fs.mkdirSync(out, { recursive: true })
const log = {
  asar: entry === '.' ? 'dev' : createHash('sha256').update(fs.readFileSync(entry)).digest('hex'),
  checks: [],
}
async function step(name, fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleb-recovery-'))
  const item = { name, errors: [], passed: false }
  let app
  try {
    app = await _electron.launch({ args: ['--user-data-dir=' + home, entry] })
    const p = await app.firstWindow()
    p.setDefaultTimeout(3500)
    p.on('pageerror', (e) => item.errors.push(e.message.slice(0, 100)))
    await app.evaluate(({ session, safeStorage }) => {
      globalThis.attempts = 0
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, cb) => {
        globalThis.attempts++
        cb({ cancel: true })
      })
      globalThis.fetch = async () => {
        globalThis.attempts++
        throw Error('Offline test')
      }
      Object.defineProperties(safeStorage, {
        isAsyncEncryptionAvailable: { value: async () => true },
        encryptStringAsync: { value: async () => Buffer.from('test-only-token-id') },
        decryptStringAsync: {
          value: async () => ({ result: 'test-only-mocked-key', shouldReEncrypt: false }),
        },
      })
    })
    await p.locator('.picture img').waitFor()
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    await fn(p, click)
    assert.equal(await p.getByRole('button', { name: 'Settings', exact: true }).count(), 1)
    assert.deepEqual(item.errors, [])
    assert.equal(await app.evaluate(() => globalThis.attempts), 0)
    item.passed = true
  } catch (e) {
    item.problem = e.message.slice(0, 180)
  } finally {
    if (app) await app.close().catch(() => {})
    fs.rmSync(home, { recursive: true, force: true })
    log.checks.push(item)
    fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(log, null, 2))
    console.log(name, item.passed ? 'PASS' : 'FAIL', item.errors[0] || item.problem?.slice(0, 65) || '')
  }
}
await step(
  'Temporary key stays masked, pause blocks paid design and review, no network',
  async (p, click) => {
    await click('Settings')
    await p.getByLabel('New API key').fill('test-only-mocked-key')
    await p.getByLabel('Pause all paid AI calls').check()
    await click('Save settings')
    await p.getByText('Settings saved', { exact: true }).waitFor()
    await click('Settings')
    assert.equal(await p.getByLabel('New API key').inputValue(), '')
    assert(await p.getByRole('button', { name: 'Show new key' }).isDisabled())
    await click('Close')
    await click('Ask')
    await p.getByLabel('Message your design buddy').fill('What is AI?')
    await click('Ask buddy')
    await p.locator('.theirs').last().waitFor()
    const result = await p.evaluate(async () => {
      const jpg = 'data:image/jpeg;base64,/9j/AAAA'
      try {
        await window.studio.inspectSpin({ first: jpg, other: jpg, sheet: jpg, angle: 90, number: 2 })
        return false
      } catch {
        return true
      }
    })
    assert(result)
  },
)
for (const bad of ['{', '{}'])
  await step(
    'Recover last saved rocket with damaged quick draft ' + (bad.length === 1 ? 'syntax' : 'structure'),
    async (p, click) => {
      await click('Rocket')
      await click('Save')
      await p.getByText('Saved to My builds', { exact: true }).waitFor()
      await p.evaluate((v) => localStorage.setItem('studio.draft', v), bad)
      await p.reload()
      await p.locator('.stageTitle').getByText('Rocket', { exact: true }).waitFor()
    },
  )
await step('Damaged shelf entry leaves other builds accessible', async (p, click) => {
  await click('Rocket')
  await click('Save')
  await p.getByText('Saved to My builds', { exact: true }).waitFor()
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('kaleb-studio-v1', 1)
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction('projects', 'readwrite')
          tx.objectStore('projects').put({ id: 'partial', date: Date.now(), project: {} })
          tx.oncomplete = () => {
            db.close()
            resolve(true)
          }
          tx.onerror = () => reject(Error('fixture error'))
        }
      }),
  )
  await p.reload()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  await click('My builds')
  await p.locator('.savedGrid button').getByText('Rocket').first().waitFor()
})
await step('Incomplete material notes preserve the other spool', async (p) => {
  await p.evaluate(() =>
    localStorage.setItem(
      'kaleb3d.ad5x.spools.v1',
      JSON.stringify([
        { color: {}, diameter: 1.75 },
        { color: 'orange', material: 'PLA' },
      ]),
    ),
  )
  await p.getByTitle('Set up spools').click()
  await p.getByText('orange', { exact: true }).first().waitFor()
})
await step('Disk full during spool edit shows a warning and leaves app usable', async (p) => {
  await p.evaluate(() => {
    const save = Storage.prototype.setItem
    Storage.prototype.setItem = function (k, v) {
      if (k === 'kaleb3d.ad5x.spools.v1') throw new DOMException('No space', 'QuotaExceededError')
      return save.call(this, k, v)
    }
  })
  await p.getByTitle('Set up spools').click()
  await p.getByPlaceholder('Example: sky blue').fill('red')
  await p
    .getByText(/could not save.*spool/i)
    .first()
    .waitFor()
})
await step('Interrupted image file leaves current picture intact', async (p, click) => {
  const before = await p.locator('.picture img').getAttribute('src')
  await click('Photo')
  await p
    .locator('input[type=file]')
    .last()
    .setInputFiles({ name: 'empty.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('broken') })
  await p.waitForTimeout(350)
  assert.equal(await p.locator('.picture img').getAttribute('src'), before)
})
log.status = log.checks.every((c) => c.passed) ? 'passed' : 'failed'
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(log, null, 2))
process.exitCode = log.status === 'passed' ? 0 : 1

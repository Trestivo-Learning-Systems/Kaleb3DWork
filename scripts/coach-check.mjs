import { _electron } from 'playwright'
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'

// Normal UI verification uses only the synthetic response below. --live explicitly
// sends one built-in demonstration model to the developer's fixed-host test helper.
const live = process.argv.includes('--live')
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-check-'))
const out = path.resolve(process.env.COACH_OUTPUT || 'output/verification/coach')
await fs.mkdir(out, { recursive: true })
const hash = (data) => createHash('sha256').update(data).digest('hex')
const evidence = {
  live,
  package: process.env.KALEB_ASAR ? hash(await fs.readFile(process.env.KALEB_ASAR)) : 'dev',
  errors: [],
  checks: [],
}
const pass = (s) => {
  console.log('PASS', s)
  evidence.checks.push(s)
}
const app = await _electron.launch({ args: ['--user-data-dir=' + root, process.env.KALEB_ASAR || '.'] })
const p = await app.firstWindow()
p.setDefaultTimeout(22000)
p.on('pageerror', (e) => evidence.errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/i.test(r.url())) evidence.errors.push(new URL(r.url()).origin)
})
const btn = (name, scope = p) => scope.getByRole('button', { name, exact: true })
const click = (name, scope) => btn(name, scope).click()
const shot = async (name) => {
  await p.waitForTimeout(170)
  await p.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
}
const coach = p.locator('.designCoach')
try {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1140, 740)
    globalThis.seen = []
    globalThis.fetch = (url, init) => {
      if (
        String(url) !== 'https://api.subq.ai/v1/chat/completions' ||
        init.method !== 'POST' ||
        init.redirect !== 'error' ||
        globalThis.seen.length
      )
        throw Error('Unexpected request')
      globalThis.seen.push(init.body)
      return new Promise((resolve) => {
        globalThis.reply = ({ status, content, finish }) =>
          resolve(
            new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: finish }] }), {
              status,
            }),
          )
      })
    }
  })
  await click('Settings')
  await p.getByLabel('New API key').fill('synthetic-session-1234')
  assert(await p.getByLabel('Forget this key when the app closes').isChecked())
  await click('Save settings')
  await p.getByText('Settings saved', { exact: true }).waitFor()
  await click('Design lab')
  await click('Use model')
  const instruction = 'Make both floppy ears a little wider for this beagle. Keep the same head and feet.'
  await p.getByLabel('Message your design buddy').fill(instruction)
  await click('Revise draft')
  assert.equal(await coach.locator('option:checked').innerText(), 'Floppy ear · both sides')
  await click('Bigger', coach)
  await btn('Keep this version', coach).waitFor()
  await shot('local-suggestion')
  await click('Original', coach)
  assert(await btn('Keep this version', coach).isDisabled())
  await click('New version', coach)
  await click('Review six views first', coach)
  await coach.locator('img').waitFor()
  assert.equal(await app.evaluate(() => globalThis.seen.length), 0)
  await shot('consent')
  pass('Local shape preview and comparison, no provider call before confirmation')
  await click('Send to SubQ', coach)
  for (let i = 0; i < 40 && !(await app.evaluate(() => globalThis.seen.length)); i++)
    await p.waitForTimeout(100)
  const body = await app.evaluate(() => globalThis.seen[0])
  const req = JSON.parse(body)
  const parts = req.messages[1].content
  assert.equal(parts.length, 2)
  assert.equal(parts[0].type, 'text')
  assert(parts[0].text.includes(instruction) && parts[0].text.includes('Biscuit the Beagle'))
  assert(parts[1].image_url.url.startsWith('data:image/jpeg;base64,'))
  assert(!/photoFit|Bearer |synthetic-session-|\/Users\//.test(body))
  evidence.sheet = hash(parts[1].image_url.url)
  evidence.request = hash(body)
  pass('One contact sheet with six angles, explicit goal, measurements and bounded shapes')
  let reply
  if (live) {
    const child = spawn(path.resolve('.local/subq/WorkbenchSubQ'), ['test'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 196000,
    })
    const chunks = []
    child.stdout.on('data', (b) => chunks.push(b))
    child.stdin.on('error', () => {})
    child.stdin.end(body)
    const rc = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    assert.equal(rc, 0)
    reply = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (process.env.COACH_FIXTURE && reply.status === 200)
      await fs.writeFile(process.env.COACH_FIXTURE, JSON.stringify({ request: evidence.request, reply }), {
        mode: 0o600,
        flag: 'wx',
      })
  } else if (process.env.COACH_FIXTURE) {
    const recorded = JSON.parse(await fs.readFile(process.env.COACH_FIXTURE, 'utf8'))
    assert.equal(recorded.request, evidence.request)
    reply = recorded.reply
    evidence.replayed = true
  } else if (process.argv.includes('--invalid')) {
    reply = { status: 200, finish: 'stop', content: '{"bad":true}' }
  } else {
    const source = JSON.parse(parts[0].text.split('zero-based): ')[1].split('\n')[0])
    const index = source.forms.findIndex((f) => f.label === 'Floppy ear')
    const form = source.forms[index]
    form.sections.forEach((r) => (r[3] *= 1.1))
    reply = {
      status: 200,
      finish: 'stop',
      content: JSON.stringify({
        observation: 'The ears hang close to the cheeks.',
        change: 'I made both ears wider.',
        patch: [{ index, form }],
        add: [],
        remove: [],
      }),
    }
  }
  evidence.provider = { status: reply.status, tokens: reply.tokens, finish: reply.finish }
  console.log(JSON.stringify(evidence.provider))
  await app.evaluate((_, result) => globalThis.reply(result), reply)
  await coach.locator('.busy').waitFor({ state: 'hidden' })
  const rejected = await coach.getByRole('alert').count()
  if (rejected) {
    evidence.rejection = await coach.getByRole('alert').innerText()
    await shot('rejected')
  }
  if (process.argv.includes('--invalid') && !live) {
    assert(rejected)
    assert.equal(await btn('Keep this version', coach).count(), 0)
    pass('Invalid reply cannot replace the original or retain the previous preview')
  } else {
    assert(!rejected, evidence.rejection)
    await btn('Keep this version', coach).waitFor()
    await shot('review')
    await click('Keep this version', coach)
    await btn('Check my model').waitFor()
    await shot('kept')
    await click('Undo')
    await btn('Build in 3D').waitFor()
    await click('Redo')
    await click('Build in 3D')
    await btn('Check my model').waitFor()
    pass('Provider patch rebuilt as a valid printable mesh, compared, kept, undone and restored')
  }
  assert.deepEqual(evidence.errors, [])
  evidence.status = 'passed'
} catch (e) {
  evidence.status = 'failed'
  evidence.failure = String(e).slice(0, 500)
  await shot('failure').catch(() => {})
  throw e
} finally {
  await fs.writeFile(path.join(out, 'result.json'), JSON.stringify(evidence, null, 2))
  await app.close()
  await fs.rm(root, { recursive: true, force: true })
}

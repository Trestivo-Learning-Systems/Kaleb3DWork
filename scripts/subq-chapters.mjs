import { _electron } from 'playwright'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-chapters-'))
const file = process.env.KALEB_DEV_PLAYER ? '.' : path.resolve('release/win-unpacked/resources/app.asar')
const asar = file === '.' ? null : createHash('sha256').update(await fs.readFile(file)).digest('hex')
const lesson = JSON.parse(await fs.readFile('src/tutorials/lessons.json')).find(l => l.id === 'subq')
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, file] })
const result = { asar, status: 'running', errors: [], steps: [] }
try {
  const page = await app.firstWindow()
  page.on('pageerror', e => result.errors.push(e.message))
  await app.evaluate(({BrowserWindow, session}) => {
    BrowserWindow.getAllWindows()[0].setContentSize(950, 600)
    globalThis.requests = 0
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, cb) => {
      globalThis.requests++
      cb({ cancel: true })
    })
  })
  const open = () => page.getByRole('button',{name:'Videos',exact:true}).click()
  const ready = () => page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v?.readyState >= 2 && !v.seeking && v.ariaLabel === 'SubQ to Flash Studio'
  })
  await open()
  await page.locator('.videoLessonChoice').filter({ hasText: 'SubQ to Flash Studio' }).click()
  await ready()
  result.viewport = await page.evaluate(()=>[innerWidth,innerHeight])
  const steps = page.locator('.videoStep')
  assert.equal(await steps.count(), 31)
  await steps.first().focus()
  for (let i = 0; i < lesson.steps.length; i++) {
    if (i) await page.keyboard.press('Tab')
    assert(await steps.nth(i).evaluate(el=>el===document.activeElement))
    await page.keyboard.press('Enter')
    await ready()
    const step = lesson.steps[i]
    const item = await page.evaluate(()=>{
      const current = document.querySelector('.videoStep.active')
      const step = current.getBoundingClientRect()
      const list = current.closest('ol').getBoundingClientRect()
      const inside = el => {
        const r = el.getBoundingClientRect(), dialog = el.closest('dialog').getBoundingClientRect()
        return r.top >= dialog.top && r.bottom <= Math.min(innerHeight,dialog.bottom)+1 && r.left>=0 && r.right<=innerWidth+1
      }
      return {
        at: document.querySelector('video').currentTime,
        caption: document.querySelector('.videoPlayerCaption p').innerText,
        chapter: document.querySelector('.videoChapters button[aria-current]').innerText,
        visible: step.top >= list.top-1 && step.bottom <= list.bottom+1 &&
          [...document.querySelectorAll('.videoPlayerCaption p,.videoChapters button,.videoPlayerResume,.videoStep.active')].every(inside)
      }
    })
    result.steps.push(item)
    assert(Math.abs(item.at-step.at)<0.12 && item.caption===step.text && item.visible, JSON.stringify(item))
    assert.equal(item.chapter,lesson.chapters.findLast(c=>c.at<=step.at).title)
  }
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({state:'detached'})
  await open()
  await ready()
  await page.waitForFunction(()=>document.querySelector('video').currentTime>233)
  result.resume = await page.locator('video').evaluate(v=>v.currentTime)
  result.network = await app.evaluate(()=>globalThis.requests)
  assert.deepEqual(result.errors, [])
  assert.equal(result.network, 0)
  result.status='passed'
  console.log('All 31 keyboard jumps, captions, chapter indicators, small-window controls and final step resume passed.')
} finally {
  await fs.writeFile(asar ? 'output/tutorials/chapters.json' : '.local/round6b/chapters.json', JSON.stringify(result,null,2))
  await app.close()
  await fs.rm(profile,{recursive:true,force:true})
}

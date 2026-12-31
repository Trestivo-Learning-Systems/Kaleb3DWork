import { _electron } from 'playwright'
import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
const asar = createRequire(import.meta.url)('@electron/asar')
const hash = (b) => createHash('sha256').update(b).digest('hex')
const lessons = JSON.parse(await fs.readFile('src/tutorials/lessons.json'))
const online = JSON.parse(await fs.readFile('docs/tutorial-videos.json')).videos
const media = JSON.parse(await fs.readFile('output/verification/tutorial-media.json'))
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'kaleb-video-'))
const target = process.env.KALEB_ASAR
const folder = process.env.TUTORIAL_OUTPUT || (target ? 'output/tutorials' : '.local/round6')
await fs.mkdir(folder, { recursive: true })
const record = {
  status: 'running',
  asar: target ? hash(await fs.readFile(target)) : null,
  errors: [],
  checks: [],
  lessons: [],
}
const pass = (label) => {
  record.checks.push(label)
  console.log('PASS', label)
}
const app = await _electron.launch({ args: ['--user-data-dir=' + profile, target || '.'], timeout: 25000 })
try {
  const p = await app.firstWindow()
  p.setDefaultTimeout(13000)
  p.on('pageerror', (e) => record.errors.push(e.message))
  const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const size = async (w, h) => {
    await app.evaluate(
      ({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h),
      [w, h],
    )
    await p.waitForTimeout(220)
  }
  const shot = (name) => p.screenshot({ path: folder + '/' + name + '.png', scale: 'css' })
  const video = p.locator('video')
  const ready = () =>
    p.waitForFunction(() => {
      const v = document.querySelector('video')
      return v?.readyState >= 2 && !v.seeking && v.videoWidth > 0
    })
  await app.evaluate(({ session, dialog, shell }) => {
    globalThis.attempts = 0
    globalThis.lessonConfirmations = []
    globalThis.lessonLinks = []
    globalThis.lessonResponse = 0
    dialog.showMessageBox = async (_win, options) => {
      globalThis.lessonConfirmations.push(options)
      return { response: globalThis.lessonResponse, checkboxChecked: false }
    }
    shell.openExternal = async (url) => {
      globalThis.lessonLinks.push(url)
    }
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, cb) => {
      globalThis.attempts++
      cb({ cancel: true })
    })
    globalThis.fetch = async () => {
      globalThis.attempts++
      throw Error('Offline test')
    }
  })
  await p.locator('.picture img').waitFor()
  await p.evaluate(() => {
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL)
    window.openVideos = new Set()
    URL.createObjectURL = (blob) => {
      const url = create(blob)
      if (blob.type === 'video/webm') window.openVideos.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.openVideos.delete(url)
      revoke(url)
    }
    const get = window.fetch.bind(window)
    window.loads = []
    window.fetch = (request, opts) => {
      if (String(request).endsWith('.webm')) {
        window.loads.push(String(request))
        if (window.simulateFailure) return Promise.resolve(new Response(null, { status: 404 }))
      }
      return get(request, opts)
    }
  })
  await btn('Rocket').click()
  assert.equal(await p.evaluate(() => window.loads.length), 0)
  await size(1366, 768)
  await btn('Videos').click()
  await ready()
  assert.equal(await p.evaluate(() => window.loads.length), 1)
  const choices = p.locator('.videoLessonChoice')
  const steps = p.locator('.videoStep')
  assert.equal(lessons.length, 8)
  assert.equal(await choices.count(), lessons.length)
  pass('no startup video load, only one lesson fetched on demand')
  const driveButton = btn('Open in Drive')
  const linkActivity = () =>
    app.evaluate(() => ({
      confirmations: globalThis.lessonConfirmations,
      opened: globalThis.lessonLinks,
    }))
  assert.deepEqual(await linkActivity(), { confirmations: [], opened: [] })
  for (const id of ['https://example.invalid/video', 'constructor', '__proto__', 123]) {
    await assert.rejects(p.evaluate((id) => window.studio.watchLesson(id), id))
  }
  assert.deepEqual(await linkActivity(), { confirmations: [], opened: [] })
  pass('unsupported tutorial IDs do not prompt or open a browser')
  await driveButton.click()
  await p.waitForFunction(() => !document.querySelector('.videoMusicButton')?.disabled)
  const canceled = await linkActivity()
  assert.equal(canceled.confirmations.length, 1)
  assert.equal(canceled.confirmations[0].defaultId, 0)
  assert.equal(canceled.confirmations[0].cancelId, 0)
  assert.deepEqual(canceled.confirmations[0].buttons, ['Cancel', 'Open in browser'])
  assert.deepEqual(canceled.opened, [])
  pass('Cancel is the default and leaves the lesson in the offline player')
  await app.evaluate(() => (globalThis.lessonResponse = 1))
  for (const [i, lesson] of lessons.entries()) {
    if (i) await choices.nth(i).click()
    await ready()
    await driveButton.click()
    await p.waitForFunction(() => !document.querySelector('.videoMusicButton')?.disabled)
    assert.deepEqual(
      (await linkActivity()).opened,
      lessons.slice(0, i + 1).map(({ id }) => online[id].url),
    )
    const info = await video.evaluate((v) => ({
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
      paused: v.paused,
      title: v.ariaLabel,
    }))
    console.log(lesson.id, info)
    assert.equal(info.title, lesson.title)
    assert.equal(info.width, 1600)
    assert.equal(info.height, 900)
    assert(info.paused)
    assert(Math.abs(info.duration - lesson.seconds) < 0.14)
    const bytes = target
      ? asar.extractFile(target, 'dist/ui/assets/' + lesson.file)
      : await fs.readFile('dist/ui/assets/' + lesson.file)
    assert.equal(hash(bytes), media[lesson.id].webm)
    assert.equal(await steps.count(), lesson.steps.length)
    assert.equal(await p.evaluate(() => window.openVideos.size), 1)
    await video.evaluate((v) => {
      v.muted = true
      return v.play()
    })
    await p.waitForFunction((title) => {
      const player = document.querySelector('dialog[open] .videoFrame video')
      return player?.ariaLabel === title && player.currentTime > 0.4
    }, lesson.title)
    await video.evaluate((v) => v.pause())
    for (const [index, step] of lesson.steps.entries()) {
      const button = steps.nth(index)
      await button.press('Enter')
      await ready()
      assert(Math.abs((await video.evaluate((v) => v.currentTime)) - step.at) < 0.2)
      assert.equal(await button.getAttribute('aria-current'), 'step')
      assert.equal(await p.locator('.videoPlayerCaption p').innerText(), step.text)
    }
    pass(lesson.title + ' keyboard navigation and captions for all ' + lesson.steps.length + ' steps')
    await steps.nth(4).click()
    await ready()
    assert(Math.abs((await video.evaluate((v) => v.currentTime)) - lesson.steps[4].at) < 0.2)
    assert.equal(await p.locator('.videoPlayerCaption p').innerText(), lesson.steps[4].text)
    await video.evaluate((v) => {
      v.currentTime += 1.9
    })
    await ready()
    await p.waitForTimeout(240)
    await shot('lesson-' + lesson.id)
    if (!i) {
      await p.keyboard.press('Escape')
      await p.locator('dialog').waitFor({ state: 'detached' })
      assert.equal(await p.evaluate(() => window.openVideos.size), 0)
      await btn('Videos').click()
      await ready()
      assert(Math.abs((await video.evaluate((v) => v.currentTime)) - lesson.steps[4].at - 1.9) < 0.2)
      pass('escape releases video, reopening returns to the same step')
      for (const [w, h] of [
        [950, 640],
        [1280, 690],
        [1366, 768],
      ]) {
        await size(w, h)
        await shot('layout-' + w)
        const layout = await p.evaluate(() =>
          [
            ...document.querySelectorAll(
              'dialog,.videoPlayerHead,.videoMusicButton,.videoPlayerBody,.videoFrame,.videoLessonPicker,.videoTranscript,.videoLessonChoiceText b',
            ),
          ].map((el) => [
            el.className,
            el.scrollWidth - el.clientWidth,
            el.getBoundingClientRect().bottom - innerHeight,
            el.getBoundingClientRect().top,
          ]),
        )
        assert(
          !layout.some(([, overflow, bottom, top]) => overflow > 2 || bottom > 1 || top < 0),
          JSON.stringify(layout),
        )
      }
      pass('player, titles and controls fit three laptop sizes')
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(500, 600))
      await size(680, 640)
      assert(await p.evaluate(() => innerWidth <= 680))
      const fitsNarrow = await driveButton.evaluate((button) => {
        const box = button.getBoundingClientRect()
        const header = button.closest('header').getBoundingClientRect()
        return (
          box.left >= header.left &&
          box.right <= header.right + 1 &&
          box.top >= 0 &&
          box.bottom <= innerHeight
        )
      })
      assert(fitsNarrow)
      await shot('layout-680')
      await size(1366, 768)
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(950, 640))
      pass('Open in Drive stays visible at 680 px')
    }
    if (lesson.chapters) {
      const chapters = p.locator('.videoChapters button')
      assert.equal(await chapters.count(), lesson.chapters.length)
      for (const [n, chapter] of lesson.chapters.entries()) {
        const button = chapters.nth(n)
        assert.equal(await button.innerText(), chapter.short || chapter.title)
        assert.equal(await button.getAttribute('aria-label'), chapter.title)
        await button.click()
        await ready()
        assert(Math.abs((await video.evaluate((v) => v.currentTime)) - chapter.at) < 0.2)
        assert.equal(await button.getAttribute('aria-current'), 'step')
        assert.equal(
          await p.locator('.videoPlayerCaption p').innerText(),
          lesson.steps.find((s) => s.at === chapter.at).text,
        )
      }
      await size(950, 640)
      await steps.last().click()
      await ready()
      assert.equal(await p.locator('.videoPlayerCaption p').innerText(), lesson.steps.at(-1).text)
      const lastVisible = await steps.last().evaluate((el) => {
        const r = el.getBoundingClientRect(),
          list = el.closest('ol'),
          box = list.getBoundingClientRect()
        return list.scrollTop > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
      })
      assert(lastVisible)
      await shot(lesson.id + '-small')
      const layout = await p.evaluate(() => {
        const selectors = [
          '.videoPlayerBody',
          '.videoPlayerTitleRow',
          '.videoFrame',
          '.videoTranscript',
          '.videoChapters',
          '.videoPlayerResume',
          '.videoLessonChoiceText b',
          '.videoPlayerCaption',
        ]
        return [...document.querySelectorAll(selectors.join(','))].map((el) => {
          const r = el.getBoundingClientRect()
          return [
            el.className,
            el.scrollWidth - el.clientWidth,
            r.bottom - innerHeight,
            r.top,
            el.scrollHeight - el.clientHeight,
          ]
        })
      })
      assert(!layout.some(([, x, b, t, y]) => x > 2 || b > 1 || t < 0 || y > 2), JSON.stringify(layout))
      await size(1366, 768)
      await steps.nth(lesson.steps.length - 2).click()
      await ready()
      await p.mouse.move(12, 12)
      await video.evaluate((v) => v.play())
      await p.waitForTimeout(3200)
      await shot(lesson.id + '-preview')
      await video.evaluate((v) => v.pause())
      pass(lesson.id + ' chapters, captions, final step and compact layout')
    }
    await btn('Restart lesson').click()
    await ready()
    assert((await video.evaluate((v) => v.currentTime)) < 0.2)
    await video.evaluate((v) => {
      v.muted = true
      v.currentTime = v.duration - 0.45
      return v.play()
    })
    await p.waitForFunction((title) => {
      const player = document.querySelector('dialog[open] .videoFrame video')
      return player?.ariaLabel === title && player.ended
    }, lesson.title)
    const quality = await video.evaluate((v) => ({
      frames: v.getVideoPlaybackQuality().totalVideoFrames,
      audio: v.webkitAudioDecodedByteCount,
    }))
    assert(quality.frames > 5 && quality.audio > 0)
    record.lessons.push({ ...info, ...quality, sha256: hash(bytes) })
    pass(lesson.title + ' load, play, pause, seek, restart and finish')
  }
  record.browserOpens = (await linkActivity()).opened
  assert.deepEqual(
    record.browserOpens,
    lessons.map(({ id }) => online[id].url),
  )
  pass('each confirmed lesson opens only its approved Drive URL in the mocked browser')
  await p.evaluate(() => {
    for (const i of [7, 6, 5, 3, 4, 0, 2, 4, 3, 1, 0])
      document.querySelectorAll('.videoLessonChoice')[i].click()
  })
  await ready()
  assert.equal(await p.evaluate(() => window.openVideos.size), 1)
  await btn('Close').click()
  assert.equal(await p.evaluate(() => window.openVideos.size), 0)
  await p.evaluate(() => (window.simulateFailure = true))
  await btn('Videos').click()
  await p.getByText(/This video couldn’t open/).waitFor()
  assert.equal(await steps.count(), 8)
  assert(await steps.first().isDisabled())
  await p.evaluate(() => (window.simulateFailure = false))
  await choices.nth(2).click()
  await ready()
  await btn('Close').click()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  pass('rapid switching, missing asset transcript, recovery and project preservation')
  await size(950, 640)
  await btn('Photo').click()
  await btn(/Dino spin/).click()
  await p.locator('.photoScanThumb').nth(11).waitFor()
  await btn('Close').click()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  await size(1366, 768)
  await btn('Photo').click()
  await btn(/Dino spin/).click()
  await p.locator('.photoScanThumb').nth(11).waitFor()
  await btn(/Build photo spin/).click()
  await p.locator('.photoScanViewer canvas').waitFor({ timeout: 120000 })
  record.dino = await p.locator('.photoScanScore').innerText()
  assert.equal(record.dino, '95%')
  await shot('dino')
  await btn('Use this scan').click()
  await p.locator('.viewCanvas canvas').waitFor()
  assert.equal(await p.getByLabel('Size in millimeters').inputValue(), '95')
  await btn('Undo').click()
  await p.locator('.stageTitle').getByText('Rocket').waitFor()
  pass('Dino spin opens 12 images, cancel, rebuild, 95 mm, use scan and undo')
  record.networkAttempts = await app.evaluate(() => globalThis.attempts)
  assert.equal(record.networkAttempts, 0)
  assert.deepEqual(record.errors, [])
  record.status = 'passed'
} finally {
  await fs.writeFile(folder + '/results.json', JSON.stringify(record, null, 2))
  await app.close()
  await fs.rm(profile, { recursive: true, force: true })
}

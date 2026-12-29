import { build } from 'esbuild'
import { mkdtemp, writeFile, readFile, rm, mkdir, realpath } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { _electron } from 'playwright'
const root = await mkdtemp(path.join(os.tmpdir(), 'kaleb-retained-check-'))
const hash = (b) => createHash('sha256').update(b).digest('hex')
const resources = path.resolve('release/win-unpacked/resources')
const core = path.resolve('release/core/win-unpacked/resources/app.asar')
const test = path.join(root, 'assets.cjs')
const user = path.join(root, 'profile')
const manifest = { status: 'running', full: hash(await readFile(path.join(resources, 'app.asar'))) }
let app
try {
  await build({
    entryPoints: ['desktop/retainedAssets.ts'],
    bundle: true,
    platform: 'node',
    external: ['electron'],
    format: 'cjs',
    outfile: test,
  })
  const runner = path.join(root, 'main.cjs')
  await writeFile(
    runner,
    `
 const {app}=require('electron')
 const {preserveAssets,retainedSpec,readRetainedVideo,readSharedVideo}=require('./assets.cjs')
 const path=require('node:path')
 const fs=require('node:fs/promises')
 app.whenReady().then(async()=>{
 const [resourcesPath,userDataPath,base]=process.argv.slice(-3)
 const opts={resourcesPath,userDataPath,platform:'win32'}
 await preserveAssets(opts)
 await preserveAssets(opts)
 const fake=path.join(base,'shared-install')
 await fs.mkdir(fake);await fs.writeFile(path.join(fake,'all-users.flag'),'family-v1')
 const shared=path.join(base,'programs','Trestivo','Kaleb3DWork Assets','family-v1')
 await fs.mkdir(path.dirname(shared),{recursive:true})
 await fs.symlink(path.join(userDataPath,'retained','family-v1'),shared,'dir')
 const f=retainedSpec.videos[0]
 if(!(await readRetainedVideo(userDataPath,f.name)).equals(await readSharedVideo(path.join(base,'programs'),f.name)))throw Error('Video mismatch')
 await fs.unlink(shared)
 await fs.rename(path.join(userDataPath,'retained','family-v1'),shared)
 await preserveAssets({...opts,resourcesPath:fake,userDataPath:path.join(base,'different-user'),programFiles:path.join(base,'programs')})
 await fs.rename(shared,path.join(userDataPath,'retained','family-v1'))
 app.exit(0)
 }).catch(e=>{console.error(e);app.exit(1)})`,
  )
  const exec = createRequire(import.meta.url)('electron')
  const r = spawnSync(exec, ['--user-data-dir=' + path.join(root, 'test'), runner, resources, user, root], {
    encoding: 'utf8',
    timeout: 270000,
  })
  if (r.error) throw r.error
  if (r.status !== 0) throw Error((r.stderr ?? '').slice(-900) + ' ' + (r.stdout ?? '').slice(-500))
  manifest.sharedAndPrivate = true
  if (!process.env.KALEB_SKIP_CORE) {
    manifest.core = hash(await readFile(core))
    const settings = path.join(user, 'studio-settings.json')
    const priorSettings = JSON.stringify({
      provider: 'subq',
      model: 'subq-savant-1.4',
      offline: true,
      keys: {},
    })
    await writeFile(settings, priorSettings)
    app = await _electron.launch({ args: ['--user-data-dir=' + user, core], timeout: 25000 })
    assert.equal(
      await realpath(await app.evaluate(({ app }) => app.getPath('userData'))),
      await realpath(user),
    )
    const p = await app.firstWindow()
    const prefs = await p.evaluate(() => window.studio.settings())
    assert.equal(prefs.model, 'subq-savant-1.4')
    assert.equal(prefs.offline, true)
    assert.equal(await readFile(settings, 'utf8'), priorSettings)
    manifest.existingProfile = true

    let lessonResponse
    p.on('response', (response) => {
      if (response.url().endsWith('.webm')) lessonResponse = response.status()
    })
    await p.getByRole('button', { name: 'Videos', exact: true }).click()
    const video = p.locator('video')
    try {
      await video.waitFor({ timeout: 30000 })
      await video.evaluate((element) => {
        element.muted = true
        // Playback requests decoding even if Chromium defers preload.
        void element.play().catch(() => {})
      })
      await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0.1, undefined, {
        timeout: 30000,
      })
      assert((await video.evaluate((element) => element.duration)) > 10)
      await video.evaluate((element) => element.pause())
    } catch (error) {
      const state = await video
        .evaluate(
          (element) => ({
            readyState: element.readyState,
            mediaError: element.error?.message,
          }),
          undefined,
          { timeout: 1000 },
        )
        .catch(() => null)
      throw Error(
        `Retained lesson failed to play (HTTP ${lessonResponse ?? 'unavailable'}, media ${JSON.stringify(state)})`,
        { cause: error },
      )
    }
    manifest.coreVideo = true
    await p.getByRole('button', { name: 'Close', exact: true }).click()
    await p.getByRole('button', { name: 'Settings', exact: true }).click()
    await p.getByRole('button', { name: 'Check for updates' }).waitFor({ timeout: 15000 })
    manifest.settings = true
  }
  manifest.status = 'passed'
  console.log(manifest)
  await mkdir('output/verification', { recursive: true })
  await writeFile('output/verification/retained.json', JSON.stringify(manifest, null, 2))
} finally {
  await app?.close().catch(() => {})
  await rm(root, { recursive: true, force: true })
}

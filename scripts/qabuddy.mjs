import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const projectRoot = path.resolve(import.meta.dirname, '..')
const qaBuddyRoot = process.env.QA_BUDDY_ROOT || '/Users/djame/Documents/AppDev/AutomatedTestingTool'
const outputDir = path.join(projectRoot, 'output', 'qabuddy')
const electronEntry = process.env.KALEB_ASAR || path.join(projectRoot, 'dist', 'desktop', 'main.cjs')
const requireFromProject = createRequire(path.join(projectRoot, 'package.json'))
const electronExecutable = requireFromProject('electron')
const startedAt = new Date().toISOString()
const evidence = {
  startedAt,
  runner: path.join(qaBuddyRoot, 'apps', 'runner', 'engine.mjs'),
  target: { kind: 'electron', entry: electronEntry, executable: electronExecutable },
  profile: 'explicit Electron --user-data-dir inside os.tmpdir, removed after the run',
  cases: [],
  status: 'running',
}
let tempHome
let session

async function saveEvidence() {
  evidence.finishedAt = new Date().toISOString()
  await mkdir(outputDir, { recursive: true })
  await writeFile(path.join(outputDir, 'results.json'), JSON.stringify(evidence, null, 2) + '\n', {
    mode: 0o600,
  })
}

async function snapshot(label, expected) {
  let state = await session.snapshot()
  let hit = state.text.includes(expected) || state.controls.some((control) => control.name.includes(expected))
  for (let attempt = 0; !hit && attempt < 40; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    state = await session.snapshot()
    hit = state.text.includes(expected) || state.controls.some((control) => control.name.includes(expected))
  }
  evidence.cases.push({ label, expected, passed: hit, text: state.text, controls: state.controls })
  assert.ok(hit, `${label}: did not find ${JSON.stringify(expected)}`)
}

async function click(label) {
  evidence.cases.push({ label, action: 'click', passed: false })
  await session.step(`click ${label}`)
  evidence.cases.at(-1).passed = true
}

async function available(label) {
  evidence.cases.push({ label, action: 'available', passed: false })
  await session.step(`available ${label}`)
  evidence.cases.at(-1).passed = true
}

try {
  assert.ok(
    await readFile(electronEntry).then(
      () => true,
      () => false,
    ),
    `Build the app first. Missing ${electronEntry}`,
  )
  assert.ok(
    await readFile(path.join(qaBuddyRoot, 'apps', 'runner', 'engine.mjs')).then(
      () => true,
      () => false,
    ),
    `QA Buddy source not found at ${qaBuddyRoot}`,
  )
  await mkdir(outputDir, { recursive: true })
  tempHome = await mkdtemp(path.join(os.tmpdir(), 'kaleb3d-qabuddy-'))
  const { openSession } = await import(
    pathToFileURL(path.join(qaBuddyRoot, 'apps', 'runner', 'engine.mjs')).href
  )
  const previousHome = process.env.HOME
  try {
    process.env.HOME = tempHome
    session = await openSession(
      {
        kind: 'electron',
        path: electronExecutable,
        args: [`--user-data-dir=${path.join(tempHome, 'electron-profile')}`, electronEntry],
        label: 'Kaleb3DWork (synthetic QA)',
      },
      { execution: 'visible' },
    )
  } finally {
    if (previousHome === undefined) delete process.env.HOME
    else process.env.HOME = previousHome
  }

  await snapshot('initial app label', 'Sunny Robot')
  await available('Build in 3D')
  await click('Videos')
  await snapshot('offline video library', 'Learn with videos')
  await snapshot('print lesson available', 'Check before printing')
  await snapshot('submarine lesson available', 'SubQ to Flash Studio')
  await snapshot('accessible step transcript', 'Jump to a step')
  await click('Close')
  await click('Rocket')
  await snapshot('rocket selection', 'Rocket')
  await click('Build in 3D')
  await available('Check my model')
  await click('Printer help')
  await snapshot('printer guide opened', 'AD5X guide')
  await click('Spools')
  await snapshot('spools tab opened', 'Channel 1')
  await click('Done')
  await click('Photo')
  await snapshot('photo practice', 'Try dinosaur')
  await click('Try dinosaur')
  await snapshot('loaded local SubQ example', 'Spiky Dino')
  await click('Edit parts')
  await snapshot('editable SubQ forms', 'Shape by shape')
  await click('Bigger')
  await click('Undo change')
  await click('Keep changes')
  await click('Build in 3D')
  await available('Check my model')
  await click('Compare photo')
  await available('Right side')
  await click('Match my photos')
  await snapshot('two-view fit', 'Suggested fit')
  await click('Keep this fit')
  await available('Check my model')
  await click('Settings')
  await snapshot('settings opened', 'Studio settings')
  const shot = await session.screenshot()
  await writeFile(path.join(outputDir, 'final-state.png'), shot)
  evidence.status = 'passed'
} catch (error) {
  evidence.status = 'failed'
  evidence.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  throw error
} finally {
  try {
    await session?.close()
  } catch (error) {
    evidence.closeError = error instanceof Error ? error.message : String(error)
  }
  if (tempHome) await rm(tempHome, { recursive: true, force: true })
  await saveEvidence()
}

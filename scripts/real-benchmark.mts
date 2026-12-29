// Offline regression replay of the recorded public turntable study.
// The service cannot be contacted. Only the two input photographs are read.
// Use assess-real.py in a separate process after both mesh files are frozen.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { decodeSculpt } from '../desktop/ai/sculpt'
import { autoReview } from '../src/sculpt/reviewLoop'
import { ad5xProject } from '../src/ad5x'
import { exportStl } from '../src/geometry'
const asar = path.resolve('release/win-unpacked/resources/app.asar')
const w = path.resolve('../../3D Models/Kaleb3DWork/Real Photo V3/Working')
const dir = w + '/Recorded'
const hash = (b) => createHash('sha256').update(b).digest('hex')
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))
const data = (p) => 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64')
const packet = (id) => read(w + '/Benchmarks/SetA/' + id + '.json')
function request(id) {
  const c = packet(id)
  for (const f of [c.images.front, c.images.side])
    if (hash(fs.readFileSync(f.file)) !== f.sha256 || !f.used) throw Error('untrusted reference')
  return {
    front: data(c.images.front.file),
    side: data(c.images.side.file),
    size: c.size,
    view: 'front',
    brief: [c.brief, c.notes].filter(Boolean).join('\n'),
  }
}
import { reviewSculpt } from '../desktop/ai/refine'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { targetFromPixels } from '../src/sculpt/registration'
async function targets(id) {
  const c = packet(id)
  return await Promise.all(
    [c.images.front, c.images.side].map(async (f) => {
      const { info, data } = await sharp(f.file)
        .resize({ width: 420, height: 420, fit: 'inside' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      return targetFromPixels(data, info.width, info.height)
    }),
  )
}
async function display() {
  const code = await build({
    stdin: {
      contents: `import {views} from './src/Viewer.tsx';import {BufferGeometry,BufferAttribute} from 'three';window.renderMesh=(model)=>views({...model,parts:model.parts.map(p=>{const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(new Float32Array(p.pos),3));if(p.ix)g.setIndex(new BufferAttribute(new Uint32Array(p.ix),1));return {color:p.color,geometry:g}})})`,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    loader: { '.css': 'empty' },
    write: false,
  })
  const browser = await chromium.launch({
    executablePath: process.env.KALEB_TEST_BROWSER,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  })
  const page = await browser.newPage()
  await page.addScriptTag({ content: code.outputFiles[0].text })
  const render = async (model) =>
    page.evaluate((m) => window.renderMesh(m), {
      dimensions: model.dimensions,
      design: { kind: model.design.kind },
      parts: model.parts.map(({ color, geometry: g }) => ({
        color,
        pos: Array.from(g.getAttribute('position').array),
        ix: g.index ? Array.from(g.index.array) : null,
      })),
    })
  return { render, browser }
}
const recorded = (name) => {
  if (name === 'swivel-x2') {
    const cut = read('output/verification/real-calls.json').find((c) => c.id === name)
    if (cut?.finish !== 'length' || cut.complete) throw Error('Expected recorded output limit')
    return cut
  }
  const r = read(dir + '/' + name + '.json')
  if (!r.complete || r.finish !== 'stop' || r.replySHA256 !== hash(r.raw) || r.id !== name)
    throw Error('Unverified fixture ' + name)
  return r
}
const planDigest = (d) => hash(JSON.stringify({ name: d.name, forms: d.sculpt.forms, size: d.size }))
async function review(name, req) {
  const sent = read(w + '/Reviews/' + name + '.json')
  if (sent.front !== hash(req.front) || sent.side !== hash(req.side) || sent.brief !== req.brief)
    throw Error('Reference mismatch ' + name)
  const r = recorded(name)
  if (sent.input !== hash(JSON.stringify(req.current))) {
    const withDefault = { ...req.current, heading: 0 }
    if (sent.input !== hash(JSON.stringify(withDefault))) throw Error('Different review geometry ' + name)
  }
  if (sent.sheet !== hash(fs.readFileSync(w + '/Reviews/' + name + '.jpg')))
    throw Error('Changed six-view sheet')
  return reviewSculpt('offline-replay-only', r.model, req, async () =>
    Response.json({ choices: [{ finish_reason: r.finish, message: { content: r.raw ?? '' } }] }),
  )
}
const { browser, render } = await display()
const root = w + '/' + new Date().toISOString().replace(/[:.]/g, '-')
fs.mkdirSync(root, { recursive: false })
console.log(root)
const save = (p: string, o: any) => fs.writeFileSync(p, JSON.stringify(o, null, 2), { flag: 'wx' })
async function record(folder, m) {
  fs.mkdirSync(folder, { recursive: true })
  const model = m.model
  const items = {
    design: ['design.json', JSON.stringify(model.design, null, 2)],
    project: ['model.3mf', ad5xProject(model)],
    sheet: ['views.jpg', Buffer.from((await render(model)).split(',')[1], 'base64')],
    stl: ['model.stl', exportStl(model)],
  }
  const hashes = {}
  for (const [k, [name, b]] of Object.entries(items)) {
    fs.writeFileSync(folder + '/' + name, b, { flag: 'wx' })
    hashes[k] = hash(b)
  }
  save(folder + '/result.json', {
    status: 'passed',
    parts: model.parts.map((p) => p.color.toUpperCase()),
    hashes,
    measure: m.stats,
    dimensions: model.dimensions,
    scores: m.fit?.scores,
    joined: m.joined,
  })
}

const ids = process.argv.slice(2)
const cases = { lamp: 'lamp-r', chair: 'chair-w', swivel: 'swivel-v' }
try {
  for (const id of ids.length ? ids : Object.keys(cases)) {
    if (!Object.hasOwn(cases, id)) throw Error('Unknown case')
    const folder = root + '/' + id
    const req = request(id)
    const callsUsed = [id + '1']
    const sheets = []
    const result = await autoReview(req, {
      targets: await targets(id),
      sheet: render,
      draft: async (r) => {
        if (r.current) throw Error('Unexpected geometry repair request')
        return { design: decodeSculpt(JSON.parse(recorded(id + '1').raw), r.size), message: 'Recorded draft' }
      },
      review: async (r) => {
        const name = id === 'swivel' && callsUsed.length === 2 ? 'swivel-x2' : cases[id] + callsUsed.length
        callsUsed.push(name)
        sheets.push({
          name,
          recorded: read(w + '/Reviews/' + name + '.json').sheet,
          replay: hash(Buffer.from(r.sheet.split(',')[1], 'base64')),
          forms: planDigest(r.current),
        })
        return review(name, r)
      },
    })
    const { best, original, calls, notes, registration } = result
    const partial = notes.find((n) => n.title === 'Review stopped')
    if (id === 'swivel' && !partial?.detail.includes('drawing space'))
      throw Error('Did not replay expected token limit ' + JSON.stringify(partial))
    if (id !== 'swivel' && partial)
      throw Error(JSON.stringify(notes.find((n) => n.title === 'Review stopped')))
    const summary = {
      start: original.fit.scores,
      end: best.fit.scores,
      calls,
      notes,
      cameras: registration.cameras,
      sheets,
      version: read('package.json').version,
      appArchive: hash(fs.readFileSync(asar)),
      replies: callsUsed.map((id) => ({
        id,
        finish: recorded(id).finish,
        sha256: recorded(id).replySHA256 ?? null,
      })),
    }
    console.log(
      id,
      JSON.stringify({ before: summary.start, after: summary.end, edits: notes.map((n) => n.title) }),
    )
    await record(folder + '/original', original)
    await record(folder + '/final', best)
    if (result.alternative) await record(folder + '/detail', result.alternative)
    save(folder + '/summary.json', summary)
  }
} finally {
  await browser.close()
}

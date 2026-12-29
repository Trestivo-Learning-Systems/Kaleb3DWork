// Offline, reproducible volume-hull runs from explicitly labeled input views.
// Example: node --import tsx scripts/scan-benchmark.mts RUN_PARENT PHOTO_SCAN_WORKING/cat.json
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { build as esbuild } from 'esbuild'
import { chromium, type Browser } from 'playwright'
import { ad5xProject } from '../src/ad5x'
import { exportStl } from '../src/geometry'
import { buildSpin } from '../src/sculpt/scan'
import { spinMask } from '../src/sculpt/spinMask'
import type { Capture, ScanSet } from '../src/sculpt/scan'
import type { Design } from '../src/contracts'

type Photo = { file: string; angle: number; sha256: string; role: 'input' | 'unseen' | 'unused' }
type Packet = {
  id: string
  obj?: number
  photos: Photo[]
  camera?: unknown
  size?: unknown
  source?: unknown
  [key: string]: unknown
}
type Study = {
  path: string
  hash: string
  packet: Packet
  photos: Array<Photo & { absolute: string; hash: string }>
}

const defaults: Capture = { elevation: 20, distance: 9, reverse: false, cropped: true, sensitivity: 50 }
const hash = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex')
const jsonBytes = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2) + '\n', 'utf8')
const requireValue = (test: unknown, message: string): asserts test => {
  if (!test) throw new Error(message)
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

function readStudy(file: string): Study {
  const absolutePacket = path.resolve(file)
  requireValue(fs.existsSync(absolutePacket), `Packet does not exist: ${absolutePacket}`)
  const packetHash = hash(fs.readFileSync(absolutePacket))
  const packet = JSON.parse(fs.readFileSync(absolutePacket, 'utf8')) as Packet
  requireValue(
    packet && typeof packet === 'object' && !Array.isArray(packet),
    'Packet must be a JSON object.',
  )
  requireValue(
    typeof packet.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(packet.id),
    'Packet id must contain only letters, numbers, underscores, or hyphens.',
  )
  requireValue(Array.isArray(packet.photos), `${packet.id} has no photos list.`)
  // Deliberately read/verify only input-role image bytes. Unseen and unused
  // entries are left untouched so this command cannot leak holdout scores.
  const inputs = packet.photos.filter((p) => p?.role === 'input')
  requireValue(inputs.length >= 4 && inputs.length <= 24, `${packet.id} needs 4 to 24 input-role photos.`)
  for (const p of packet.photos) {
    requireValue(
      p && ['input', 'unseen', 'unused'].includes(p.role),
      `${packet.id} has an invalid photo role.`,
    )
  }
  const root = path.dirname(absolutePacket)
  const photos = inputs
    .map((photo) => {
      requireValue(
        typeof photo.file === 'string' && photo.file.length > 0,
        `${packet.id} input photo has no file path.`,
      )
      requireValue(finite(photo.angle), `${packet.id} input angle must be finite.`)
      requireValue(
        typeof photo.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(photo.sha256),
        `${packet.id} input photo needs a SHA-256 digest.`,
      )
      const absolute = path.resolve(root, photo.file)
      requireValue(
        absolute.startsWith(root + path.sep),
        `${packet.id} input photo path escapes the packet folder.`,
      )
      requireValue(
        fs.existsSync(absolute) && fs.statSync(absolute).isFile(),
        `${packet.id} input image is missing: ${photo.file}`,
      )
      const bytes = fs.readFileSync(absolute)
      const actual = hash(bytes)
      requireValue(
        actual.toLowerCase() === photo.sha256.toLowerCase(),
        `${packet.id} input image hash mismatch: ${photo.file}`,
      )
      return { ...photo, absolute, hash: actual }
    })
    .sort((a, b) => a.angle - b.angle || a.file.localeCompare(b.file))
  requireValue(
    photos.every((p, i) => i === 0 || p.angle > photos[i - 1].angle),
    `${packet.id} input angles must be unique and ascending.`,
  )
  const step = 360 / photos.length
  requireValue(
    Math.abs(photos[0].angle) <= 0.001 && photos.every((p, i) => Math.abs(p.angle - step * i) <= 0.001),
    `${packet.id} input angles must evenly span 0 through 360 degrees for buildSpin.`,
  )
  return { path: absolutePacket, hash: packetHash, packet, photos }
}

function captureFor(packet: Packet): { capture: Capture; size: number } {
  const override =
    packet.camera && typeof packet.camera === 'object' && !Array.isArray(packet.camera)
      ? (packet.camera as Record<string, unknown>)
      : {}
  const capture: Capture = {
    elevation: override.elevation === undefined ? defaults.elevation : Number(override.elevation),
    distance: override.distance === undefined ? defaults.distance : Number(override.distance),
    reverse: override.reverse === undefined ? defaults.reverse : (override.reverse as boolean),
    cropped: override.cropped === undefined ? defaults.cropped : (override.cropped as boolean),
    sensitivity: override.sensitivity === undefined ? defaults.sensitivity : Number(override.sensitivity),
  }
  requireValue(
    finite(capture.elevation) && capture.elevation >= 0 && capture.elevation <= 35,
    `${packet.id} camera elevation must be from 0 to 35 degrees.`,
  )
  requireValue(
    finite(capture.distance) && capture.distance >= 2 && capture.distance <= 20,
    `${packet.id} camera distance must be from 2 to 20.`,
  )
  requireValue(
    typeof capture.reverse === 'boolean' && typeof capture.cropped === 'boolean',
    `${packet.id} camera reverse/cropped settings must be booleans.`,
  )
  requireValue(
    finite(capture.sensitivity) && capture.sensitivity >= 0 && capture.sensitivity <= 100,
    `${packet.id} sensitivity must be from 0 to 100.`,
  )
  const size = finite(packet.size) ? packet.size : 95
  requireValue(size >= 40 && size <= 180, `${packet.id} size must be from 40 to 180 mm.`)
  return { capture, size }
}

async function makeSheetRenderer() {
  const bundled = await esbuild({
    stdin: {
      contents: `import {jpeg} from './src/storage'
        window.pixels = async src=>{
          const url=await jpeg(src)
          const img=new Image()
          img.src=url
          await img.decode()
          const c=document.createElement('canvas')
          const s=Math.min(1,384/Math.max(img.width,img.height))
          c.width=Math.round(img.width*s); c.height=Math.round(img.height*s)
          const ctx=c.getContext('2d')
          ctx.drawImage(img,0,0,c.width,c.height)
          const data=ctx.getImageData(0,0,c.width,c.height).data
          let raw=''
          for(let i=0;i<data.length;i+=8192) raw+=String.fromCharCode(...data.subarray(i,i+8192))
          return {url,raw:btoa(raw),w:c.width,h:c.height}
        }
        import {views} from './src/Viewer.tsx';import {BufferGeometry,BufferAttribute} from 'three';window.renderMesh=(model)=>views({...model,parts:model.parts.map(p=>{const g=new BufferGeometry();g.setAttribute('position',new BufferAttribute(new Float32Array(p.pos),3));if(p.ix)g.setIndex(new BufferAttribute(new Uint32Array(p.ix),1));return {color:p.color,geometry:g}})})`,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    // Only jpeg() and views() run inside the isolated rasterizer. The shelf
    // reader can be tree-shaken, including its desktop-only WASM dependency.
    plugins: [
      {
        name: 'image-only',
        setup(builder) {
          builder.onResolve({ filter: /^\.\/recovery$/ }, (args) =>
            args.importer.endsWith('storage.ts')
              ? { path: args.path, external: true, sideEffects: false }
              : undefined,
          )
        },
      },
    ],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    loader: { '.css': 'empty' },
    write: false,
  })
  const launchArgs = ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader']
  const browserOptions = {
    args: launchArgs,
    ...(process.env.KALEB_TEST_BROWSER ? { executablePath: process.env.KALEB_TEST_BROWSER } : {}),
  }
  let browser: Browser
  try {
    browser = await chromium.launch(browserOptions)
  } catch (firstError) {
    // Reuse a locally cached Playwright Chromium when the installed package's
    // exact browser revision is absent. Never download a browser at runtime.
    const root =
      process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
    const executable =
      process.platform === 'darwin'
        ? 'chrome-headless-shell-mac-arm64/chrome-headless-shell'
        : process.platform === 'win32'
          ? 'chrome-headless-shell-win64/chrome-headless-shell.exe'
          : 'chrome-headless-shell-linux64/chrome-headless-shell'
    const candidates = fs.existsSync(root)
      ? fs
          .readdirSync(root)
          .filter((name) => /^chromium_headless_shell-\d+$/.test(name))
          .sort((a, b) => Number(b.split('-').at(-1)) - Number(a.split('-').at(-1)))
          .map((name) => path.join(root, name, executable))
          .filter((candidate) => fs.existsSync(candidate))
      : []
    let lastError: unknown = firstError
    for (const executablePath of candidates) {
      try {
        browser = await chromium.launch({ executablePath, args: launchArgs })
        break
      } catch (error) {
        lastError = error
      }
    }
    if (!browser!)
      throw new Error(
        `Could not start local Playwright Chromium. Set KALEB_TEST_BROWSER to an installed headless Chromium executable. ${lastError instanceof Error ? lastError.message : ''}`,
      )
  }
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundled.outputFiles[0].text })
  return {
    browser,
    pixels: (bytes: Buffer) =>
      page.evaluate(
        (url) => window.pixels(url),
        'data:image/' + (bytes[0] === 137 ? 'png' : 'jpeg') + ';base64,' + bytes.toString('base64'),
      ),
    render: (model: Awaited<ReturnType<typeof buildSpin>>['model']) =>
      page.evaluate((m) => window.renderMesh(m), {
        dimensions: model.dimensions,
        design: { kind: model.design.kind },
        parts: model.parts.map(({ color, geometry }) => ({
          color,
          pos: Array.from(geometry.getAttribute('position').array),
          ix: geometry.index ? Array.from(geometry.index.array) : null,
        })),
      }) as Promise<string>,
  }
}

async function buildStudy(
  study: Study,
  runParent: string,
  renderer: Awaited<ReturnType<typeof makeSheetRenderer>>,
) {
  const destination = path.join(runParent, study.packet.id)
  fs.mkdirSync(destination, { recursive: false })
  try {
    const { capture, size } = captureFor(study.packet)
    const masks = []
    for (const photo of study.photos) {
      const bytes = fs.readFileSync(photo.absolute)
      // Recheck immediately before decoding so the scored bytes are exactly
      // the bytes bound into this packet's frozen source hash.
      requireValue(
        hash(bytes) === photo.hash,
        `Input changed while preparing ${study.packet.id}: ${photo.file}`,
      )
      const { url, raw, w, h } = await renderer.pixels(bytes)
      const jpg = Buffer.from(url.split(',')[1], 'base64')
      fs.writeFileSync(path.join(destination, 'photo-' + (masks.length + 1) + '.jpg'), jpg, { flag: 'wx' })
      masks.push(spinMask(Buffer.from(raw, 'base64'), w, h, capture.sensitivity))
    }
    const design: Design = {
      kind: 'custom',
      size,
      name: study.packet.id,
      color: '#21b8aa',
      accent: '#ff9937',
    }
    const started = Date.now()
    const result = await buildSpin(design, masks, capture)
    const model = result.model
    const sheetUrl = await renderer.render(model)
    requireValue(
      typeof sheetUrl === 'string' && sheetUrl.startsWith('data:image/jpeg;base64,'),
      `${study.packet.id} six-view renderer returned no JPEG.`,
    )
    const files = {
      design: ['design.json', jsonBytes(model.design)],
      stl: ['model.stl', Buffer.from(exportStl(model))],
      project: ['model.3mf', Buffer.from(ad5xProject(model))],
      sheet: ['views.jpg', Buffer.from(sheetUrl.slice('data:image/jpeg;base64,'.length), 'base64')],
    } as const
    const hashes: Record<string, string> = {}
    for (const [key, [filename, bytes]] of Object.entries(files)) {
      fs.writeFileSync(path.join(destination, filename), bytes, { flag: 'wx' })
      hashes[key] = hash(bytes)
    }
    const camera = {
      elevation: capture.elevation,
      distance: capture.distance,
      reverse: capture.reverse,
      cropped: capture.cropped,
      sensitivity: capture.sensitivity,
    }
    const record = {
      status: 'passed',
      study_id: study.packet.id,
      coil_object_id: study.packet.obj ?? null,
      created_utc: new Date().toISOString(),
      source: {
        packet_path: study.path,
        packet_sha256: study.hash,
        description: study.packet.source ?? null,
        input_photos: study.photos.map(({ file, angle, sha256 }) => ({ file, angle, sha256 })),
      },
      camera,
      prepared_photos: study.photos.map((_, i) =>
        hash(fs.readFileSync(path.join(destination, 'photo-' + (i + 1) + '.jpg'))),
      ),
      size_mm: size,
      parts: model.parts.map((part) => part.color.toUpperCase()),
      dimensions: model.dimensions,
      fit_scores_by_input_angle: result.scores,
      elapsed_ms: Date.now() - started,
      hashes,
    }
    fs.writeFileSync(path.join(destination, 'result.json'), jsonBytes(record), { flag: 'wx' })
    console.log(
      `${study.packet.id}\tpassed\t${destination}\t${result.scores.map((s) => s.toFixed(3)).join(',')}`,
    )
  } catch (error) {
    // Keep a visible failure artifact so multi-packet invocations never silently
    // omit a difficult case. The case directory is new and belongs to this run.
    // Preserve intermediate files as failure evidence.
    const failure = {
      status: 'failed',
      study_id: study.packet.id,
      packet_path: study.path,
      packet_sha256: study.hash,
      message: error instanceof Error ? error.message : String(error),
    }
    fs.writeFileSync(path.join(destination, 'failure.json'), jsonBytes(failure), { flag: 'wx' })
    console.error(`${study.packet.id}\tfailed\t${destination}\t${failure.message}`)
    throw error
  }
}

const [runParentArg, ...packetPaths] = process.argv.slice(2)
if (!runParentArg || packetPaths.length === 0) {
  console.error(
    'Usage: node --import tsx scripts/scan-benchmark.mts RUN_PARENT PACKET.json [PACKET.json ...]',
  )
  process.exitCode = 2
} else {
  const runParent = path.resolve(runParentArg)
  const studies = packetPaths.map(readStudy)
  const ids = studies.map((study) => study.packet.id.toLowerCase())
  requireValue(new Set(ids).size === ids.length, 'Packet IDs must be unique in one benchmark run.')
  for (const study of studies)
    requireValue(
      !fs.existsSync(path.join(runParent, study.packet.id)),
      `Will not overwrite existing study folder: ${path.join(runParent, study.packet.id)}`,
    )
  const renderer = await makeSheetRenderer()
  fs.mkdirSync(runParent, { recursive: true })
  const failures: string[] = []
  try {
    for (const study of studies) {
      try {
        await buildStudy(study, runParent, renderer)
      } catch (error) {
        failures.push(`${study.packet.id}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } finally {
    await renderer.browser.close()
  }
  if (failures.length) {
    console.error(`Completed with ${failures.length} reported failure(s). No cases were silently skipped.`)
    process.exitCode = 1
  }
}

declare global {
  interface Window {
    pixels(url: string): Promise<{ url: string; w: number; h: number; raw: string }>
    renderMesh(model: {
      dimensions: number[]
      design: { kind: string }
      parts: { color: string; pos: number[]; ix: number[] | null }[]
    }): string
  }
}

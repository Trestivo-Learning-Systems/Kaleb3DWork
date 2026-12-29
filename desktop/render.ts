import engine from './engine.json'
import { createHash, randomInt } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createReadStream, existsSync } from 'node:fs'
import { lstat, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { retainedSpec } from './retainedAssets'
import { validPicture } from './vision'
import type { LocalRequest, LocalResult } from '../src/picture/types'

// Cap CPU work on four-core/eight-thread PCs. Avoid saturating a small
// machine shared with the slicer. The local engine runs only one job at once.
export function pictureThreads(logical = os.availableParallelism(), ram = os.totalmem()) {
  const limit = logical <= 8 || ram <= 16 * 1024 ** 3 ? 4 : 6
  return Math.max(1, Math.min(logical - 1, limit))
}

export function renderOptions(request: LocalRequest, model: string, seed: number) {
  if (
    !request ||
    typeof request.prompt !== 'string' ||
    !request.prompt.trim() ||
    request.prompt.length > 800 ||
    (request.image !== undefined && !validPicture(request.image)) ||
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed > 2147483647
  )
    throw Error('Invalid picture.')
  // Text is only one argument. Block renderer-specific external-resource tags,
  // prompt files, control characters and CLI syntax in that argument.
  const prompt = request.prompt
    .replace(/[<>\x00-\x1f\x7f]/g, ' ')
    .trim()
    .replace(/^[-@]+/, '')
    .trim()
  if (!prompt) throw Error('Invalid text.')
  const args = [
    '-m',
    model,
    '--backend',
    'cpu',
    '-t',
    String(pictureThreads()),
    '--sampling-method',
    'euler_a',
    '--scheduler',
    'sgm_uniform',
    '--prediction',
    'eps',
    '--cfg-scale',
    '1',
    '--steps',
    request.image ? '4' : '3',
    '--disable-image-metadata',
    '-W',
    '512',
    '-H',
    '512',
    '-s',
    String(seed),
    '-p',
    prompt,
    '-o',
    'picture.png',
  ]
  if (request.image) args.push('-i', 'input.jpg', '--strength', request.bold ? '0.58' : '0.32')
  return { args, prompt }
}
type Entry = { name: string; size: number; sha256: string }
async function verify(dir: string, entry: Entry) {
  const file = path.join(dir, entry.name)
  const st = await lstat(file)
  if (!st.isFile() || st.size !== entry.size) throw Error('Local engine file mismatch')
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  if (digest.digest('hex') !== entry.sha256) throw Error('Local engine file mismatch')
}
export function hasVisualRuntime() {
  return (
    process.platform !== 'win32' ||
    [
      'msvcp140.dll',
      'msvcp140_codecvt_ids.dll',
      'vcruntime140.dll',
      'vcruntime140_1.dll',
      'vcomp140.dll',
    ].every((file) => existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', file)))
  )
}

export class PhotoEngineError extends Error {}
const renderTimeoutMs = 15 * 60_000

export class PhotoEngine {
  private controller?: AbortController
  private verifiedWeights?: string
  constructor(
    private readonly root: string,
    private readonly devMac: boolean,
  ) {}
  cancel() {
    this.controller?.abort()
  }
  // This is also run against the actual Windows installer payload in release QA.
  // Shared, retained and bundled installations must agree on one pinned list.
  async verifyInstallation(signal?: AbortSignal) {
    const dir = this.devMac ? path.join(this.root, 'tooling') : this.root
    const weights = this.devMac ? path.join(this.root, 'weights') : this.root
    const inputs = this.devMac ? engine.mac : retainedSpec.engine
    if (!this.devMac) {
      const expected = inputs.map((file) => file.name).sort()
      const actual = (await readdir(dir)).sort()
      if (actual.length !== expected.length || actual.some((name, i) => name !== expected[i]))
        throw Error('Local engine folder mismatch')
    }
    for (const file of inputs) {
      signal?.throwIfAborted()
      if (file.name !== engine.model.model) await verify(dir, file)
    }
    signal?.throwIfAborted()
    const file = path.join(weights, engine.model.model)
    const stat = await lstat(file, { bigint: true })
    if (!stat.isFile() || stat.size !== BigInt(engine.model.bytes)) throw Error('Local model mismatch')
    const stamp = [stat.dev, stat.ino, stat.mtimeNs, stat.ctimeNs].join('/')
    if (this.verifiedWeights !== stamp) {
      await verify(weights, {
        name: engine.model.model,
        size: engine.model.bytes,
        sha256: engine.model.sha256,
      })
      this.verifiedWeights = stamp
    }
  }
  async draw(r: LocalRequest, encode: (png: Buffer) => string): Promise<LocalResult> {
    if (this.controller) throw Error('Busy')
    if (!hasVisualRuntime())
      throw new PhotoEngineError(
        'Offline pictures require the Microsoft Visual C++ v14 Redistributable for x64. Ask an adult to install it and try again.',
      )
    const ctrl = (this.controller = new AbortController())
    const dir = this.devMac ? path.join(this.root, 'tooling') : this.root
    const weights = this.devMac ? path.join(this.root, 'weights') : this.root
    const entry = path.join(dir, this.devMac ? 'sd-cli' : 'sd-cli.exe')
    const seed = r?.seed ?? randomInt(1, 2147483647)
    const now = Date.now()
    let temp: string | undefined
    try {
      const { args, prompt } = renderOptions(r, path.join(weights, engine.model.model), seed)
      try {
        await this.verifyInstallation(ctrl.signal)
      } catch {
        ctrl.signal.throwIfAborted()
        throw new PhotoEngineError(
          'Some offline picture files are missing or changed. Ask an adult to run the full Workbench installer again. Your design is still here.',
        )
      }
      ctrl.signal.throwIfAborted()
      temp = await mkdtemp(path.join(os.tmpdir(), 'kaleb-picture-'))
      if (r.image)
        await writeFile(path.join(temp, 'input.jpg'), Buffer.from(r.image.split(',')[1], 'base64'), {
          flag: 'wx',
          mode: 0o600,
        })
      await new Promise<void>((resolve, reject) => {
        const env: NodeJS.ProcessEnv = {}
        for (const k of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'TMPDIR', 'LOCALAPPDATA', 'USERPROFILE'])
          if (process.env[k]) env[k] = process.env[k]
        if (process.platform === 'win32')
          env.PATH = dir + ';' + path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
        ctrl.signal.throwIfAborted()
        const child = spawn(entry, args, { env, cwd: temp, windowsHide: true, shell: false, stdio: 'ignore' })
        const stop = () => {
          child.kill()
        }
        ctrl.signal.addEventListener('abort', stop, { once: true })
        let timedOut = false
        const timeout = setTimeout(() => {
          timedOut = true
          ctrl.abort()
        }, renderTimeoutMs)
        let failed = false
        child.once('error', () => {
          failed = true
        })
        child.once('close', (code) => {
          clearTimeout(timeout)
          ctrl.signal.removeEventListener('abort', stop)
          if (!failed && code === 0 && !ctrl.signal.aborted) resolve()
          else if (timedOut)
            reject(
              new PhotoEngineError(
                'Your PC was still drawing after 15 minutes. Close other large apps and try again.',
              ),
            )
          else reject(Error('The local engine did not complete.'))
        })
      })
      ctrl.signal.throwIfAborted()
      const file = path.join(temp, 'picture.png')
      const st = await lstat(file)
      if (!st.isFile() || st.size < 4096 || st.size > 4 * 1024 * 1024) throw Error('Bad output')
      const png = await readFile(file)
      if (png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(16) !== 512 || png.readUInt32BE(20) !== 512)
        throw Error('Bad picture')
      const image = encode(png)
      if (!validPicture(image)) throw Error('Invalid picture')
      return {
        image,
        record: {
          prompt,
          seed,
          ms: Date.now() - now,
          kind: r.image ? 'remix' : 'create',
          model: engine.model.sha256,
          steps: r.image ? 4 : 3,
          strength: r.image ? (r.bold ? 0.58 : 0.32) : undefined,
        },
      }
    } finally {
      this.controller = undefined
      if (temp) await rm(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

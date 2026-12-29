import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, open, rm, lstat } from 'node:fs/promises'
import path from 'node:path'
import trusted from './update-key.json'

export const releaseRoot = 'https://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases'
export const domain = 'Kaleb3DWork/Windows-x64/v1\n'
export const signingKey = createPublicKey({
  key: Buffer.concat([
    Buffer.from('302a300506032b6570032100', 'hex'),
    Buffer.from(trusted.ed25519, 'base64'),
  ]),
  format: 'der',
  type: 'spki',
})
export interface Manifest {
  version: string
  file: string
  bytes: number
  sha256: string
  assetSet: string
}
export const nameFor = (version: string) => 'Kaleb3DWork-Update-' + version + '-x64.exe'
const pattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
function invalid(): never {
  throw Error('Update could not be verified.')
}
export function newer(version: string, current: string) {
  if (!pattern.test(version) || !pattern.test(current)) invalid()
  const a = version.split('.').map(Number),
    b = current.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}
export function parseManifest(raw: string, key: KeyObject = signingKey): Manifest {
  if (raw.length > 8192) invalid()
  const { payload, signature } = JSON.parse(raw)
  if (
    typeof payload !== 'string' ||
    payload.length > 3800 ||
    typeof signature !== 'string' ||
    !/^[A-Za-z\d+/]{86}==$/.test(signature) ||
    !verify(null, Buffer.from(domain + payload), key, Buffer.from(signature, 'base64'))
  )
    invalid()
  const m = JSON.parse(payload)
  if (
    !m ||
    Object.keys(m).sort().join() !== 'assetSet,bytes,file,sha256,version' ||
    typeof m.version !== 'string' ||
    !pattern.test(m.version) ||
    m.file !== nameFor(m.version) ||
    !Number.isSafeInteger(m.bytes) ||
    m.bytes < 1 ||
    m.bytes > 256 * 1024 * 1024 ||
    typeof m.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(m.sha256) ||
    typeof m.assetSet !== 'string' ||
    !/^family-v[1-9]\d{0,3}$/.test(m.assetSet)
  )
    invalid()
  return m
}
async function request(url: string, signal: AbortSignal, fetcher: typeof fetch) {
  for (let i = 0; i < 5; i++) {
    const u = new URL(url)
    if (
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      !['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(
        u.hostname,
      )
    )
      invalid()
    if (u.hostname === 'github.com' && !url.startsWith(releaseRoot + '/')) invalid()
    const r = await fetcher(url, {
      signal,
      redirect: 'manual',
      credentials: 'omit',
      headers: {
        'User-Agent': 'Kaleb3DWork-Windows-Updater',
        Accept: 'application/octet-stream',
        'Accept-Encoding': 'identity',
        'Cache-Control': 'no-cache',
      },
    })
    if (r.status === 200 && r.body) return r
    await r.body?.cancel()
    const redirect = r.headers.get('location')
    if (!redirect || ![301, 302, 303, 307, 308].includes(r.status)) invalid()
    url = new URL(redirect, url).href
  }
  return invalid()
}
export async function latest(fetcher = fetch) {
  const r = await request(
    releaseRoot + '/latest/download/kaleb-update.json',
    AbortSignal.timeout(20000),
    fetcher,
  )
  const stream = r.body!.getReader()
  let raw = ''
  try {
    for (;;) {
      const { value, done } = await stream.read()
      if (done) break
      if (value.length + raw.length > 8192) invalid()
      raw += Buffer.from(value).toString('latin1')
    }
  } finally {
    await stream.cancel().catch(() => {})
  }
  return parseManifest(raw)
}
export async function download(
  m: Manifest,
  root: string,
  abort: AbortSignal,
  percent: (v: number) => void,
  fetcher = fetch,
) {
  const signal = AbortSignal.any([abort, AbortSignal.timeout(15 * 60 * 1000)])
  const dir = await mkdtemp(path.join(root, 'kaleb-update-'))
  const file = path.join(dir, m.file)
  try {
    if (m.file !== nameFor(m.version) || !pattern.test(m.version)) invalid()
    const r = await request(releaseRoot + '/download/v' + m.version + '/' + m.file, signal, fetcher)
    const declared = r.headers.get('content-length')
    if (declared !== null && Number(declared) !== m.bytes) {
      await r.body!.cancel()
      invalid()
    }
    const stream = r.body!.getReader(),
      hash = createHash('sha256')
    const fd = await open(file, 'wx', 0o600)
    let n = 0
    try {
      for (;;) {
        const { value, done } = await stream.read()
        if (done) break
        signal.throwIfAborted()
        n += value.length
        if (n > m.bytes) invalid()
        hash.update(value)
        await fd.writeFile(value)
        percent(Math.floor((100 * n) / m.bytes))
      }
      await fd.sync()
    } finally {
      await fd.close()
      await stream.cancel().catch(() => {})
    }
    if (n !== m.bytes || hash.digest('hex') !== m.sha256) invalid()
    return { file, dir }
  } catch (e) {
    await rm(dir, { recursive: true, force: true })
    throw e
  }
}
export async function verifyDownload(m: Manifest, file: string) {
  const st = await lstat(file)
  if (!st.isFile() || st.size !== m.bytes || path.basename(file) !== m.file) invalid()
  const hash = createHash('sha256')
  for await (const part of createReadStream(file)) hash.update(part)
  if (hash.digest('hex') !== m.sha256) invalid()
}

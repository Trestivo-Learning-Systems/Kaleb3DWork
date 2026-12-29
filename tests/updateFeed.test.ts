import { it, expect, describe } from 'vitest'
import { generateKeyPairSync, sign, createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  domain,
  download,
  latest,
  newer,
  nameFor,
  parseManifest,
  verifyDownload,
  releaseRoot,
} from '../desktop/updateFeed'
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const bytes = 'synthetic installer'
const manifest = {
  version: '0.6.1',
  bytes: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
  assetSet: 'family-v1',
  file: nameFor('0.6.1'),
}
function signed(data: object) {
  const payload = JSON.stringify(data)
  return JSON.stringify({
    payload,
    signature: sign(null, Buffer.from(domain + payload), privateKey).toString('base64'),
  })
}
describe('GitHub update integrity', () => {
  it('validates the pinned signer, envelope, executable name and payload', () => {
    const raw = signed(manifest)
    expect(parseManifest(raw, publicKey)).toEqual(manifest)
    expect(() => parseManifest(raw)).toThrow()
    expect(() => parseManifest(raw.replace('0.6.1', '9.9.9'), publicKey)).toThrow()
    for (const bad of [
      { file: '../bad.exe' },
      { file: 'setup.bat' },
      { url: 'https://example.invalid/' },
      { version: '1.2.3-beta' },
      { sha256: 'f'.repeat(63) },
      { bytes: 1e11 },
      { bytes: 0 },
      { assetSet: '../app' },
    ])
      expect(() => parseManifest(signed({ ...manifest, ...bad }), publicKey)).toThrow()
  })
  it('compares numeric versions without downgrade or pre-release installs', () => {
    expect(newer('0.10.0', '0.9.0')).toBe(true)
    expect(newer('0.6.0', '0.6.0')).toBe(false)
    expect(newer('0.6.0', '1.0.0')).toBe(false)
    expect(() => newer('1.2.0-rc', '1.1.0')).toThrow()
  })
  it('rejects unapproved redirects, oversized responses and release page HTML', async () => {
    for (const url of [
      'http://github.com/Trestivo-Learning-Systems/Kaleb3DWork/releases/fake',
      'https://github.com.attacker.test/',
      'https://example.test/',
      'https://github.com/other/repo/releases/',
    ]) {
      let calls = 0
      await expect(
        latest(async () => {
          calls++
          return Response.redirect(url)
        }),
      ).rejects.toThrow()
      expect(calls).toBe(1)
    }
    for (const raw of ['a'.repeat(9000), '<html>Not found</html>', signed(manifest)])
      await expect(latest(async () => new Response(raw))).rejects.toThrow()
  })
  it('verifies streamed bytes twice and isolates downloads from credentials', async () => {
    const temp = await mkdtemp(path.join(tmpdir(), 'kaleb-update-test-'))
    try {
      const progress: number[] = []
      const ctrl = new AbortController()
      const staged = await download(
        manifest,
        temp,
        ctrl.signal,
        (v) => progress.push(v),
        async (u, init) => {
          expect(u).toBe(releaseRoot + '/download/v0.6.1/' + manifest.file)
          expect(init?.credentials).toBe('omit')
          expect(init?.redirect).toBe('manual')
          expect(new Headers(init?.headers).has('authorization')).toBe(false)
          return new Response(bytes)
        },
      )
      expect(progress.at(-1)).toBe(100)
      await verifyDownload(manifest, staged.file)
      await writeFile(staged.file, 'x'.repeat(bytes.length))
      await expect(verifyDownload(manifest, staged.file)).rejects.toThrow()
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
  it('removes incomplete, tampered, oversized and canceled downloads', async () => {
    const temp = await mkdtemp(path.join(tmpdir(), 'kaleb-failed-update-'))
    try {
      for (const data of [bytes + '!', bytes.slice(1), 'x'.repeat(bytes.length), bytes]) {
        const c = new AbortController()
        if (data === bytes) c.abort()
        await expect(
          download(
            manifest,
            temp,
            c.signal,
            () => {},
            async () => new Response(data),
          ),
        ).rejects.toThrow()
        expect(await readdir(temp)).toEqual([])
      }
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  })
})

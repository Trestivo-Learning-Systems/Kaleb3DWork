// Explicit developer test transport. Never used in the Windows application or automated builds.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { planArt } from '../../desktop/ai/art'
import { models } from '../../desktop/ai/models'
import type { PictureRequest } from '../../src/picture/types'

const helper = fileURLToPath(new URL('../../.local/subq/WorkbenchSubQ', import.meta.url))
const placeholder = 'workbench-uses-macos-keychain'
export async function testDrawing(input: PictureRequest, planner = planArt) {
  const start = Date.now()
  const result: { tokens?: number; finish?: string; status?: number } = {}
  const send: typeof fetch = async (url, options) => {
    if (
      url !== 'https://api.subq.ai/v1/chat/completions' ||
      typeof options?.body !== 'string' ||
      options.method !== 'POST' ||
      options.redirect !== 'error'
    )
      throw Error('Unexpected drawing request.')
    const worker = spawn(helper, ['test'], {
      stdio: ['pipe', 'pipe', 'inherit'],
      signal: options.signal ?? undefined,
    })
    const chunks: Buffer[] = []
    const exit = new Promise<void>((resolve, reject) => {
      worker.once('error', reject)
      worker.once('close', (code) =>
        code === 0 ? resolve() : reject(Error('The build helper could not complete the request.')),
      )
    })
    worker.stdin.on('error', () => {})
    worker.stdout.on('data', (chunk) => chunks.push(chunk))
    worker.stdin.end(options.body)
    await exit
    const { status, tokens, finish, content } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    Object.assign(result, { status, tokens, finish })
    return new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { content } }] }), {
      status,
    })
  }
  try {
    const art = await planner(placeholder, models.subq[0], input, send)
    return { report: { ...result, ms: Date.now() - start, validated: art.layers.length }, art }
  } catch (e) {
    return {
      report: {
        ...result,
        ms: Date.now() - start,
        error: e instanceof Error && 'code' in e ? e.code : 'incomplete',
      },
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4 || process.argv[2] !== '--live')
    throw Error('Use --live and one public test prompt. This uses SubQ credits.')
  console.log((await testDrawing({ brief: process.argv[3] })).report)
}

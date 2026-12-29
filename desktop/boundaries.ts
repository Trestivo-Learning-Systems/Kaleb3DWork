import { kinds, type Question } from '../src/contracts'
export function validateQuestion(q: Question) {
  if (
    !q ||
    typeof q.prompt !== 'string' ||
    !q.prompt.trim() ||
    q.prompt.length > 1200 ||
    !['ask', 'design', 'research'].includes(q.mode) ||
    (q.nozzle !== undefined && (!Number.isFinite(q.nozzle) || q.nozzle < 0.1 || q.nozzle > 2)) ||
    !q.design ||
    !kinds.includes(q.design.kind) ||
    JSON.stringify(q).length > 20000
  )
    throw Error('Invalid question')
  if (
    q.history &&
    (!Array.isArray(q.history) ||
      q.history.length > 8 ||
      q.history.some(
        (t) => !['user', 'assistant'].includes(t.role) || typeof t.text !== 'string' || t.text.length > 600,
      ))
  )
    throw Error('Invalid conversation')
}
export function sourceURL(input: string) {
  const u = new URL(input)
  if (
    u.origin !== 'https://en.wikipedia.org' ||
    u.username ||
    u.password ||
    !u.pathname.startsWith('/wiki/') ||
    u.search ||
    u.hash ||
    u.href.length > 1800
  )
    throw Error('Unrecognized link')
  return u.href
}
export function fileStem(value: string) {
  const name = String(value)
    .replace(/[^a-z0-9 _-]/gi, '')
    .trim()
    .slice(0, 52)
  return !name || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? 'My design' : name
}
export function verifyExport(format: string, data: Uint8Array) {
  if (!(data instanceof Uint8Array) || data.length < 80 || data.length > 80_000_000)
    throw Error('Invalid model file.')
  const buf = Buffer.from(data)
  if (format === 'picture' && buf[0] === 255 && buf[1] === 216) return 'jpg'
  if ((format === '3mf' || format === 'flash') && buf.readUInt32LE() === 0x04034b50) return '3mf'
  if (format === 'stl' && buf.length >= 134 && 84 + buf.readUInt32LE(80) * 50 === buf.length) return 'stl'
  throw Error('File could not be verified.')
}

// Read just the selected model in memory. No entry names become filesystem paths.
export const maxFile = 64 * 1024 * 1024
const maxXML = 160 * 1024 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true })
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})
function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return ~c >>> 0
}
function invalid(): never {
  throw Error('This ZIP looks incomplete or damaged. Download it again or choose a model file.')
}
type Entry = { name: string; length: number; read: (limit: number) => Promise<Uint8Array> }
export function archive(bytes: Uint8Array): Entry[] {
  if (bytes.length > maxFile) throw Error('Choose a ZIP or 3MF under 64 MB.')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const u16 = (i: number) => v.getUint16(i, true),
    u32 = (i: number) => v.getUint32(i, true)
  let end = bytes.length - 22
  const stop = Math.max(0, end - 65535)
  while (end >= stop && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--
  if (end < stop || u32(end + 4) !== 0 || u16(end + 8) !== u16(end + 10)) invalid()
  const count = u16(end + 10)
  let pos = u32(end + 16)
  const start = pos
  if (count > 2048) throw Error('This archive has too many files. Open one model instead.')
  if (pos + u32(end + 12) !== end) invalid()
  const entries: Entry[] = [],
    seen = new Set<string>()
  for (let e = 0; e < count; e++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid()
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      crc = u32(pos + 16),
      packed = u32(pos + 20),
      length = u32(pos + 24)
    const n = u16(pos + 28),
      off = u32(pos + 42)
    const next = pos + 46 + n + u16(pos + 30) + u16(pos + 32)
    if (next > end || !n || n > 1024 || off + 30 > start || u16(pos + 34) !== 0) invalid()
    if (flags & 0x41)
      throw Error('This archive needs a password. Unzip it with a grown-up and pick the model.')
    const raw = bytes.subarray(pos + 46, pos + 46 + n)
    let name: string
    try {
      name = utf8.decode(raw)
    } catch {
      name = new TextDecoder('windows-1252').decode(raw)
    }
    name = name.replaceAll('\\', '/')
    if (
      /(^\/|^[a-z]:|[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|(?:^|\/)\.{1,2}(?:\/|$)|\/\/)/i.test(name) ||
      seen.has(name.toLowerCase())
    )
      throw Error('This ZIP has unsafe or duplicate file names. Pick a different copy.')
    seen.add(name.toLowerCase())
    if (u32(off) !== 0x04034b50 || u16(off + 8) !== method || u16(off + 6) !== flags || u16(off + 26) !== n)
      invalid()
    const dataStart = off + 30 + n + u16(off + 28)
    if (dataStart + packed > start || raw.some((x, i) => bytes[off + 30 + i] !== x)) invalid()
    pos = next
    if (name.endsWith('/') || /(^|\/)(__MACOSX\/|\._)/i.test(name)) continue
    entries.push({
      name,
      length,
      async read(limit) {
        if (length > limit)
          throw Error('This model is too big to open here. Try one smaller part from Flash Studio.')
        const chunk = bytes.subarray(dataStart, dataStart + packed)
        let output: Uint8Array
        if (method === 0) {
          if (packed !== length) invalid()
          output = chunk.slice()
        } else if (method === 8) {
          const reader = new Blob([chunk.slice()])
            .stream()
            .pipeThrough(new DecompressionStream('deflate-raw'))
            .getReader()
          output = new Uint8Array(length)
          let at = 0
          try {
            for (;;) {
              const { done, value } = await reader.read()
              if (done) break
              if (at + value.byteLength > length) {
                await reader.cancel()
                invalid()
              }
              output.set(value, at)
              at += value.byteLength
            }
          } catch {
            invalid()
          }
          if (at !== length) invalid()
        } else throw Error('This ZIP uses a different compression format. Extract the model first.')
        if (crc32(output) !== crc) invalid()
        return output
      },
    })
  }
  if (pos !== end) invalid()
  return entries
}
export async function projectFiles(entries: Entry[]) {
  const files: Record<string, Uint8Array> = Object.create(null)
  let remaining = maxXML
  for (const entry of entries) {
    if (
      !/^(?:3D\/.+\.model|Metadata\/(?:model_settings|project_settings)\.config|_rels\/\.rels)$/i.test(
        entry.name,
      )
    )
      continue
    const limit = /\.model$/i.test(entry.name) ? remaining : Math.min(remaining, 10 * 1024 * 1024)
    files[entry.name] = await entry.read(limit)
    remaining -= entry.length
  }
  return files
}

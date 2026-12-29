import { describe, expect, it, vi } from 'vitest'
import { sampleFile, findSample, adjustment, samples, tunePart, changedFit } from '../src/samples/library'
import { initialEdit } from '../src/remix/edits'
import type { ImportedObject } from '../src/remix/types'
import { checkSize, stock } from '../src/print/profiles'
import { gzipSync } from 'node:zlib'

function obj(sampleId: string, xyz: number[]): ImportedObject {
  return {
    sampleId,
    name: 'part',
    warnings: [],
    parts: [
      {
        name: 'part',
        color: '#666666',
        positions: new Float32Array(xyz),
        indices: new Uint32Array([0, 1, 2]),
      },
    ],
  }
}
describe('Workbench samples', () => {
  it('lists distinct packaged parts inside the AD5X print volume', () => {
    expect(new Set(samples.map((s) => s.id)).size).toEqual(samples.length)
    expect(samples.filter((s) => s.id.startsWith('arena-'))).toHaveLength(9)
    for (const s of samples) {
      expect(s.id).toMatch(/^[a-z0-9-]+$/)
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(s.note.trim()).not.toBe('')
      expect(checkSize(stock, s.dimensions).fits).toBe(true)
      expect(Math.max(...s.dimensions)).toBeLessThanOrEqual(210)
    }
  })
  it('keeps the guardian foot and the reference geometry unchanged', () => {
    const raw = obj('arena-mech', [1, 0, 0, 2, 3, 17, 4, 5, 37])
    expect(Array.from(tunePart(raw, 15).parts[0].positions)).toEqual([1, 0, 0, 2, 3, 17, 4, 5, 40])
    expect(raw.parts[0].positions[8]).toBe(37)
  })
  it('changes wall height while keeping the footprint fixed', () => {
    expect(
      Array.from(tunePart(obj('arena-kj', [1, 1, 0, 2, 3, 10, 4, 5, 30]), -10).parts[0].positions),
    ).toEqual([1, 1, 0, 2, 3, 9, 4, 5, 27])
  })
  it('keeps the socket and inner band at their original coordinates', () => {
    const ring = samples.find((s) => s.tuneRadius)!
    const [x, y] = ring.axis!
    const r = ring.tuneRadius!
    const part = obj(ring.id, [x, y, 0, x + r * 0.8, y, 1, x + r, y, 1])
    const tuned = tunePart(part, 15)
    expect(tuned.parts[0].positions.slice(0, 6)).toEqual(part.parts[0].positions.slice(0, 6))
    expect(tuned.parts[0].positions[6] - x).toBeCloseTo(r * 1.0225, 4)
  })
  it('rejects unsupported, non-integer and out-of-bounds changes', () => {
    for (const i of [16, -11, NaN, Infinity, 2.1]) expect(() => tunePart(obj('arena-mech', []), i)).toThrow()
    expect(adjustment(findSample('arena-bowl')!)).toBeUndefined()
    expect(() => tunePart(obj('arena-bowl', []), 15)).toThrow()
  })
  it('warns if a general edit could change a mechanical fit', () => {
    const edit = initialEdit(obj('arena-kj', [1, 1, 1]), [46, 35, 8])
    expect(changedFit({ ...edit, tune: 10 }, [46, 35, 8])).toBe(false)
    expect(changedFit({ ...edit, mirror: true }, [46, 35, 8])).toBe(true)
    expect(changedFit({ ...edit, size: 38 }, [46, 35, 8])).toBe(true)
  })
  it('rejects invalid sample requests before loading and rejects damaged bytes', async () => {
    const stub = vi.fn(async () => new Response(new Uint8Array(gzipSync('broken'))))
    vi.stubGlobal('fetch', stub)
    try {
      const signal = new AbortController().signal
      await expect(sampleFile({ ...samples[0], id: '../unexpected' }, signal)).rejects.toThrow()
      expect(stub).not.toHaveBeenCalled()
      await expect(sampleFile(samples[0], signal)).rejects.toThrow(/match the original/)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

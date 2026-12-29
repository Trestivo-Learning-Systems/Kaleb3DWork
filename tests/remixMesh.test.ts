import { describe, expect, it } from 'vitest'
import { export3mf, exportStl, validateModel } from '../src/geometry'
import { ad5xProject } from '../src/ad5x'
import * as THREE from 'three'
import { editMesh, originalSize } from '../src/remix/mesh'
import type { ImportedObject, MeshEdit } from '../src/remix/types'

function box(
  name = 'body',
  color = '#29a99b',
  size: [number, number, number] = [20, 20, 20],
): ImportedObject {
  const [x, y, z] = size
  const positions = new Float32Array([0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z])
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6,
    5,
  ])
  return { name, warnings: [], parts: [{ name: 'body', color, positions, indices }] }
}

function edit(object: ImportedObject, changes: Partial<MeshEdit> = {}): MeshEdit {
  return {
    name: 'Edited cube',
    size: 20,
    stretch: [1, 1, 1],
    turns: [0, 0, 0],
    mirror: false,
    colors: object.parts.map((part) => part.color),
    bottomCut: 0,
    base: 0,
    ...changes,
  }
}

function signedVolume(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const index = geometry.index!
  let volume = 0
  for (let i = 0; i < index.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(position, index.getX(i))
    const b = new THREE.Vector3().fromBufferAttribute(position, index.getX(i + 1))
    const c = new THREE.Vector3().fromBufferAttribute(position, index.getX(i + 2))
    volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6
  }
  return volume
}

describe('uploaded mesh editing', () => {
  it('reports original dimensions and applies turns, mirroring, scale, stretch, and color', async () => {
    const source = box('test', '#00ff00', [10, 20, 30])
    expect(originalSize(source)).toEqual([10, 20, 30])
    const model = await editMesh(
      source,
      edit(source, {
        size: 30,
        stretch: [2, 1, 0.5],
        turns: [1, 0, 0],
        mirror: true,
        colors: ['#0F0'],
      }),
    )
    expect(model.dimensions).toEqual([20, 30, 10])
    expect(model.parts[0].color).toBe('#00ff00')
    expect(model.design.kind).toBe('custom')
    expect(model.stlSolid).toBeDefined()
    expect(validateModel(model).valid).toBe(true)
    expect(exportStl(model).byteLength).toBeGreaterThan(84)
    expect(export3mf(model).byteLength).toBeGreaterThan(1000)
    expect(ad5xProject(model).byteLength).toBeGreaterThan(1000)
  })

  it('uses Manifold for bottom cut, rounded connected base, and a through-hole', async () => {
    const source = box()
    const model = await editMesh(
      source,
      edit(source, {
        bottomCut: 2,
        base: 2,
        hole: { diameter: 4, x: 0, y: 0 },
      }),
    )
    expect(model.parts).toHaveLength(2)
    expect(model.parts[1].name).toContain('display base')
    expect(model.dimensions[2]).toBeLessThan(20)
    expect(model.dimensions[2]).toBeGreaterThan(18)
    expect(model.stlSolid).toBeDefined()
    expect(model.parts.reduce((sum, part) => sum + signedVolume(part.geometry), 0)).toBeCloseTo(
      signedVolume(model.stlSolid!),
      3,
    )
    expect(validateModel(model).valid).toBe(true)
    expect(exportStl(model).byteLength).toBeGreaterThan(84)
    expect(export3mf(model).byteLength).toBeGreaterThan(1000)
  })

  it('preserves imported multi-color parts in the editable model', async () => {
    const a = box('two parts', '#ff0000').parts[0]
    const b = box('two parts', '#0000ff').parts[0]
    const second = {
      ...b,
      name: 'blue piece',
      color: '#0000ff',
      positions: b.positions.slice(),
      indices: b.indices.slice(),
    }
    const source: ImportedObject = {
      name: 'two colors',
      parts: [a, second],
      warnings: ['Original import note'],
    }
    const model = await editMesh(source, edit(source, { colors: ['#f00', '#00f'] }))
    expect(model.parts).toHaveLength(2)
    expect(model.parts.map((part) => part.color)).toEqual(['#ff0000', '#0000ff'])
    expect(model.warnings).toContain('Original import note')
    expect(model.warnings.some((warning) => warning.includes('separate shells'))).toBe(true)
  })

  it('rejects edits that collapse or exceed the finished size limit', async () => {
    const source = box()
    await expect(editMesh(source, edit(source, { bottomCut: 20 }))).rejects.toThrow(/bottom cut/i)
    await expect(editMesh(source, edit(source, { size: 30, stretch: [10, 10, 10] }))).rejects.toThrow(
      /210 mm limit/i,
    )
    await expect(editMesh(source, edit(source, { size: 0 }))).rejects.toThrow(/1 to 210 mm/i)
  })

  it('rejects holes outside the footprint and invalid source indices', async () => {
    const source = box()
    await expect(editMesh(source, edit(source, { hole: { diameter: 3, x: 30, y: 0 } }))).rejects.toThrow(
      /footprint/i,
    )
    await expect(editMesh(source, edit(source, { hole: { diameter: 0.05, x: 0, y: 0 } }))).rejects.toThrow(
      /0.1 to 210/i,
    )
    await expect(editMesh(source, edit(source, { hole: { diameter: 3, x: 106, y: 0 } }))).rejects.toThrow(
      /within 105 mm/i,
    )
    const broken = box()
    broken.parts[0].indices[0] = 999
    await expect(editMesh(broken, edit(broken))).rejects.toThrow(/out-of-range/i)
  })
})

import { BufferGeometry, BufferAttribute } from 'three'
import type { Model } from '../geometry'
import type { ImportedObject, MeshEdit, ModelFile } from './types'
import type { InputResult } from './readFile'
export type ReadJob = { kind: 'read'; file: ModelFile; trail: string[] }
export type EditJob = { kind: 'edit'; object: ImportedObject; edit?: MeshEdit }
export type WriteJob = {
  kind: 'write'
  model: PackedModel
  format: 'stl' | '3mf'
  single: boolean
  sampleMaterial?: import('../ad5x').TopMaterial
  printer: import('../print/profiles').Printer
}
export type FinJob = {
  kind: 'fins'
  solid: ReturnType<typeof packMesh> | 'coupon'
  pose: import('../print/fins').Pose
  printer: import('../print/profiles').Printer
}
export type FinResult = Omit<import('../print/fins').FinTrial, 'model'> & { model: PackedModel }
export type Job = ReadJob | EditJob | WriteJob | FinJob
export type Opened = { model: PackedModel; original: [number, number, number]; edit: MeshEdit }
export type Result<J extends Job> = J extends ReadJob
  ? InputResult
  : J extends EditJob
    ? Opened
    : J extends FinJob
      ? FinResult
      : Uint8Array
export function packMesh(g: BufferGeometry) {
  return {
    positions: g.getAttribute('position').array as Float32Array,
    indices: g.index!.array as Uint16Array | Uint32Array,
  }
}
export function unpackMesh(m: ReturnType<typeof packMesh>) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(m.positions, 3))
  g.setIndex(new BufferAttribute(m.indices, 1))
  return g
}
export function pack(model: Model) {
  return {
    ...model,
    parts: model.parts.map((p) => ({ ...p, geometry: packMesh(p.geometry) })),
    stlSolid: model.stlSolid ? packMesh(model.stlSolid) : undefined,
  }
}
type PackedModel = ReturnType<typeof pack>
export function unpack(model: PackedModel): Model {
  return {
    ...model,
    parts: model.parts.map((p) => ({ ...p, geometry: unpackMesh(p.geometry) })),
    stlSolid: model.stlSolid ? unpackMesh(model.stlSolid) : undefined,
  }
}

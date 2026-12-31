// World coordinates are in mm. Positive Z points up.
export type ImportedPart = {
  name: string
  color: string
  positions: Float32Array
  indices: Uint32Array
}
export type ImportedObject = {
  sampleId?: string
  name: string
  plate?: string
  parts: ImportedPart[]
  warnings: string[]
}
export type MeshEdit = {
  tune?: number
  name: string
  size: number
  stretch: [number, number, number]
  turns: [number, number, number]
  mirror: boolean
  colors: string[]
  bottomCut: number
  base: number
  hole?: { diameter: number; x: number; y: number }
  /** Parametric, face-aligned features in finished-model millimetres. */
  features?: PrecisionFeature[]
}
export type PrecisionFeature = {
  id: string
  name: string
  operation: 'add' | 'cut'
  shape: 'cylinder' | 'rounded-box' | 'lettering' | 'stamp'
  x: number
  y: number
  z: number
  width: number
  depth: number
  height: number
  radius: number
  target: number
  text?: string
  mask?: string
  /** Unit direction out of the selected surface. Omitted on vertical legacy tools. */
  normal?: [number, number, number]
  angle?: number
  color?: string
}

export type ModelFile = { name: string; data: Uint8Array }
export type RemixRequest = {
  nozzle?: number
  brief: string
  dimensions: [number, number, number]
  colors: string[]
  sheet: string
  current: Pick<MeshEdit, 'size' | 'stretch' | 'mirror' | 'bottomCut' | 'base' | 'hole'>
}
export type RemixPlan = {
  note: string
  change: Partial<Pick<MeshEdit, 'size' | 'stretch' | 'mirror' | 'bottomCut' | 'base'>> & {
    turn?: 'x' | 'y' | 'z'
    color?: string
    hole?: MeshEdit['hole'] | null
  }
}

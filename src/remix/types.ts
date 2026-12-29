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

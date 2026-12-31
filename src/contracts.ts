export const kinds = ['robot', 'rocket', 'tag', 'top', 'vase', 'tray', 'custom', 'tile'] as const
export type Kind = (typeof kinds)[number]
// millimetres. X right, Y away, Z up. Front view looks toward +Y. Centered at XY origin, base Z=0.
export type Primitive = {
  shape: 'box' | 'sphere' | 'cylinder' | 'cone'
  size: [number, number, number]
  center: [number, number, number]
  color: 0 | 1 | 2 | 3
}
export type XYZ = [number, number, number]
export type SculptBase = {
  label: string
  color: 0 | 1 | 2 | 3
  mirrorX?: boolean
  cut?: boolean
}
export type SculptForm = SculptBase &
  (
    | { shape: 'ball' | 'box' | 'cylinder'; center: XYZ; size: XYZ; rotation?: XYZ; round?: number }
    | { shape: 'tube'; path: [number, number, number, number][] }
    | { shape: 'loft'; sections: [number, number, number, number, number][] }
  )
export type Sculpt = { forms: SculptForm[]; palette: [string, string, string, string] }
export type Design = {
  sculpt?: Sculpt
  smoothCurves?: boolean
  // Locally fitted displacement field, only for its matching editable geometry.
  photoFit?: import('./geometry/photoLattice').PhotoFit
  // Local correction in quarter turns around the vertical axis.
  heading?: 0 | 1 | 2 | 3
  kind: Kind
  name: string
  size: number
  color: string
  accent: string
  text?: string
  detail?: number
  parts?: Primitive[]
}
// size = longest overall dimension mm. color/accent #rrggbb. detail 0..100 recipe-specific slider.
export type Provider = 'subq' | 'openai' | 'gemini' | 'claude'
export type Source = { title: string; snippet: string; url: string }
export type Question = {
  nozzle?: number
  prompt: string
  design: Design
  mode: 'design' | 'ask' | 'research'
  history?: { role: 'user' | 'assistant'; text: string }[]
}
export type Answer = {
  localEdit?: boolean
  failedProvider?: Provider
  message: string
  design?: Design
  sources?: Source[]
  origin: 'offline' | 'web' | Provider
}
export type FlashInfo = { installed: boolean; path?: string }
export type GuideTab = 'printers' | 'spools' | 'trouble' | 'flash'
export type GuideProps = {
  sampleMaterial?: import('./ad5x').TopMaterial
  onScreen: () => void
  canLaunch: boolean
  tab: GuideTab
  onTab: (tab: GuideTab) => void
  onClose: () => void
  onLaunch: (single: boolean, format: 'flash' | '3mf') => Promise<boolean>
  colors: string[]
  onPin: (pin: boolean) => void
  pinned: boolean
  design: Design
  dimensions: number[]
  flash: FlashInfo
  onBrowse: () => Promise<void>
  onAsk: (prompt: string) => void
}

export type Preferences = {
  recovered?: boolean
  provider: Provider
  model: string
  connected: Provider[]
  temporary?: Provider[]
  flash: FlashInfo
  offline: boolean
}
export type PreferenceChange = {
  provider: Provider
  model: string
  key?: string
  remove?: boolean
  sessionOnly?: boolean
  offline: boolean
}
export type Capture = { image: string; id: string }
export type SpinReview = { first: string; other: string; sheet: string; angle: number; number: number }
export type UpdateInfo = {
  version: string
  next?: string
  bytes?: number
  percent?: number
  supported: boolean
  machine: boolean
  stage:
    | 'idle'
    | 'checking'
    | 'current'
    | 'available'
    | 'downloading'
    | 'preserving'
    | 'ready'
    | 'installing'
    | 'downloadFailed'
    | 'checkFailed'
    | 'assetsFailed'
    | 'full'
}
export interface Studio {
  appUpdate: (cmd: 'status' | 'check' | 'download' | 'cancel' | 'install') => Promise<UpdateInfo>
  remixPlan: (request: import('./remix/types').RemixRequest) => Promise<import('./remix/types').RemixPlan>
  modelFolders: () => Promise<{ id: string; label: string }[]>
  pickModel: (folderId: string) => Promise<{ name: string; data: Uint8Array } | null>
  inspectSpin: (request: SpinReview) => Promise<string>
  pictureThreads: () => Promise<number>
  runtimeReady: () => Promise<boolean>
  openRuntimeHelp: () => Promise<void>
  direct: (request: { brief: string; image?: string }) => Promise<string>
  renderPhoto: (
    request: import('./picture/types').LocalRequest,
  ) => Promise<import('./picture/types').LocalResult>
  cancelRender: () => Promise<void>
  cancelArt: () => Promise<void>
  cancelBuddy: () => Promise<void>
  watchLesson: (id: string) => Promise<void>
  onClosing: (ready: () => Promise<void>) => void
  art: (request: import('./picture/types').PictureRequest) => Promise<import('./picture/types').Art>
  refine: (
    request: SculptRequest | StudioEditRequest,
  ) => Promise<{ design: Design; observation: string; change: string }>
  sculpt: (request: SculptRequest) => Promise<SculptReply>
  settings: () => Promise<Preferences>
  update: (change: PreferenceChange) => Promise<Preferences>
  ask: (question: Question, reference?: string) => Promise<Answer>
  photo: (brief: string) => Promise<string>
  review: (image: string, description: string) => Promise<string>
  capture: () => Promise<Capture>
  guide: (id: string, question: string) => Promise<string>
  browse: () => Promise<FlashInfo>
  pin: (active: boolean) => Promise<void>
  deliver: (
    name: string,
    format: '3mf' | 'stl' | 'flash' | 'picture',
    data: Uint8Array,
    copyOnly?: boolean,
  ) => Promise<boolean>
  source: (url: string) => Promise<void>
}
declare global {
  interface Window {
    studio: Studio
  }
}

export const minimumSize: Record<Kind, number> = {
  robot: 80,
  rocket: 45,
  tag: 70,
  top: 45,
  vase: 70,
  tray: 45,
  custom: 20,
  tile: 45,
}

export type SculptRequest = {
  nozzle?: number
  front: string
  side?: string
  brief: string
  size: number
  current?: Design
  sheet?: string
  issue?: string
  view: 'front' | 'angle'
}
export type SculptReply = { design: Design; message: string }

export type StudioEditRequest = Omit<SculptRequest, 'front' | 'side'> & {
  intent: 'edit'
  sheet: string
  current: Design
  front?: never
  side?: never
}

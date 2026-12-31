import { placeDetail, resizeDetail } from './placement'
import { StampPad } from './StampPad'
import { exampleStamp } from '../geometry/stamp'
import { nozzleAdvice } from '../print/nozzle'
import { Samples, Tuning } from '../samples/Samples'
import { findSample, sampleFile, sampleObject, type Sample } from '../samples/library'
import { PrinterFit, usePrinter } from '../print/Printers'
import { isStock } from '../print/profiles'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  ArrowLeft,
  Box,
  Check,
  ChevronRight,
  Download,
  FileArchive,
  FolderOpen,
  LoaderCircle,
  Redo2,
  Save,
  ScanEye,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { Preferences } from '../contracts'
import { enabled, message } from '../Dialogs'
import type { Model } from '../geometry'
import { FinButton } from '../print/FinLab'
import { Viewer, views } from '../Viewer'
import { initialEdit, mm, proposedEdit, type SavedRemix } from './edits'
import { deleteCopy, loadCopy, saveCopy, listCopies, type Listing } from './library'
import { processJob, sendCopy } from './client'
import { unpack, unpackMesh } from './transport'
import type { InputResult } from './readFile'
import type { ImportedObject, MeshEdit, ModelFile, PrecisionFeature, RemixPlan } from './types'
import './remix.css'

export type RemixSession = SavedRemix & { model: Model; history: MeshEdit[]; redo: MeshEdit[] }
type Props = {
  session?: RemixSession
  update: (s: RemixSession) => void
  prefs: Preferences
  settings: () => void
  guide: () => void
  showCopies: boolean
  showSamples: boolean
}
type Selection = { file: ModelFile; result: InputResult }
const axes = ['X', 'Y', 'Z'] as const
const editTabs = ['Shape', 'Details', 'AI helper'] as const
function describe(change: RemixPlan['change']) {
  return Object.entries(change)
    .map(([key, v]) => {
      if (key === 'hole' && (v === null || (typeof v === 'object' && !Array.isArray(v))))
        return v ? 'Hole ' + v.diameter + ' mm at (' + v.x + ', ' + v.y + ')' : 'Remove hole'
      if (key === 'turn' && typeof v === 'string') return 'Turn ' + v.toUpperCase() + ' 90°'
      if (key === 'color') return 'All parts ' + v
      if (key === 'mirror') return v ? 'Mirror left to right' : 'Turn off mirror'
      if (key === 'stretch' && Array.isArray(v)) return 'Stretch ' + v.join(' × ')
      return ({ size: 'Longest side', bottomCut: 'Bottom cut', base: 'Base' }[key] || key) + ' ' + v + ' mm'
    })
    .join(' · ')
}
function NumberBox({
  label,
  value,
  set,
  step = 0.1,
  min = 0,
  max = 210,
}: {
  label: string
  value: number
  set: (n: number) => void
  step?: number
  min?: number
  max?: number
}) {
  return (
    <label className="rxNumber">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(value) ? +value.toFixed(5) : ''}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  )
}
export function RemixStudio({ session: s, update, prefs, settings, guide, showCopies, showSamples }: Props) {
  const [gallery, showGallery] = useState(showSamples)
  const { printer, damaged } = usePrinter()
  const [picker, choose] = useState(!s || showCopies || showSamples),
    [selection, select] = useState<Selection>()
  const [folders, setFolders] = useState([{ id: 'browse', label: 'Browse any folder…' }])
  const [copies, setCopies] = useState<Listing[]>([]),
    [remove, confirmRemove] = useState('')
  const [busy, work] = useState(''),
    [error, fail] = useState(''),
    [status, say] = useState('')
  const [draft, setDraft] = useState(s?.edit),
    [tab, viewTab] = useState<(typeof editTabs)[number]>('Shape')
  const [sheet, setSheet] = useState(''),
    [review, setReview] = useState(false)
  const [brief, write] = useState(''),
    [plan, suggest] = useState<RemixPlan>()
  const [featureDraft, setFeatureDraft] = useState<PrecisionFeature>()
  const [guideTool, setGuideTool] = useState<{
    feature: PrecisionFeature
    geometry: THREE.BufferGeometry
    cutting: boolean
  }>()
  const [toolError, setToolError] = useState('')
  useEffect(() => {
    setGuideTool(undefined)
    setToolError('')
    if (!featureDraft) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const data = await processJob({ kind: 'tool', feature: featureDraft }, controller.signal)
        if (!controller.signal.aborted)
          setGuideTool({
            feature: featureDraft,
            geometry: unpackMesh(data),
            cutting: featureDraft.operation === 'cut',
          })
      } catch {
        if (!controller.signal.aborted) setToolError('Check the detail and its size')
      }
    }, 110)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [featureDraft])
  const abort = useRef<AbortController | null>(null)
  const featureEditorRef = useRef<HTMLDivElement | null>(null)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    window.studio
      .modelFolders()
      .then(setFolders)
      .catch(() => {})
    return () => {
      active.current = false
      abort.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (picker)
      listCopies()
        .then(setCopies)
        .catch(() => fail('I could not open your saved copies. You can still open a file.'))
  }, [picker])
  useEffect(() => {
    if (!featureDraft) return
    clear()
    const frame = requestAnimationFrame(() => {
      const editor = featureEditorRef.current
      editor?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      editor?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [featureDraft?.id])
  function clear() {
    fail('')
    say('')
  }
  async function run(label: string, fn: (signal: AbortSignal) => Promise<void>) {
    if (abort.current) return
    clear()
    work(label)
    const controller = (abort.current = new AbortController())
    try {
      await fn(controller.signal)
    } catch (e) {
      if (active.current) fail(message(e).slice(0, 360))
    } finally {
      work('')
      abort.current = null
    }
  }
  function returnToEdit(next: RemixSession) {
    update(next)
    setDraft(next.edit)
    setFeatureDraft(undefined)
    choose(false)
    setSheet('')
    setReview(false)
    suggest(undefined)
  }
  async function start(source: string, object: ImportedObject, signal: AbortSignal, edit?: MeshEdit) {
    const result = await processJob({ kind: 'edit', object, edit }, signal)
    if (!active.current) return
    returnToEdit({ ...result, source, object, model: unpack(result.model), history: [], redo: [] })
    viewTab('Shape')
    write('')
  }
  async function read(file: ModelFile, signal: AbortSignal, trail: string[] = []) {
    const result = await processJob({ kind: 'read', file, trail }, signal)
    select({ file, result })
    if ('objects' in result && result.objects.length === 1) {
      await start(file.name, result.objects[0], signal)
      if (!result.trail.length) select(undefined)
    }
  }
  function pickSample(item: Sample) {
    void run('Building your sample…', async (signal) => {
      const file = await sampleFile(item, signal)
      const result = await processJob({ kind: 'read', file, trail: [] }, signal)
      if (!('objects' in result) || result.objects.length !== 1) throw Error('I couldn’t open this sample.')
      await start(item.family, sampleObject(item, result.objects[0]), signal)
      select(undefined)
      showGallery(false)
    })
  }
  const dirty = !!featureDraft || JSON.stringify(draft) !== JSON.stringify(s?.edit)
  function change(delta: Partial<MeshEdit>) {
    clear()
    suggest(undefined)
    setDraft((old) => old && { ...old, ...delta })
  }
  function apply(edit: MeshEdit, action: 'edit' | 'undo' | 'redo' = 'edit') {
    if (!s) return
    void run('Building your preview…', async (signal) => {
      const r = await processJob({ kind: 'edit', object: s.object, edit }, signal)
      if (!active.current) return
      const next = {
        ...s,
        edit: r.edit,
        model: unpack(r.model),
        history: action === 'undo' ? s.history.slice(0, -1) : [...s.history.slice(-23), s.edit],
        redo: action === 'undo' ? [...s.redo, s.edit] : action === 'redo' ? s.redo.slice(0, -1) : [],
      }
      returnToEdit(next)
      await saveCopy(next, mm(next.model.dimensions), true)
      say('Preview updated. Last edit saved on this PC.')
    })
  }
  function showViews() {
    if (!s) return
    try {
      const jpg = sheet || views(s.model)
      setSheet(jpg)
      return jpg
    } catch {
      fail('I could not draw all six views. Check graphics support on this PC.')
    }
  }
  function inspect() {
    if (!s) return
    void run('Asking SubQ to look at the six views…', async (signal) => {
      const jpg = showViews()
      if (!jpg) return
      const { size, stretch, mirror, bottomCut, base, hole } = s.edit
      const result = await window.studio.remixPlan({
        brief,
        sheet: jpg,
        nozzle: printer.nozzle,
        dimensions: s.model.dimensions,
        colors: [...new Set(s.model.parts.map((p) => p.color))],
        current: { size, stretch, mirror, bottomCut, base, hole },
      })
      if (!signal.aborted) suggest(result)
    })
  }
  function goPicker() {
    clear()
    choose(true)
    confirmRemove('')
    setReview(false)
  }
  const notice = error ? (
    <p className="rxError" role="alert">
      {error}
    </p>
  ) : status ? (
    <p className="rxSuccess" role="status">
      <Check />
      {status}
    </p>
  ) : null
  const result = selection?.result
  const controls = (
    <div className="rxBusy" role="status">
      <LoaderCircle className="spin" />
      {busy}
      {busy && !busy.startsWith('Saving') && (
        <button className="secondary" onClick={() => abort.current?.abort()}>
          Cancel
        </button>
      )}
    </div>
  )
  if (gallery)
    return busy ? (
      controls
    ) : (
      <>
        {notice}
        <Samples
          pick={pickSample}
          current={findSample(s?.object.sampleId)}
          back={() => {
            clear()
            showGallery(false)
            goPicker()
          }}
        />
      </>
    )
  if (picker || !s || !draft)
    return (
      <section className="rxPicker">
        <h2>
          <FolderOpen /> Open a model
        </h2>
        <p>Find a download from Flash Studio or choose a model on this PC. You’ll edit a copy.</p>
        {busy ? (
          controls
        ) : (
          <>
            {s && (
              <button
                className="rxBack"
                onClick={() => {
                  clear()
                  choose(false)
                }}
              >
                <ArrowLeft />
                Back to {s.edit.name}
              </button>
            )}
            {notice}
            {selection && result ? (
              <div className="rxSelect">
                <button
                  className="rxBack"
                  onClick={() => {
                    clear()
                    select(undefined)
                  }}
                >
                  <ArrowLeft />
                  Choose another file
                </button>
                <p className="rxPath">{[selection.file.name, ...result.trail].join('  ›  ')}</p>
                {result.trail.length > 0 && (
                  <button
                    className="rxBack"
                    onClick={() => void run('Opening ZIP…', (signal) => read(selection.file, signal))}
                  >
                    Back to ZIP
                  </button>
                )}
                <h3>{'choices' in result ? 'Choose a file inside the ZIP' : 'Choose a model to edit'}</h3>
                <div className="rxList">
                  {'choices' in result
                    ? result.choices.map((name) => (
                        <button
                          key={name}
                          onClick={() =>
                            void run('Reading model…', (signal) =>
                              read(selection.file, signal, [...result.trail, name]),
                            )
                          }
                        >
                          <FileArchive />
                          <span>{name}</span>
                          <ChevronRight />
                        </button>
                      ))
                    : result.objects.map((obj, i) => (
                        <button
                          key={i}
                          onClick={() =>
                            void run('Opening a copy…', (signal) => start(selection.file.name, obj, signal))
                          }
                        >
                          <Box />
                          <span>
                            {i + 1}. {obj.name}
                            <small>
                              {[
                                obj.plate,
                                obj.parts.length + ' color ' + (obj.parts.length === 1 ? 'group' : 'groups'),
                                obj.parts.reduce((n, p) => n + p.indices.length / 3, 0).toLocaleString() +
                                  ' triangles',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </small>
                          </span>
                          <ChevronRight />
                        </button>
                      ))}
                </div>
              </div>
            ) : (
              <>
                <div
                  className="rxDrop"
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'copy'
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    const file = e.dataTransfer.files[0]
                    if (!file || e.dataTransfer.files.length !== 1 || file.size > 64 * 1024 * 1024) {
                      fail('Drop one model or ZIP up to 64 MB.')
                      return
                    }
                    void run('Reading your file…', async (signal) =>
                      read({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }, signal),
                    )
                  }}
                >
                  <FileArchive />
                  <h3>Drop a model or ZIP here</h3>
                  <p>3MF, STL, OBJ or ZIP · Up to 64 MB</p>
                  <div className="rxRow">
                    {folders.map((f) => (
                      <button
                        key={f.id}
                        className={f.id === 'downloads' ? 'primary' : 'secondary'}
                        onClick={() =>
                          void run('Choosing a file…', async (signal) => {
                            const file = await window.studio.pickModel(f.id)
                            if (file && active.current) await read(file, signal)
                          })
                        }
                      >
                        {f.id === 'downloads' ? <Download /> : <FolderOpen />}
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  className="sampleLink"
                  onClick={() => {
                    clear()
                    showGallery(true)
                  }}
                >
                  Tops &amp; arena <ChevronRight />
                </button>
                <p className="rxTip">
                  <b>From the marketplace?</b> Download the original model or project in Flash Studio. Look in
                  Downloads or your Archives folder. You can leave ZIPs packed. A sliced print file only tells
                  the printer how to move.
                </p>
                <h3>My model copies</h3>
                {copies.length === 0 ? (
                  <p>Choose Save copy after editing to keep your work here.</p>
                ) : (
                  <div className="rxList">
                    {copies.map((c) => (
                      <div key={c.id}>
                        <button
                          onClick={() =>
                            void run('Opening your copy…', async (signal) => {
                              const item = await loadCopy(c.id)
                              if (!item) throw Error('Could not find that copy.')
                              select(undefined)
                              await start(item.source, item.object, signal, item.edit)
                            })
                          }
                        >
                          <Box />
                          <span>
                            {c.name}
                            <small>
                              {c.size} · {new Date(c.time).toLocaleString()}
                            </small>
                          </span>
                          <ChevronRight />
                        </button>
                        <button
                          className="rxDelete"
                          aria-label={'Delete ' + c.name}
                          onClick={() =>
                            remove === c.id
                              ? void run('Deleting copy…', async () => {
                                  await deleteCopy(c.id)
                                  setCopies(await listCopies())
                                  confirmRemove('')
                                })
                              : confirmRemove(c.id)
                          }
                        >
                          {remove === c.id ? 'Delete copy?' : <Trash2 />}
                        </button>
                        {remove === c.id && <button onClick={() => confirmRemove('')}>Keep</button>}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    )
  if (!draft) return null
  const currentDraft: MeshEdit = draft
  const { model, edit, object, original } = s
  const sample = findSample(object.sampleId)
  const hole = draft.hole
  const mainTarget = model.parts.reduce((best, part, index) => {
    if (part.featureTarget !== undefined) return best
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
    const bounds = part.geometry.boundingBox
    const bestGeometry = model.parts[best].geometry
    if (!bestGeometry.boundingBox) bestGeometry.computeBoundingBox()
    const bestSize = bestGeometry.boundingBox?.getSize(new THREE.Vector3())
    const size = bounds?.getSize(new THREE.Vector3())
    const volume = size ? size.x * size.y * size.z : 0
    return volume > (bestSize ? bestSize.x * bestSize.y * bestSize.z : -1) ? index : best
  }, 0)
  // Quarter turns only permute the extents. Do not rescan millions of vertices
  // on the UI thread when a child types a letter or adjusts a number.
  const sourceDimensions = new THREE.Vector3(...original)
  if (currentDraft.turns[0] % 2)
    [sourceDimensions.y, sourceDimensions.z] = [sourceDimensions.z, sourceDimensions.y]
  if (currentDraft.turns[1] % 2)
    [sourceDimensions.x, sourceDimensions.z] = [sourceDimensions.z, sourceDimensions.x]
  if (currentDraft.turns[2] % 2)
    [sourceDimensions.x, sourceDimensions.y] = [sourceDimensions.y, sourceDimensions.x]
  const sourceScale = currentDraft.size / Math.max(...original)
  const palette = [...new Set(model.parts.map((part) => part.color))]
  function sourceTopZ() {
    return Math.max(
      0,
      sourceDimensions.z * sourceScale * currentDraft.stretch[2] -
        currentDraft.bottomCut +
        currentDraft.base -
        (currentDraft.base > 0 ? Math.min(0.4, currentDraft.base * 0.45) : 0),
    )
  }
  function addFeature() {
    const id = `feature-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const top = mainTarget >= object.parts.length ? currentDraft.base : sourceTopZ()
    setFeatureDraft({
      id,
      name: `Detail ${(currentDraft.features?.length || 0) + 1}`,
      operation: 'add',
      shape: 'cylinder',
      x: 0,
      y: 0,
      z: Math.max(0, top - 1.5),
      width: 4,
      depth: 4,
      height: 2,
      radius: 0.5,
      target: mainTarget,
      angle: 0,
    })
  }
  function startPreset(preset: 'boss' | 'bore' | 'slot' | 'letters' | 'stamp') {
    const id = `feature-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const top = mainTarget >= object.parts.length ? currentDraft.base : sourceTopZ()
    const letterWidth = Math.min(32, sourceDimensions.x * sourceScale * currentDraft.stretch[0] * 0.8)
    const letterDepth = Math.min(8, sourceDimensions.y * sourceScale * currentDraft.stretch[1] * 0.8)
    const common = { id, x: 0, y: 0, z: Math.max(0, top - 0.8), target: mainTarget, angle: 0 }
    const boreHeight = Math.min(210, model.dimensions[2] + 1)
    const stampSize = Math.min(
      24,
      letterWidth,
      sourceDimensions.y * sourceScale * currentDraft.stretch[1] * 0.8,
    )
    const feature: PrecisionFeature =
      preset === 'stamp'
        ? {
            ...common,
            name: 'Stamp',
            shape: 'stamp',
            operation: 'add',
            mask: exampleStamp('Paw'),
            width: stampSize,
            depth: stampSize,
            height: 2,
            radius: 0,
          }
        : preset === 'boss'
          ? {
              ...common,
              name: 'Raised boss',
              operation: 'add',
              shape: 'cylinder',
              width: 4,
              depth: 4,
              height: 2,
              radius: 0.5,
            }
          : preset === 'bore'
            ? {
                ...common,
                name: 'Through bore',
                operation: 'cut',
                shape: 'cylinder',
                z: model.dimensions[2] < 210 ? -0.5 : 0,
                width: 4,
                depth: 4,
                height: boreHeight,
                radius: 0.5,
              }
            : preset === 'slot'
              ? {
                  ...common,
                  name: 'Slot',
                  operation: 'cut',
                  shape: 'rounded-box',
                  width: 12,
                  depth: 3,
                  height: 3,
                  radius: 1,
                }
              : {
                  ...common,
                  name: 'Letters',
                  operation: 'add',
                  shape: 'lettering',
                  text: 'K3D',
                  width: letterWidth,
                  depth: letterDepth,
                  height: 1.5,
                  radius: 0.5,
                }
    setFeatureDraft(feature)
  }
  function putFeature(feature: PrecisionFeature) {
    if (feature.shape !== 'rounded-box') feature = { ...feature, radius: 0 }
    const features = [...(currentDraft.features || [])]
    const index = features.findIndex((f) => f.id === feature.id)
    if (index < 0) features.push(feature)
    else features[index] = feature
    apply({ ...currentDraft, features })
  }
  function duplicateFeature(feature: PrecisionFeature) {
    // A duplicate starts as a movable preview. The first location may be off the edge.
    const copy = {
      ...feature,
      id: `feature-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${feature.name} copy`.slice(0, 48),
      x: feature.normal ? feature.x : +(feature.x + feature.width + 1).toFixed(2),
    }
    setFeatureDraft(copy)
  }
  const exportCopy = (format: 'stl' | '3mf') =>
    void run('Preparing a ' + format.toUpperCase() + ' copy…', async (signal) => {
      if (await sendCopy(model, format, printer, false, signal, sample?.material))
        say(
          format.toUpperCase() +
            (sample ? ' copy saved. Your sample is unchanged.' : ' copy saved. Your download is unchanged.'),
        )
    })
  return (
    <section className="rxEditor">
      <div className="rxHead">
        {sample && (
          <button
            className="secondary"
            disabled={!!busy || dirty}
            onClick={() => {
              clear()
              showGallery(true)
            }}
          >
            Samples
          </button>
        )}
        <button className="secondary" disabled={!!busy} onClick={goPicker}>
          <FolderOpen />
          Files
        </button>
        <div>
          <h2>{edit.name}</h2>
          <small title={s.source}>
            {s.source} · Original {mm(original)}
          </small>
        </div>
        <button
          className="round"
          aria-label="Undo model edit"
          title="Undo"
          disabled={!!busy || (!dirty && !s.history.length)}
          onClick={() => {
            if (dirty) {
              setFeatureDraft(undefined)
              setDraft(edit)
              clear()
            } else apply(s.history.at(-1)!, 'undo')
          }}
        >
          <Undo2 />
        </button>
        <button
          className="round"
          aria-label="Redo model edit"
          title="Redo"
          disabled={!!busy || dirty || !s.redo.length}
          onClick={() => apply(s.redo.at(-1)!, 'redo')}
        >
          <Redo2 />
        </button>
        <button
          className="secondary"
          disabled={!!busy || dirty}
          onClick={() =>
            void run('Saving your copy…', async () => {
              await saveCopy(s, mm(model.dimensions))
              say('Saved in My builds → My model copies.')
            })
          }
        >
          <Save />
          Save copy
        </button>
      </div>
      <div className="rxBody">
        <div className={'rxPreview' + (review ? ' rxReview' : '')}>
          {review ? (
            <img alt="Six views of your edited mesh" src={sheet} />
          ) : (
            <Viewer
              model={model}
              inspect
              placement={featureDraft && guideTool?.feature === featureDraft ? guideTool : undefined}
              pickPoint={
                featureDraft
                  ? (point, partIndex, normal) =>
                      setFeatureDraft((feature) =>
                        feature
                          ? placeDetail(
                              feature,
                              point,
                              normal,
                              model.parts[partIndex]?.featureTarget ?? partIndex,
                            )
                          : feature,
                      )
                  : undefined
              }
            />
          )}
          <div className="rxSize">
            {featureDraft && !review ? (
              <span className={'rxToolStatus ' + featureDraft.operation}>
                {toolError ||
                  (guideTool?.feature !== featureDraft
                    ? 'Placing detail…'
                    : (featureDraft.operation === 'cut' ? 'Orange cuts in' : 'Blue sticks out') +
                      ' · Click a face to place')}
              </span>
            ) : (
              mm(model.dimensions)
            )}
          </div>
        </div>
        <div className="rxSide">
          {review ? (
            <div className="rxScroll">
              <h3>Check all six views</h3>
              <PrinterFit dimensions={model.dimensions} />
              <p>
                <strong>{printer.nozzle} mm nozzle</strong> · {nozzleAdvice(printer.nozzle)}
              </p>
              <p>
                Is the bottom flat? Check the size, holes and moving gaps. Look for thin parts that might
                snap.
              </p>
              <p>
                <b>
                  {palette.length} {palette.length === 1 ? 'color' : 'colors'} · {printer.name}
                </b>
                <br />
                {isStock(printer)
                  ? sample
                    ? 'AD5X · ' +
                      sample.material +
                      ' · 4 walls · 40% gyroid. Match your actual spool and inspect the supports in Flash Studio.'
                    : 'The new project uses fresh PLA settings. Check supports and spools in Flash Studio.'
                  : 'Choose your printer, nozzle, supports and spool colors in the slicer.'}
              </p>
              <FinButton model={model} disabled={!!busy || dirty} />
              {model.warnings.map((w, i) => (
                <p className="rxWarning" key={i}>
                  {w}
                </p>
              ))}
              <button
                className="secondary"
                onClick={() => {
                  clear()
                  setReview(false)
                }}
              >
                <ArrowLeft />
                Keep editing
              </button>
            </div>
          ) : (
            <>
              <div className="rxTabs">
                {editTabs.map((t) => (
                  <button key={t} aria-pressed={tab === t} onClick={() => viewTab(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <fieldset className="rxScroll" disabled={!!busy}>
                {tab === 'Shape' ? (
                  <>
                    {sample && (
                      <Tuning
                        item={sample}
                        draft={draft}
                        original={original}
                        change={change}
                        ask={(question) => {
                          write(question)
                          suggest(undefined)
                          viewTab('AI helper')
                        }}
                      />
                    )}
                    <label>
                      My model name
                      <input
                        className="rxInput"
                        maxLength={80}
                        value={draft.name}
                        onChange={(e) => change({ name: e.target.value })}
                      />
                    </label>
                    <NumberBox
                      label={draft.tune ? 'Starting size (mm)' : 'Longest side (mm)'}
                      value={draft.size}
                      min={1}
                      set={(size) => change({ size })}
                    />
                    <button
                      className="secondary"
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        viewTab('Details')
                        addFeature()
                      }}
                    >
                      Add precision detail
                    </button>
                    <input
                      aria-label="Size slider"
                      type="range"
                      min="1"
                      max="210"
                      value={draft.size || 1}
                      onChange={(e) => change({ size: +e.target.value })}
                    />
                    <h4>Turn a quarter turn</h4>
                    <div className="rxRow">
                      {axes.map((a, i) => (
                        <button
                          key={a}
                          className="secondary"
                          onClick={() =>
                            change(proposedEdit(draft, { turn: a.toLowerCase() as 'x' | 'y' | 'z' }))
                          }
                        >
                          {a} · {90 * draft.turns[i]}°
                        </button>
                      ))}
                    </div>
                    <label className="rxCheck">
                      <input
                        type="checkbox"
                        checked={draft.mirror}
                        onChange={(e) => change({ mirror: e.target.checked })}
                      />
                      Mirror left to right
                    </label>
                    <h4>Pick colors · Up to four</h4>
                    {draft.colors.map((c, i) => (
                      <label className="rxColor" key={i}>
                        <input
                          type="color"
                          aria-label={'Color ' + (i + 1)}
                          value={c}
                          onChange={(e) =>
                            change({ colors: draft.colors.map((old, n) => (n === i ? e.target.value : old)) })
                          }
                        />
                        <span>
                          {i + 1}. {object.parts[i].name}
                        </span>
                      </label>
                    ))}
                    {(draft.colors.length > 1 ||
                      draft.features?.some((f) => f.operation === 'add' && f.color)) && (
                      <button
                        className="rxBack"
                        onClick={() =>
                          change({
                            colors: draft.colors.map(() => draft.colors[0]),
                            features: draft.features?.map((f) => ({ ...f, color: undefined })),
                          })
                        }
                      >
                        Use the first color for all
                      </button>
                    )}
                    <button
                      className="rxReset"
                      onClick={() => {
                        clear()
                        setDraft(initialEdit(object, original))
                        suggest(undefined)
                      }}
                    >
                      Reset to starting shape
                    </button>
                  </>
                ) : tab === 'Details' ? (
                  <>
                    <h4>Stretch each direction</h4>
                    <p>1 keeps the size. 2 makes it twice as big. Check moving parts after stretching.</p>
                    <div className="rxAxes">
                      {axes.map((a, i) => (
                        <NumberBox
                          key={a}
                          label={a + ' ×'}
                          min={0.1}
                          max={10}
                          value={draft.stretch[i]}
                          set={(v) => {
                            const stretch: [number, number, number] = [...draft.stretch]
                            stretch[i] = v
                            change({ stretch })
                          }}
                        />
                      ))}
                    </div>
                    <h4>Cut or add a platform</h4>
                    <NumberBox
                      label="Cut off bottom (mm)"
                      value={draft.bottomCut}
                      max={209}
                      set={(bottomCut) => change({ bottomCut })}
                    />
                    <NumberBox
                      label="Display base (mm)"
                      value={draft.base}
                      max={30}
                      set={(base) => change({ base })}
                    />
                    <p>A base can join moving pieces. Use 0 to leave it off.</p>
                    <label className="rxCheck">
                      <input
                        type="checkbox"
                        checked={!!hole}
                        onChange={(e) =>
                          change({ hole: e.target.checked ? { diameter: 4, x: 0, y: 0 } : undefined })
                        }
                      />
                      Add a hole from the top
                    </label>
                    {hole && (
                      <>
                        <NumberBox
                          label="Hole width (mm)"
                          value={hole.diameter}
                          min={0.1}
                          set={(diameter) => change({ hole: { ...hole, diameter } })}
                        />
                        <p>Move from the center in mm. Try Top to see where it lands.</p>
                        <div className="rxAxes">
                          {(['x', 'y'] as const).map((a) => (
                            <NumberBox
                              key={a}
                              label={a.toUpperCase()}
                              min={-105}
                              max={105}
                              value={hole[a]}
                              set={(v) => change({ hole: { ...hole, [a]: v } })}
                            />
                          ))}
                        </div>
                      </>
                    )}
                    <h4>Precision details</h4>
                    <p>
                      Draw a stamp, add letters or cut a hole. Click a face to place your detail. Each kept
                      change gets a real mesh preview and can be undone.
                    </p>
                    <button className="secondary" type="button" onClick={addFeature}>
                      Add precision feature
                    </button>
                    <div className="rxRow rxPresets">
                      <button className="rxBack" type="button" onClick={() => startPreset('boss')}>
                        Boss
                      </button>
                      <button className="rxBack" type="button" onClick={() => startPreset('bore')}>
                        Bore
                      </button>
                      <button className="rxBack" type="button" onClick={() => startPreset('slot')}>
                        Slot
                      </button>
                      <button className="rxBack" type="button" onClick={() => startPreset('letters')}>
                        Letters
                      </button>
                      <button className="rxBack" type="button" onClick={() => startPreset('stamp')}>
                        Stamp
                      </button>
                    </div>
                    {(draft.features || []).map((feature) => (
                      <div className="rxFeature" key={feature.id}>
                        <strong>{feature.name}</strong>
                        <small>
                          {feature.operation === 'add' ? 'Raised' : 'Cut'}{' '}
                          {feature.shape === 'cylinder'
                            ? 'cylinder'
                            : feature.shape === 'stamp'
                              ? 'stamp'
                              : feature.shape === 'lettering'
                                ? `letters “${feature.text || ''}”`
                                : 'rounded box'}{' '}
                          · {feature.width} × {feature.depth} × {feature.height} mm at ({feature.x},{' '}
                          {feature.y}, {feature.z})
                        </small>
                        <div className="rxRow">
                          <button
                            className="rxBack"
                            type="button"
                            onClick={() => setFeatureDraft({ ...feature })}
                          >
                            Edit
                          </button>
                          <button
                            className="rxBack"
                            type="button"
                            disabled={!!busy}
                            onClick={() => duplicateFeature(feature)}
                          >
                            Duplicate
                          </button>
                          <button
                            className="rxBack"
                            type="button"
                            onClick={() =>
                              change({ features: (draft.features || []).filter((f) => f.id !== feature.id) })
                            }
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                    {featureDraft && (
                      <div className="rxFeatureEditor" ref={featureEditorRef}>
                        <label>
                          Feature name
                          <input
                            className="rxInput"
                            maxLength={48}
                            value={featureDraft.name}
                            onChange={(e) => setFeatureDraft({ ...featureDraft, name: e.target.value })}
                          />
                        </label>
                        <label>
                          Action
                          <select
                            className="rxInput"
                            aria-label="Action"
                            value={featureDraft.operation}
                            onChange={(e) =>
                              setFeatureDraft(
                                resizeDetail(featureDraft, { operation: e.target.value as 'add' | 'cut' }),
                              )
                            }
                          >
                            <option value="add">Add raised shape</option>
                            <option value="cut">Cut into model</option>
                          </select>
                        </label>
                        <label>
                          Shape
                          <select
                            className="rxInput"
                            aria-label="Detail shape"
                            value={featureDraft.shape}
                            onChange={(e) => {
                              const shape = e.target.value as PrecisionFeature['shape']
                              setFeatureDraft({
                                ...resizeDetail(featureDraft, {
                                  height:
                                    shape === 'stamp' ? 2 : shape === 'lettering' ? 1.5 : featureDraft.height,
                                }),
                                shape,
                                ...(shape === 'stamp'
                                  ? {
                                      mask: featureDraft.mask || exampleStamp('Paw'),
                                      width: 16,
                                      depth: 16,
                                      height: 2,
                                      radius: 0,
                                    }
                                  : shape === 'lettering'
                                    ? {
                                        text: featureDraft.text || 'K3D',
                                        width: Math.min(
                                          32,
                                          sourceDimensions.x * sourceScale * currentDraft.stretch[0] * 0.8,
                                        ),
                                        depth: Math.min(
                                          8,
                                          sourceDimensions.y * sourceScale * currentDraft.stretch[1] * 0.8,
                                        ),
                                        height: 1.5,
                                      }
                                    : {}),
                              })
                            }}
                          >
                            <option value="cylinder">Cylinder / bore</option>
                            <option value="rounded-box">Rounded box / slot</option>
                            <option value="lettering">Raised / engraved lettering</option>
                            <option value="stamp">Draw a stamp</option>
                          </select>
                        </label>
                        {featureDraft.shape === 'stamp' && (
                          <StampPad
                            key={featureDraft.id}
                            mask={featureDraft.mask}
                            set={(mask) =>
                              setFeatureDraft((current) =>
                                current?.id === featureDraft.id ? { ...current, mask } : current,
                              )
                            }
                          />
                        )}
                        {featureDraft.shape === 'lettering' && (
                          <label>
                            Letters or numbers
                            <input
                              className="rxInput"
                              maxLength={18}
                              value={featureDraft.text || ''}
                              placeholder="K3D"
                              onChange={(e) => setFeatureDraft({ ...featureDraft, text: e.target.value })}
                            />
                            <small>1–18 characters using A–Z, numbers, spaces, . + - ! ?</small>
                          </label>
                        )}
                        {featureDraft.operation === 'add' && (
                          <label>
                            Join to mesh part
                            <select
                              className="rxInput"
                              value={featureDraft.target}
                              onChange={(e) => setFeatureDraft({ ...featureDraft, target: +e.target.value })}
                            >
                              {object.parts.map((part, i) => (
                                <option key={i} value={i}>
                                  {part.name}
                                </option>
                              ))}
                              {draft.base > 0 && <option value={object.parts.length}>Display base</option>}
                            </select>
                          </label>
                        )}
                        {featureDraft.operation === 'add' && (
                          <div className="inkPicker">
                            <label>
                              <input
                                type="checkbox"
                                checked={!!featureDraft.color}
                                onChange={(e) =>
                                  setFeatureDraft({
                                    ...featureDraft,
                                    color: e.target.checked
                                      ? palette.find(
                                          (c) => c !== (draft.colors[featureDraft.target] || draft.colors[0]),
                                        ) || '#ffd461'
                                      : undefined,
                                  })
                                }
                              />
                              Use a separate color
                            </label>
                            {featureDraft.color && (
                              <div>
                                {palette.map((color) => (
                                  <button
                                    key={color}
                                    title={'Use ' + color}
                                    aria-pressed={featureDraft.color === color}
                                    style={{ background: color }}
                                    onClick={() => setFeatureDraft({ ...featureDraft, color })}
                                  />
                                ))}
                                <input
                                  aria-label="Detail color"
                                  type="color"
                                  value={featureDraft.color}
                                  onChange={(e) =>
                                    setFeatureDraft({ ...featureDraft, color: e.target.value })
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )}
                        <div className="rxAxes rxFeatureDims">
                          <NumberBox
                            label="Center X (mm)"
                            value={featureDraft.x}
                            min={-210}
                            max={210}
                            set={(x) => setFeatureDraft({ ...featureDraft, x })}
                          />
                          <NumberBox
                            label="Center Y (mm)"
                            value={featureDraft.y}
                            min={-210}
                            max={210}
                            set={(y) => setFeatureDraft({ ...featureDraft, y })}
                          />
                          <NumberBox
                            label={
                              featureDraft.normal && featureDraft.normal[2] < 0.99999
                                ? 'Start Z (mm)'
                                : 'Bottom Z (mm)'
                            }
                            value={featureDraft.z}
                            min={-210}
                            max={210}
                            set={(z) => setFeatureDraft({ ...featureDraft, z })}
                          />
                          <NumberBox
                            label="Width (mm)"
                            value={featureDraft.width}
                            min={0.2}
                            set={(width) => setFeatureDraft({ ...featureDraft, width })}
                          />
                          {featureDraft.shape !== 'cylinder' && (
                            <NumberBox
                              label="Depth / letter height (mm)"
                              value={featureDraft.depth}
                              min={0.2}
                              set={(depth) => setFeatureDraft({ ...featureDraft, depth })}
                            />
                          )}
                          <NumberBox
                            label="Height (mm)"
                            value={featureDraft.height}
                            min={0.2}
                            set={(height) => setFeatureDraft(resizeDetail(featureDraft, { height }))}
                          />
                          {featureDraft.shape === 'rounded-box' && (
                            <NumberBox
                              label="Corner radius"
                              value={featureDraft.radius}
                              min={0}
                              max={Math.min(featureDraft.width, featureDraft.depth) / 2}
                              set={(radius) => setFeatureDraft({ ...featureDraft, radius })}
                            />
                          )}
                          {featureDraft.shape !== 'cylinder' && (
                            <NumberBox
                              label="Turn on face (°)"
                              value={featureDraft.angle ?? 0}
                              min={-360}
                              max={360}
                              set={(angle) => setFeatureDraft({ ...featureDraft, angle })}
                            />
                          )}
                        </div>
                        <p>
                          Click a flat spot on the top or side. The detail lines up with that face. Drag to
                          look around. On curves, keep your mark small so every piece touches.
                        </p>
                        <div className="rxRow">
                          <button
                            className="secondary"
                            type="button"
                            disabled={!!busy}
                            onClick={() => putFeature(featureDraft)}
                          >
                            Preview and keep
                          </button>
                          <button className="rxBack" type="button" onClick={() => setFeatureDraft(undefined)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <h4>What would you change?</h4>
                    <textarea
                      className="rxInput"
                      maxLength={600}
                      value={brief}
                      onChange={(e) => {
                        suggest(undefined)
                        write(e.target.value)
                      }}
                      placeholder="Make this 80 mm long and add a 3 mm base."
                    />
                    <p>
                      SubQ sees six pictures of this preview, your words, nozzle size, colors and
                      measurements. The download stays on this PC. Uses AI credits.
                    </p>
                    {enabled(prefs, 'subq') ? (
                      <button className="secondary" disabled={!brief.trim() || dirty} onClick={inspect}>
                        <Sparkles />
                        Share views &amp; suggest
                      </button>
                    ) : (
                      <button className="secondary" disabled={dirty} onClick={settings}>
                        Set up SubQ
                      </button>
                    )}
                    {plan && (
                      <div className="rxTip">
                        <p>{plan.note}</p>
                        {Object.keys(plan.change).length > 0 && (
                          <>
                            <p>
                              <b>{describe(plan.change)}</b>
                            </p>
                            <button
                              className="secondary"
                              onClick={() => apply(proposedEdit(edit, plan.change))}
                            >
                              Try this change
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {dirty && <p>Apply your changes first so SubQ can see them.</p>}
                  </>
                )}
              </fieldset>
              <div className="rxApply">
                <button
                  className="primary"
                  disabled={!!busy || !dirty}
                  onClick={() => (featureDraft ? putFeature(featureDraft) : apply(draft))}
                >
                  <Check />
                  {featureDraft ? 'Apply detail' : 'Apply changes'}
                </button>
                {dirty && (
                  <button
                    className="rxBack"
                    disabled={!!busy}
                    onClick={() => {
                      clear()
                      setFeatureDraft(undefined)
                      setDraft(edit)
                    }}
                  >
                    Discard
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {busy ? controls : notice}
      <div className="rxFoot">
        <span>
          {dirty
            ? 'Apply changes to save or export.'
            : review
              ? 'Save a new file or continue to the print guide.'
              : 'Drag to rotate. Scroll to zoom.'}
        </span>
        <button className="secondary" disabled={!!busy || dirty || damaged} onClick={() => exportCopy('3mf')}>
          Save 3MF
        </button>
        {model.stlSolid && (
          <button className="secondary" disabled={!!busy || dirty} onClick={() => exportCopy('stl')}>
            Save STL
          </button>
        )}
        <button
          className="primary"
          disabled={!!busy || dirty}
          onClick={() => {
            clear()
            if (review) guide()
            else if (showViews()) setReview(true)
          }}
        >
          {review ? (
            <>
              {printer.slicer === 'flash' ? 'Flash Studio guide' : 'Print guide'}
              <ChevronRight />
            </>
          ) : (
            <>
              <ScanEye />
              Check six views
            </>
          )}
        </button>
      </div>
    </section>
  )
}

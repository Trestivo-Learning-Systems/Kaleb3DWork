import { nozzleAdvice } from '../print/nozzle'
import { Samples, Tuning } from '../samples/Samples'
import { findSample, sampleFile, sampleObject, type Sample } from '../samples/library'
import { PrinterFit, usePrinter } from '../print/Printers'
import { isStock } from '../print/profiles'
import { useEffect, useRef, useState } from 'react'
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
import { unpack } from './transport'
import type { InputResult } from './readFile'
import type { ImportedObject, MeshEdit, ModelFile, RemixPlan } from './types'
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
  const abort = useRef<AbortController | null>(null)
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
  const dirty = JSON.stringify(draft) !== JSON.stringify(s?.edit)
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
        colors: [...new Set(s.edit.colors)],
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
  const { model, edit, object, original } = s
  const sample = findSample(object.sampleId)
  const hole = draft.hole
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
          {review ? <img alt="Six views of your edited mesh" src={sheet} /> : <Viewer model={model} />}
          <div className="rxSize">{mm(model.dimensions)}</div>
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
                  {new Set(edit.colors).size} {new Set(edit.colors).size === 1 ? 'color' : 'colors'} ·{' '}
                  {printer.name}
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
                    {draft.colors.length > 1 && (
                      <button
                        className="rxBack"
                        onClick={() => change({ colors: draft.colors.map(() => draft.colors[0]) })}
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
                <button className="primary" disabled={!!busy || !dirty} onClick={() => apply(draft)}>
                  <Check />
                  Apply changes
                </button>
                {dirty && (
                  <button
                    className="rxBack"
                    disabled={!!busy}
                    onClick={() => {
                      clear()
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

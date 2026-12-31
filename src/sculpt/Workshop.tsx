import { usePrinter } from '../print/Printers'
import { SpoolColors } from '../picture/SpoolColorPicker'
import { PhotoScan } from './PhotoScan'
import type { ScanSet } from './scan'
import { AutoReview, type ExtraReviewPhotos } from './AutoReview'
import { photoTarget, projectedGuidance } from './registration'
import { MatchPhotos } from './MatchPhotos'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Box,
  ChevronRight,
  ImagePlus,
  Layers,
  LoaderCircle,
  RotateCcw,
  RotateCw,
  ScanEye,
  Sparkles,
  X,
} from 'lucide-react'
import { jpeg, type Project } from '../storage'
import { type Model } from '../geometry'
import { previewModel } from '../studio/build'
import { views, Viewer } from '../Viewer'
import type { Design, Preferences, SculptRequest, SculptReply } from '../contracts'
import { enabled, message } from '../Dialogs'
import { drawPlan } from './draft'
import { oneSubject } from '../geometry/outlineBody'
import { imageGuidance, readOutline, type Outline } from './outline'
import { addPrimitive, copyDetail, removeDetail, repeatRadial, replaceForm, tweak, type Tweak } from './edit'
import { tools, onSurface, adjustNodes, type Tool } from './insert'
import { FormPrecision } from './precision'
import './workshop.css'

export function PhotoDraft({
  project,
  keepScan,
  prefs,
  startText,
  model,
  issue,
  accept,
  tile,
  trace,
  settings,
  resume,
  fix,
}: {
  keepScan: (s: ScanSet, m: Model) => void
  fix: () => void
  resume?: { side?: string; view: 'angle' | 'front'; brief: string; size: number }
  project: Project
  prefs: Preferences
  startText: string
  model?: Model
  issue: string
  accept: (
    a: SculptReply,
    request: SculptRequest,
    description: string,
    built?: Model,
    otherPhotos?: ExtraReviewPhotos,
    localOnly?: boolean,
  ) => void
  tile: () => void
  trace: (side: string | undefined, size: number, rounded?: Project['rounded']) => void
  settings: (selection: { side?: string; view: 'angle' | 'front'; brief: string; size: number }) => void
}) {
  const { printer } = usePrinter()
  const current = project.design.sculpt ? project.design : undefined
  const front = project.photo || project.reference!
  const active = useRef(true)
  useEffect(
    () => () => {
      active.current = false
    },
    [],
  )
  const [scanning, setScanning] = useState(!!project.scan)
  const [auto, setAuto] = useState<'subq' | 'local'>()
  const [otherPhotos, setOtherPhotos] = useState<ExtraReviewPhotos | undefined>(project.otherPhotos)
  const [showTrace, setTrace] = useState(false)
  const [side, addSide] = useState(resume ? resume.side : project.side)
  const [view, setView] = useState<'front' | 'angle'>(resume?.view || project.view || 'angle')
  const [brief, setBrief] = useState(resume?.brief ?? startText.slice(0, 850))
  const [size, setSize] = useState(
    resume?.size ?? current?.size ?? (project.trace ? project.design.size : 90),
  )
  const [failure, setFailure] = useState(''),
    [busy, work] = useState(false)
  const [sheet, setSheet] = useState('')
  useEffect(() => {
    if (!model || !current) return
    const id = setTimeout(() => {
      try {
        setSheet(views(model))
      } catch {
        setFailure('Please open the mesh check again before sharing.')
      }
    }, 20)
    return () => clearTimeout(id)
  }, [model])
  const submit = async () => {
    if (busy || (current && model && !sheet)) return
    work(true)
    setFailure('')
    try {
      const measurements =
        view === 'front'
          ? await imageGuidance(front, side, size)
          : projectedGuidance(await photoTarget(front).catch(() => undefined))
      const goal = brief.trim() || 'Make a sturdy model that matches the main subject in the picture.'
      const request: SculptRequest = {
        nozzle: printer.nozzle,
        front,
        side,
        view,
        brief: [goal, measurements].filter(Boolean).join('\n'),
        size,
        current,
        sheet: sheet || undefined,
        issue: issue || undefined,
      }
      if (!active.current) return
      const a = await window.studio.sculpt(request)
      if (active.current) accept(a, request, goal, undefined, otherPhotos)
    } catch (e) {
      setFailure(message(e))
    } finally {
      work(false)
    }
  }
  if (scanning)
    return (
      <PhotoScan
        canReview={enabled(prefs, 'subq')}
        front={front}
        size={size}
        initial={project.scan}
        back={() => setScanning(false)}
        keep={keepScan}
      />
    )
  if (auto) {
    const goal = brief.trim() || 'Make a sturdy model that matches the main subject in the picture.'
    const request: SculptRequest = {
      nozzle: printer.nozzle,
      front,
      side,
      view,
      brief: goal,
      size,
      current,
      issue: issue || undefined,
    }
    return (
      <AutoReview
        input={request}
        otherPhotos={otherPhotos}
        canUseSubQ={auto === 'subq' && enabled(prefs, 'subq')}
        preferLocal={auto === 'local'}
        back={(photos) => {
          setOtherPhotos(photos)
          setAuto(undefined)
        }}
        keep={(m, note, photos, localOnly) =>
          accept({ design: m.design, message: note }, request, goal, m, photos, localOnly)
        }
      />
    )
  }
  if (showTrace && !side)
    return (
      <RoundedPlan
        front={front}
        size={size}
        initial={project.rounded}
        back={() => setTrace(false)}
        choose={(r) => trace(undefined, size, r)}
      />
    )
  if (showTrace && side)
    return (
      <OutlinePlan front={front} side={side} back={() => setTrace(false)} choose={() => trace(side, size)} />
    )
  return (
    <div className="sculptPanel">
      <h2>
        <Sparkles />
        {current ? 'Make it closer' : 'Use this photo for a draft?'}
      </h2>
      <p>
        {current
          ? 'Tell SubQ what to keep and what to fix. You can undo a change.'
          : 'Use one clear picture. Add a second view to help your buddy see how deep it is.'}{' '}
        Your helper uses the {printer.nozzle} mm nozzle size from your profile.
      </p>
      <div className="refColumns">
        <section>
          <div className="refPhotos">
            <div>
              <b>{view === 'front' ? 'Front' : 'Main picture'}</b>
              <img src={front} alt="Main reference" />
            </div>
            {side ? (
              <div>
                <b>Right side</b>
                <img src={side} alt="Right-side reference" />
                <button
                  className="round"
                  aria-label="Remove side picture"
                  disabled={busy}
                  onClick={() => addSide(undefined)}
                >
                  <X />
                </button>
              </div>
            ) : (
              <label className="sideDrop">
                <ImagePlus />
                <strong>Add right side</strong>
                <span>Optional</span>
                <input
                  aria-label="Right side photo"
                  type="file"
                  disabled={busy}
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (file)
                      try {
                        addSide(await jpeg(file))
                        setFailure('')
                      } catch (err) {
                        setFailure(message(err))
                      }
                  }}
                />
              </label>
            )}
          </div>
          <p className="hintText">
            Show the object’s right side in picture 2. Keep the whole object in both.
            {!current && ' Use Straight on to try tracing both outlines offline.'}
          </p>
          {!current && (
            <div className="spinEntry">
              <button
                type="button"
                disabled={busy}
                className="secondary full"
                onClick={() => setScanning(true)}
              >
                <RotateCw />
                Photo spin
              </button>
              <p className="hintText">
                Turn one object in equal steps. Build from 4–24 photos on this computer.
              </p>
            </div>
          )}
          {!current && !side && (
            <button disabled={busy} className="secondary full" onClick={() => setTrace(true)}>
              <Box />
              Round this outline offline
            </button>
          )}
          {!current && side && view === 'front' && (
            <button disabled={busy} className="secondary full" onClick={() => setTrace(true)}>
              <Box />
              Trace both outlines offline
            </button>
          )}
          {sheet && (
            <details open>
              <summary>Six views of this model</summary>
              <img className="sixMini" src={sheet} alt="Six mesh views to share" />
            </details>
          )}
          {!current && (
            <div className="tileChoice">
              <b>Want a flat design?</b>
              <p className="hintText">Raise dark lines on a solid tile. This stays on your PC.</p>
              <button disabled={busy} className="secondary" onClick={tile}>
                <Layers />
                Make a picture tile
              </button>
            </div>
          )}
        </section>
        <section>
          <b>How do you see it in picture 1?</b>
          <div className="choices">
            <button
              disabled={busy}
              className={view === 'angle' ? 'sel' : ''}
              onClick={() => setView('angle')}
            >
              At an angle
            </button>
            <button
              disabled={busy}
              className={view === 'front' ? 'sel' : ''}
              onClick={() => setView('front')}
            >
              Straight on
            </button>
          </div>
          <label>
            What matters most?
            <textarea
              disabled={busy}
              className="field"
              placeholder={
                current
                  ? 'Move the eyes closer together and curve the tail.'
                  : 'Keep the round cheeks and big feet. Make the tail strong.'
              }
              maxLength={850}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
          </label>
          <SpoolColors
            photo={front}
            slots={printer.slots}
            brief={brief}
            limit={850}
            disabled={busy}
            apply={setBrief}
          />
          <label className="sculptSize">
            Longest side <strong>{size} mm</strong>
          </label>
          <input
            type="range"
            aria-label="Sculpture size"
            disabled={busy}
            min="40"
            max="180"
            step="1"
            value={size}
            onChange={(e) => setSize(+e.target.value)}
          />
          {issue && (
            <div className="buildIssue">
              <b>The pieces need a change.</b>
              <details open>
                <summary>Show build notes</summary>
                {issue}
              </details>
              <p>Move the loose part into its neighbor, or make it bigger and build again.</p>
              <button disabled={busy} className="secondary full" onClick={fix}>
                Fix parts on this PC
              </button>
            </div>
          )}
          <p className="hintText">
            SubQ will see {side ? 'both pictures' : 'the picture'}
            {current ? ', the parts' : ''}
            {sheet ? ', all six views' : ''}
            {issue ? ', the build problem' : ''} and your description. Hidden parts are guesses. Each request
            uses credits.
          </p>
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          {enabled(prefs, 'subq') ? (
            <button
              className="primary full"
              onClick={submit}
              disabled={busy || (!!current && !!model && !sheet)}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Studying the shapes…
                </>
              ) : current ? (
                <>
                  Share with SubQ and revise <ArrowRight />
                </>
              ) : (
                <>
                  Share with SubQ and draft <ArrowRight />
                </>
              )}
            </button>
          ) : (
            <button className="secondary full" onClick={() => settings({ side, view, brief, size })}>
              Select and set up SubQ <ChevronRight />
            </button>
          )}
          {enabled(prefs, 'subq') && (
            <button className="secondary full autoButton" disabled={busy} onClick={() => setAuto('subq')}>
              <ScanEye />
              {current ? 'Auto refine with SubQ' : 'Draft and refine with SubQ'}
            </button>
          )}
          {current && (
            <button className="secondary full autoButton" disabled={busy} onClick={() => setAuto('local')}>
              <ScanEye />
              Refine on this PC
            </button>
          )}
          {busy && (
            <p className="hintText">
              Planning curves, colors and connections. Closing this window discards the reply. The request may
              still be billed.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
function FormArt({
  d,
  selected,
  view,
  joint,
}: {
  joint?: number
  d: Design
  selected?: number
  view: 'angle' | 'front' | 'side'
}) {
  try {
    return <img src={drawPlan(d, 520, selected, view, joint)} alt="Part preview" />
  } catch {
    return <p>This preview needs a different shape. Try Undo.</p>
  }
}
export function PartEditor({
  design,
  apply,
  converted,
}: {
  design: Design
  converted?: boolean
  apply: (d: Design, preview?: Model) => void
}) {
  const [tool, place] = useState<Tool>()
  const [unsubmitted, dirty] = useState(false)
  const [index, select] = useState(0),
    [next, set] = useState(design),
    [err, problem] = useState('')
  const [highlight, light] = useState(true),
    [view, turn] = useState<'angle' | 'front' | 'side'>('angle')
  const [joint, focus] = useState<number>()
  const [repeatCount, setRepeatCount] = useState(6)
  const [history, remember] = useState<{ design: Design; index: number; joint?: number }[]>([])
  const [solidPreview, setSolidPreview] = useState<Model>()
  const [previewBusy, setPreviewBusy] = useState(false)
  const [previewWaiting, setPreviewWaiting] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewMode, setPreviewMode] = useState<'plan' | 'solid'>('solid')
  const [previewDesignKey, setPreviewDesignKey] = useState('')
  const previewToken = useRef(0)
  const form = next.sculpt!.forms[index]
  const count = form.shape === 'tube' ? form.path.length : form.shape === 'loft' ? form.sections.length : 0
  const overallTarget = Number.isFinite(next.size) ? Math.max(20, Math.min(180, next.size)) : 70
  const designKey = JSON.stringify([
    next.sculpt,
    next.heading,
    next.size,
    next.color,
    next.accent,
    next.smoothCurves,
  ])
  useEffect(() => {
    let active = true
    const token = ++previewToken.current
    const controller = new AbortController()
    place(undefined)
    setSolidPreview(undefined)
    setPreviewDesignKey('')
    setPreviewError('')
    setPreviewBusy(true)
    setPreviewWaiting(true)
    const timer = setTimeout(async () => {
      setPreviewWaiting(false)
      try {
        const built = await previewModel(next, controller.signal)
        if (active && previewToken.current === token) {
          setSolidPreview(built)
          setPreviewDesignKey(designKey)
        }
      } catch (e) {
        if (active && previewToken.current === token) setPreviewError(message(e))
      } finally {
        if (active && previewToken.current === token) setPreviewBusy(false)
      }
    }, 400)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [next])
  const edit = (v: Tweak | 'copy' | 'remove' | 'new-ball' | 'new-box' | 'new-cylinder' | 'repeat') => {
    try {
      const after =
        v === 'copy'
          ? copyDetail(next, index)
          : v === 'remove'
            ? removeDetail(next, index)
            : v === 'new-ball' || v === 'new-box' || v === 'new-cylinder'
              ? addPrimitive(next, v.slice(4) as 'ball' | 'box' | 'cylinder')
              : v === 'repeat'
                ? repeatRadial(next, index, repeatCount)
                : tweak(next, index, { ...v, joint })
      remember((h) => [...h.slice(-32), { design: next, index, joint }])
      if (typeof v === 'string') {
        focus(undefined)
        select(
          v === 'copy' || v.startsWith('new-')
            ? after.sculpt!.forms.length - 1
            : Math.min(index, after.sculpt!.forms.length - 1),
        )
        light(true)
      }
      set(after)
      problem('')
    } catch (e) {
      problem(message(e))
    }
  }
  const step = +Math.max(0.5, design.size * 0.015).toFixed(2)
  return (
    <div className="sculptPanel partWorkbench">
      <h2>
        <Layers />
        Shape by shape
      </h2>
      <div className="refColumns partEditorColumns">
        <section>
          <div className="editorPreviewSwitch" role="group" aria-label="Preview type">
            <button
              className={previewMode === 'plan' ? 'sel' : ''}
              onClick={() => {
                place(undefined)
                setPreviewMode('plan')
              }}
            >
              Plan
            </button>
            <button
              className={previewMode === 'solid' ? 'sel' : ''}
              disabled={!solidPreview}
              onClick={() => setPreviewMode('solid')}
            >
              Real 3D
            </button>
          </div>
          <div className="editorPreviewFrame">
            {previewMode === 'plan' ? (
              <div className="partPreview">
                <FormArt
                  d={next}
                  selected={highlight || joint !== undefined ? index : undefined}
                  view={view}
                  joint={joint}
                />
              </div>
            ) : solidPreview ? (
              <div className="editorSolidViewer">
                <Viewer
                  key={previewToken.current}
                  model={solidPreview}
                  initial="Angle"
                  inspect
                  cameraLabelPrefix="View from "
                  pickPoint={
                    tool
                      ? (point) => {
                          try {
                            const after = onSurface(solidPreview, point, tool)
                            remember((h) => [...h.slice(-32), { design: next, index, joint }])
                            set(after)
                            select(after.sculpt!.forms.length - 1)
                            focus(undefined)
                            problem('')
                            place(undefined)
                          } catch (e) {
                            problem(message(e))
                          }
                        }
                      : undefined
                  }
                />
                {tool && (
                  <span className="editorPickHint">Click the model to add a {tools[tool].toLowerCase()}</span>
                )}
              </div>
            ) : (
              <div className="editorPreviewPlaceholder">
                {previewError
                  ? 'The 3D preview needs a fix. See the message below.'
                  : previewWaiting
                    ? 'Waiting for edits to pause…'
                    : previewBusy
                      ? 'Building your current changes…'
                      : 'Refresh to build the real 3D shape.'}
              </div>
            )}
          </div>
          {previewMode === 'plan' && (
            <>
              <div className="choices">
                {(['front', 'side', 'angle'] as const).map((v) => (
                  <button className={v === view ? 'sel' : ''} onClick={() => turn(v)} key={v}>
                    {v[0].toUpperCase() + v.slice(1)}
                  </button>
                ))}
              </div>
              <label className="check">
                <input
                  type="checkbox"
                  disabled={joint !== undefined}
                  checked={highlight || joint !== undefined}
                  onChange={(e) => light(e.target.checked)}
                />
                Spotlight selected part
              </label>
            </>
          )}
          {previewMode === 'solid' && (
            <div className="editorMeasures">
              {solidPreview ? (
                <>
                  <strong>{solidPreview.dimensions.map((n) => +n.toFixed(1)).join(' × ')} mm</strong>
                  <span>{next.sculpt!.forms.length} / 32 shapes</span>
                </>
              ) : (
                <span>{previewBusy ? 'Checking the joins…' : 'Try the Plan view to fix a piece.'}</span>
              )}
            </div>
          )}
          <div className="editorFeedback" aria-live="polite">
            {err || previewError ? (
              <p className="error" role="alert">
                {err || previewError}
              </p>
            ) : unsubmitted ? (
              <p>Use Preview these exact values to try your changes.</p>
            ) : tool ? (
              <button className="secondary" onClick={() => place(undefined)}>
                Cancel placement
              </button>
            ) : null}
          </div>
          <div className="actions">
            <button
              className="secondary"
              disabled={!history.length}
              onClick={() => {
                const prev = history.at(-1)!
                set(prev.design)
                select(prev.index)
                focus(prev.joint)
                remember(history.slice(0, -1))
                problem('')
              }}
            >
              Undo change
            </button>
            <button
              className="primary"
              disabled={
                unsubmitted || !!tool || !solidPreview || previewDesignKey !== designKey || previewBusy
              }
              onClick={() => apply(next, solidPreview)}
            >
              Keep changes <ArrowRight />
            </button>
          </div>
        </section>
        <section className="pieceControls">
          {converted && (
            <p className="note">
              This editable version smooths edges and rounds off cone tips. Its longest side is {next.size}{' '}
              mm. Check the colors and shape before keeping it. Undo restores your original.
            </p>
          )}
          <label>
            Choose a piece
            <select
              aria-label="Choose a piece"
              value={index}
              onChange={(e) => {
                select(+e.target.value)
                focus(undefined)
                light(true)
                place(undefined)
                setPreviewMode('plan')
                problem('')
              }}
            >
              {next.sculpt!.forms.map((f, i) => (
                <option key={i} value={i}>
                  {i + 1}. {f.label}
                  {f.mirrorX ? ' × 2' : ''}
                  {f.cut ? ' (cutout)' : ''}
                </option>
              ))}
            </select>
          </label>
          {count > 0 && (
            <label className="jointLabel">
              {form.shape === 'tube' ? 'Bend the curve' : 'Shape a ring'}
              <select
                aria-label="Control point"
                value={joint ?? ''}
                onChange={(e) => {
                  focus(e.target.value === '' ? undefined : +e.target.value)
                  place(undefined)
                  setPreviewMode('plan')
                  problem('')
                }}
              >
                <option value="">Whole piece</option>
                {Array.from({ length: count }, (_, i) => (
                  <option key={i} value={i}>
                    {form.shape === 'tube' ? 'Bend' : 'Ring'} {i + 1} of {count}
                    {i === 0 ? ' · start' : i === count - 1 ? ' · end' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {joint !== undefined && (
            <div className="coachQuick">
              {[true, false].map((insert) => (
                <button
                  key={String(insert)}
                  onClick={() => {
                    try {
                      const result = adjustNodes(next, index, joint, insert)
                      remember((h) => [...h.slice(-32), { design: next, index, joint }])
                      set(result.design)
                      focus(result.joint)
                      problem('')
                    } catch (e) {
                      problem(message(e))
                    }
                  }}
                >
                  {insert ? 'Insert point' : 'Remove point'}
                </button>
              ))}
            </div>
          )}
          <div className="newPartActions" aria-label="Add a new shape">
            <span>
              {next.photoFit
                ? 'Add a shape at the center'
                : 'Add a piece · choose a shape and click the model'}
            </span>
            {(Object.keys(tools) as Tool[]).map((shape) =>
              next.photoFit ? (
                shape === 'tube' || shape === 'loft' ? null : (
                  <button
                    key={shape}
                    onClick={() => edit(('new-' + shape) as 'new-ball' | 'new-box' | 'new-cylinder')}
                  >
                    {tools[shape]}
                  </button>
                )
              ) : (
                <button
                  key={shape}
                  aria-pressed={tool === shape}
                  disabled={unsubmitted || !solidPreview || next.sculpt!.forms.length >= 32}
                  onClick={() => {
                    problem('')
                    place(tool === shape ? undefined : shape)
                    setPreviewMode('solid')
                  }}
                >
                  {tools[shape]}
                </button>
              ),
            )}
          </div>
          {!form.cut ? (
            <div className="partColors">
              {[next.color, next.accent, ...next.sculpt!.palette.slice(2)].map((c, i) => (
                <button
                  aria-label={'Part color ' + (i + 1)}
                  key={i}
                  className={i === form.color ? 'on' : ''}
                  style={{ backgroundColor: c }}
                  onClick={() => edit({ color: i })}
                />
              ))}
            </div>
          ) : (
            <p className="hintText">The mesh builder removes this red wire shape to create a hole.</p>
          )}
          <div className="nudge">
            <button onClick={() => edit({ move: [-step, 0, 0] })}>
              <ArrowLeft />
              Left
            </button>
            <button onClick={() => edit({ move: [step, 0, 0] })}>
              Right
              <ArrowRight />
            </button>
            <button onClick={() => edit({ move: [0, 0, step] })}>
              <ArrowUp />
              Up
            </button>
            <button onClick={() => edit({ move: [0, 0, -step] })}>
              Down
              <ArrowDown />
            </button>
            <button onClick={() => edit({ move: [0, -step, 0] })}>Toward front</button>
            <button onClick={() => edit({ move: [0, step, 0] })}>Toward back</button>
            <button onClick={() => edit({ scale: 1 / 1.1 })}>Smaller</button>
            <button onClick={() => edit({ scale: 1.1 })}>Bigger</button>
            {'center' in form && (
              <>
                <button onClick={() => edit({ twist: -10 })}>
                  <RotateCcw />
                  Tilt left
                </button>
                <button onClick={() => edit({ twist: 10 })}>
                  Tilt right
                  <RotateCw />
                </button>
              </>
            )}
          </div>
          <details className="detailActions">
            <summary>More ways to edit</summary>
            <div className="nudge">
              <button onClick={() => edit('copy')}>Make a copy</button>
              <button onClick={() => edit('remove')}>Remove piece</button>
              <button onClick={() => edit({ cut: !form.cut })}>
                {form.cut ? 'Make solid' : 'Use as hole'}
              </button>
              <button onClick={() => edit({ mirror: !form.mirrorX })}>
                {form.mirrorX ? 'Unpair' : 'Add mirror'}
              </button>
              {'center' in form && <button onClick={() => edit({ turn: 15 })}>Turn 15°</button>}
              <label className="repeatPick">
                Radial copies
                <select
                  aria-label="Radial copies"
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(+e.target.value)}
                >
                  {[3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button
                disabled={next.sculpt!.forms.length + repeatCount - 1 > 32}
                onClick={() => edit('repeat')}
              >
                Repeat around center
              </button>
            </div>
            {'size' in form && (
              <>
                <div className="choices">
                  {(['ball', 'box', 'cylinder'] as const).map((shape, i) => (
                    <button
                      key={shape}
                      className={form.shape === shape ? 'sel' : ''}
                      onClick={() => edit({ shape })}
                    >
                      {['Ball', 'Box', 'Cylinder'][i]}
                    </button>
                  ))}
                </div>
                <div className="nudge">
                  {(['Width', 'Depth', 'Height'] as const).map((label, i) => (
                    <div className="resizeAxis" key={i}>
                      <button aria-label={'Less ' + label} onClick={() => edit({ axis: i, scale: 1 / 1.1 })}>
                        −
                      </button>
                      <span>{label}</span>
                      <button aria-label={'More ' + label} onClick={() => edit({ axis: i, scale: 1.1 })}>
                        +
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <p className="hintText">
              A copy starts a little to the right. Move it where you want. Undo change puts a removed piece
              back.
            </p>
          </details>
          <p className="hintText precisionScaleNote">
            Use draft measurements in mm. I scale the whole model to {overallTarget} mm on its longest side.
            Use the ruler to check final sizes.
          </p>
          <FormPrecision
            key={JSON.stringify([form, index, joint])}
            dirty={dirty}
            form={form}
            joint={joint}
            commit={(changed) => {
              try {
                const after = replaceForm(next, index, changed)
                remember((h) => [...h.slice(-32), { design: next, index, joint }])
                dirty(false)
                set(after)
                problem('')
              } catch (e) {
                problem(message(e))
              }
            }}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={!!next.smoothCurves}
              onChange={(e) => {
                remember((h) => [...h.slice(-32), { design: next, index, joint }])
                set({ ...next, smoothCurves: e.target.checked })
                problem('')
              }}
            />{' '}
            Smoother curves · more triangles
          </label>
          {form.mirrorX && (
            <p className="hintText">
              {next.heading && next.heading % 2 ? 'Front and back' : 'Left and right'} change how far apart
              this pair sits.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
export function CompareSculpt({
  project,
  model,
  request,
  edit,
  refit,
  restore,
}: {
  restore: () => void
  refit: (result: Model) => void
  project: Project
  model?: Model
  request: () => void
  edit: () => void
}) {
  const [fitting, fit] = useState(false)
  const [right, swap] = useState(false)
  const [details, show] = useState(false)
  const canFit = !project.trace && model && project.view === 'front' && project.side && project.reference
  if (fitting && canFit)
    return (
      <MatchPhotos
        model={model!}
        front={project.reference!}
        right={project.side!}
        back={() => fit(false)}
        apply={refit}
      />
    )
  const view = right ? 'side' : project.view === 'front' ? 'front' : 'angle'
  return (
    <div className="sculptPanel">
      <h2>
        <ScanEye />
        Look for differences
      </h2>
      {project.side && (
        <div className="choices photoPick">
          <button className={!right ? 'sel' : ''} onClick={() => swap(false)}>
            First picture
          </button>
          <button className={right ? 'sel' : ''} onClick={() => swap(true)}>
            Right side
          </button>
        </div>
      )}
      <div className="comparison">
        <div>
          <h3>Your picture</h3>
          <img src={right ? project.side : project.reference} alt="Original object" />
        </div>
        <div>
          <h3>{model ? 'Your model' : 'Shape plan'}</h3>
          {model ? (
            <Viewer
              key={view}
              model={model}
              initial={view === 'side' ? 'Right' : view === 'front' ? 'Front' : 'Angle'}
              inspect
            />
          ) : (
            <FormArt d={project.design} view={view} />
          )}
        </div>
      </div>
      <p>
        Check the outline, then the small parts. Do the feet reach the ground? Does the back make sense?{' '}
        {model ? 'Turn the model to see hidden parts.' : 'Red wire shapes show planned cuts.'}
      </p>
      {project.note && (
        <details open={details} onToggle={(e) => show(e.currentTarget.open)}>
          <summary>{project.scan ? 'What should I check?' : 'What did SubQ notice?'}</summary>
          <p>{project.note}</p>
        </details>
      )}
      <div className="actions">
        <button className="secondary" onClick={restore}>
          Reopen picture
        </button>
        {canFit && (
          <button className="secondary" onClick={() => fit(true)}>
            <ScanEye />
            Match my photos
          </button>
        )}
        {!project.trace && (
          <>
            <button className="secondary" onClick={edit}>
              <Layers />
              Edit parts
            </button>
            <button className="primary" onClick={request}>
              <Sparkles />
              Revise with SubQ
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function silhouette(o: Outline) {
  const canvas = document.createElement('canvas')
  canvas.width = o.totalWidth
  canvas.height = o.totalHeight
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(o.totalWidth, o.totalHeight)
  for (let i = 0; i < o.mask.length; i++) if (o.mask[i]) img.data.set([17, 133, 128, 255], i * 4)
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}
function OutlinePlan({
  front,
  side,
  back,
  choose,
}: {
  front: string
  side: string
  back: () => void
  choose: () => void
}) {
  const [imgs, set] = useState<string[]>([])
  useEffect(() => {
    Promise.all([readOutline(front), readOutline(side)])
      .then(([a, b]) => {
        if (a && b && oneSubject(a) && oneSubject(b)) set([silhouette(a), silhouette(b)])
        else set([''])
      })
      .catch(() => set(['']))
  }, [front, side])
  return (
    <div className="sculptPanel">
      <h2>
        <Box />
        Check both outlines
      </h2>
      <p>
        Use straight-on views of one object against white. Blue-green shows the shape the app sees. Missing
        pieces or extra shadows? Go back and change the photo.
      </p>
      {imgs.length === 2 ? (
        <div className="comparison">
          <div>
            <h3>Front</h3>
            <img src={imgs[0]} alt="Front outline" />
          </div>
          <div>
            <h3>Right</h3>
            <img src={imgs[1]} alt="Side outline" />
          </div>
        </div>
      ) : imgs.length ? (
        <p className="error">
          I need two clear, connected shapes. Try a plain white background with room around the edges.
        </p>
      ) : (
        <p>Reading the outlines…</p>
      )}
      <p>
        This makes a one-color body where the two outlines agree, with a small flat patch at the bottom. It
        can fill hidden gaps and miss tiny details. Nothing leaves this computer.
      </p>
      <div className="actions">
        <button className="secondary" onClick={back}>
          Back to photos
        </button>
        <button className="primary" disabled={imgs.length !== 2} onClick={choose}>
          Use these outlines <ArrowRight />
        </button>
      </div>
    </div>
  )
}

function RoundedPlan({
  front,
  size,
  initial,
  back,
  choose,
}: {
  front: string
  size: number
  initial?: Project['rounded']
  back: () => void
  choose: (r: NonNullable<Project['rounded']>) => void
}) {
  const [depth, setDepth] = useState(initial?.depth ?? 36)
  const [fill, setFill] = useState(initial?.fill ?? false)
  const [contrast, setContrast] = useState(initial?.contrast ?? 56)
  const [img, setImg] = useState<string>()
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let active = true
    setReady(false)
    const timer = setTimeout(() => {
      readOutline(front, contrast, fill)
        .then((a) => {
          if (!active) return
          setImg(a ? silhouette(a) : '')
          setReady(!!a && oneSubject(a))
        })
        .catch(() => {
          if (active) setImg('')
        })
    }, 60)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [front, contrast, fill])
  return (
    <div className="sculptPanel">
      <h2>
        <Box />
        Round this outline
      </h2>
      <p>
        Make a solid with a curved front and matching back. Pick how thick it should be. Your picture stays on
        this PC.
      </p>
      <div className="comparison roundPreview">
        <div>
          <h3>Your picture</h3>
          <img src={front} alt="Source for outline" />
        </div>
        <div>
          <h3>Shape to keep</h3>
          {img ? (
            <img src={img} alt="Shape to keep" />
          ) : (
            <p>
              {img === undefined ? 'Reading your picture…' : 'Try one object on white with room around it.'}
            </p>
          )}
        </div>
      </div>
      <label className="sculptSize">
        Ignore shadows <strong>{contrast < 60 ? 'Less' : contrast < 110 ? 'Medium' : 'More'}</strong>
      </label>
      <input
        type="range"
        aria-label="Ignore shadows"
        min="38"
        max="155"
        value={contrast}
        onChange={(e) => {
          setReady(false)
          setContrast(Number(e.target.value))
        }}
      />
      <label className="sculptSize">
        Depth from front to back <strong>About {Math.round((depth * size) / 100)} mm</strong>
      </label>
      <input
        type="range"
        aria-label="Rounded depth"
        min="15"
        max="65"
        value={depth}
        onChange={(e) => setDepth(Number(e.target.value))}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={fill}
          onChange={(e) => {
            setReady(false)
            setFill(e.target.checked)
          }}
        />
        Fill holes inside the outline
      </label>
      {img && !ready ? (
        <p className="error">
          I see separate pieces. Move the shadow slider or draw a line joining them first.
        </p>
      ) : (
        <p className="hintText">
          Only the outline becomes 3D. Look for missing edges or extra shadows. A second view can give you a
          more accurate shape.
        </p>
      )}
      <div className="actions">
        <button className="secondary" onClick={back}>
          Back to photos
        </button>
        <button className="primary" disabled={!ready} onClick={() => choose({ depth, contrast, fill })}>
          Use my outline <ArrowRight />
        </button>
      </div>
    </div>
  )
}

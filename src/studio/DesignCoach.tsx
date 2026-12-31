import { useEffect, useRef, useState } from 'react'
import { ArrowRight, LoaderCircle, Sparkles, Check, ScanEye, WandSparkles } from 'lucide-react'
import { type Design, type Preferences } from '../contracts'
import { Viewer, views } from '../Viewer'
import type { Model } from '../geometry'
import { enabled, message } from '../Dialogs'
import { measureMesh } from '../analysis'
import { sturdyEnough, type ValidMesh } from '../sculpt/repair'
import { usePrinter } from '../print/Printers'
import { previewModel } from './build'
import { changedRecipe, changes, localChange, matchPart, studioRequest } from './coach'

export function DesignCoach({
  design,
  built,
  prefs,
  start,
  keep,
  manual,
  settings,
}: {
  design: Design
  built?: Model
  prefs: Preferences
  start: string
  keep: (m: Model) => void
  manual: () => void
  settings: (brief: string) => void
}) {
  const { printer } = usePrinter()
  const forms = design.sculpt!.forms
  const [index, choose] = useState(matchPart(forms, start) ?? 0)
  const [before, original] = useState<ValidMesh>()
  const [after, setAfter] = useState<ValidMesh>()
  const [showAfter, compare] = useState(true)
  const [busy, work] = useState('Checking the current model…')
  const [error, fail] = useState('')
  const [note, tell] = useState('')
  const [brief, ask] = useState(start.slice(0, 900))
  const [sheet, showSheet] = useState('')
  const active = useRef(new AbortController())
  useEffect(() => {
    const controller = (active.current = new AbortController())
    void (async () => {
      try {
        const model = built || (await previewModel(design, controller.signal))
        if (!controller.signal.aborted) original({ model, stats: measureMesh(model) })
      } catch (e) {
        if (!controller.signal.aborted) fail(message(e))
      } finally {
        if (!controller.signal.aborted) work('')
      }
    })()
    return () => controller.abort()
  }, [built, design])
  const preview = async (
    create: () => { design: Design; note: string } | Promise<{ design: Design; note: string }>,
    paid = false,
  ) => {
    const { signal } = active.current
    if (!before || busy || signal.aborted) return
    work(paid ? 'SubQ is comparing six angles…' : 'Checking your change…')
    fail('')
    tell('')
    setAfter(undefined)
    showSheet('')
    try {
      const next = await create()
      if (signal.aborted) return
      if (!changedRecipe(design, next.design))
        throw Error('The shapes stayed the same. Try a different change.')
      work('Building your new version…')
      const model = await previewModel(next.design, signal)
      if (signal.aborted) return
      const result = { model, stats: measureMesh(model) }
      if (paid && !sturdyEnough(before, result))
        throw Error('That suggestion changed the base or overall volume too much. Try one smaller change.')
      setAfter(result)
      tell(next.note)
      compare(true)
    } catch (e) {
      if (!signal.aborted) fail(message(e).slice(0, 400))
    } finally {
      if (!signal.aborted) work('')
    }
  }
  const checkSheet = () => {
    try {
      if (before) {
        showSheet(views(before.model))
        compare(false)
      }
    } catch {
      fail('I could not draw all six angles. Try closing other previews.')
    }
  }
  const current = showAfter && after ? after : before
  const checked = current?.stats
  const form = forms[index]
  const suggest = () =>
    preview(async () => {
      const req = studioRequest(before!, brief, sheet, printer.nozzle)
      const reply = await window.studio.refine(req)
      return { design: reply.design, note: reply.observation + ' ' + reply.change }
    }, true)
  return (
    <section className="designCoach">
      <h2>
        <WandSparkles />
        Design coach
      </h2>
      <div className="labLayout">
        <div className="labFocus">
          <div className="labPreview">
            {sheet ? (
              <img alt="The six views for SubQ" src={sheet} />
            ) : (
              current && <Viewer model={current.model} inspect />
            )}
            {busy && (
              <div className="busy">
                <LoaderCircle className="spin" />
                {busy}
              </div>
            )}
          </div>
          {after && !sheet && (
            <div className="lensTabs">
              <button aria-pressed={!showAfter} onClick={() => compare(false)}>
                Original
              </button>
              <button aria-pressed={showAfter} onClick={() => compare(true)}>
                New version
              </button>
            </div>
          )}
          {checked && (
            <div className="coachStats">
              <span>
                <b>{checked.count.toLocaleString()}</b> triangles
              </span>
              <span>
                <b>{Math.round(checked.footprint)} mm²</b> on the plate
              </span>
              <span>
                <b>{checked.balance ? +checked.balance.margin.toFixed(1) + ' mm' : 'Unknown'}</b> balance
                margin
              </span>
            </div>
          )}
          {checked && (
            <p className="coachNote">
              Balance assumes even weight.{' '}
              {checked.tiny || !checked.balance || checked.balance.margin < 2
                ? 'Try flatter, wider feet.'
                : 'Check the first layer and supports in your slicer.'}
            </p>
          )}
          {after && !sheet && (
            <button className="primary" disabled={!showAfter || !!sheet} onClick={() => keep(after.model)}>
              <Check />
              Keep this version
            </button>
          )}
        </div>
        <aside className="coachEdits">
          {sheet ? (
            <h3>Check the original model</h3>
          ) : (
            <>
              {error && (
                <div role="alert" className="error">
                  {error} Your original is safe.
                </div>
              )}
              {note && (
                <div role="status" className="note">
                  {note}
                </div>
              )}
              <h3>Try one change on this PC</h3>
              <select aria-label="Pick a detail" value={index} onChange={(e) => choose(+e.target.value)}>
                {forms.map((f, i) => (
                  <option key={i} value={i}>
                    {f.label}
                    {f.mirrorX ? ' · both sides' : ''}
                  </option>
                ))}
              </select>
              <div className="coachQuick">
                {changes
                  .filter((change) => 'size' in form || !['Wider', 'Taller'].includes(change))
                  .map((change) => (
                    <button
                      key={change}
                      disabled={!!busy || !before}
                      onClick={() =>
                        preview(() => ({
                          design: localChange(design, index, change),
                          note:
                            form.label +
                            ' · ' +
                            change.toLowerCase() +
                            '. The whole model still fits ' +
                            design.size +
                            ' mm.',
                        }))
                      }
                    >
                      {change}
                    </button>
                  ))}
              </div>
              <button
                className="secondary"
                disabled={!before || !!busy}
                onClick={() =>
                  preview(() => ({
                    design: { ...design, smoothCurves: !design.smoothCurves },
                    note: design.smoothCurves
                      ? 'Standard curves use fewer triangles.'
                      : 'A finer mesh makes round surfaces smoother. Check the outline and tiny features.',
                  }))
                }
              >
                {design.smoothCurves ? 'Try standard curves' : 'Try smoother curves'}
              </button>
              <button className="coachManual" disabled={!!busy} onClick={manual}>
                Edit every part <ArrowRight />
              </button>
              <hr />
            </>
          )}
          <h3>
            <Sparkles />
            Ask SubQ for a change
          </h3>
          <textarea
            aria-label="Describe a model change"
            placeholder={'Try “Make the ' + form.label.toLowerCase() + ' a little bigger”'}
            maxLength={900}
            value={brief}
            onChange={(e) => ask(e.target.value)}
          />
          {enabled(prefs, 'subq') ? (
            sheet ? (
              <>
                <p>
                  SubQ will receive this request, six model views, the editable shapes and measurements. This
                  uses one paid call.
                </p>
                <button className="primary" disabled={!!busy || !brief.trim()} onClick={suggest}>
                  Send to SubQ
                </button>
                <button onClick={() => showSheet('')}>Back to 3D</button>
              </>
            ) : (
              <button
                className="secondary"
                disabled={!!busy || !before || !brief.trim()}
                onClick={checkSheet}
              >
                <ScanEye />
                Review six views first
              </button>
            )
          ) : (
            <button className="secondary" disabled={!!busy} onClick={() => settings(brief)}>
              Set up SubQ
            </button>
          )}
        </aside>
      </div>
    </section>
  )
}

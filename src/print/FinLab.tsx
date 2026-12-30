import { useEffect, useRef, useState, useMemo } from 'react'
import { Layers, X, Download, ChevronRight } from 'lucide-react'
import type { Model } from '../geometry'
import { Viewer } from '../Viewer'
import { usePrinter } from './Printers'
import { isStock, slicerName } from './profiles'
import { poses, trialAllowed, type Pose, type FinTrial, type FinStats } from './fins'
import { packMesh, unpack } from '../remix/transport'
import { processJob, sendCopy } from '../remix/client'
import './finLab.css'

export function FinButton({ model, disabled }: { model: Model; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const { printer, damaged } = usePrinter()
  const reason = !model.stlSolid
    ? 'Fins need one joined part. Keep moving pieces separate and use your slicer.'
    : !model.stlSolid.index || model.stlSolid.index.count > 300000
      ? 'Fins need a simpler solid with up to 100,000 triangles.'
      : damaged
        ? 'Check your printer profile before trying fins.'
        : ![0.2, 0.25, 0.4, 0.6].includes(printer.nozzle)
          ? 'Fin trials use 0.2, 0.25, 0.4 or 0.6 mm nozzles.'
          : ''
  if (reason) return <p className="hintText">{reason}</p>
  return (
    <>
      <button className="finOpen" disabled={disabled} onClick={() => setOpen(true)}>
        <Layers />
        <span>
          Try support fins<small>Hold up a ledge while it prints</small>
        </span>
        <ChevronRight />
      </button>
      {open && (
        <FinLab
          key={printer.id + printer.nozzle + model.stlSolid!.uuid}
          model={model}
          close={() => setOpen(false)}
        />
      )}
    </>
  )
}

function stability(s: FinStats) {
  if (s.margin === null) return 'No flat base found'
  if (Math.abs(s.margin) < 0.05) return 'At the edge'
  return Math.abs(s.margin).toFixed(1) + ' mm ' + (s.margin > 0 ? 'inside' : 'outside')
}
function FinLab({ model, close }: { model: Model; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { printer } = usePrinter()
  const [pose, choose] = useState<Pose>('flat')
  const [result, setResult] = useState<FinTrial>()
  const [warning, fail] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [coupon, practice] = useState(false)
  const [showFins, toggle] = useState(true)
  const change = (key: Pose, sample: boolean) => {
    choose(key)
    practice(sample)
    setResult(undefined)
    fail('')
    setNotice('')
    toggle(true)
    confirm(false)
  }
  const [checked, confirm] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => {
      controller.current?.abort()
      dialog.close()
    }
  }, [])
  useEffect(() => {
    const task = new AbortController()
    processJob(
      { kind: 'fins', solid: coupon ? 'coupon' : packMesh(model.stlSolid!), pose, printer },
      task.signal,
    )
      .then((data) => {
        if (!task.signal.aborted) setResult({ ...data, model: unpack(data.model) })
      })
      .catch(() => {
        if (!task.signal.aborted)
          fail(
            'This angle didn’t pass the mesh and printer checks. Try another angle or use regular supports.',
          )
      })
    return () => task.abort()
  }, [model, pose, printer, coupon])
  const shown = result?.model
  const visible = useMemo(
    () =>
      shown && !showFins
        ? { ...shown, parts: shown.parts.slice(0, 1), stlSolid: shown.parts[0].geometry }
        : shown,
    [shown, showFins],
  )
  const ready = result && trialAllowed(result)
  const save = async (format: 'stl' | 'flash') => {
    if (!visible || !ready || !checked || saving) return
    const task = (controller.current = new AbortController())
    setSaving(true)
    setNotice('')
    try {
      const ok = await sendCopy(
        {
          ...visible,
          name:
            (showFins ? 'Fin trial' : 'Plain trial') +
            ' - ' +
            pose +
            ' - ' +
            (coupon ? 'Test ledge' : model.name),
        },
        format,
        printer,
        true,
        task.signal,
      )
      setNotice(
        ok
          ? format === 'flash'
            ? 'Opened a copy. Check the layers in Flash Studio.'
            : (showFins ? 'Fin copy' : 'Plain copy') + ' saved. Bring it into your slicer at 100% scale.'
          : format === 'flash'
            ? 'Flash Studio could not open. Save the STL instead.'
            : 'Save canceled.',
      )
    } catch {
      setNotice('Couldn’t save the copy. Use a new file name and try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <dialog
      className="dialog wide finLab"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <button className="round close" aria-label="Close fin trial" onClick={close}>
        <X />
      </button>
      <h2>
        <Layers /> Try support fins
      </h2>
      <p>
        Where will your part bend? Try a tilt to change how layers cross that spot. A tilt can help or hurt.
      </p>
      <div className="finPoses" role="group" aria-label="Print angle">
        {(Object.keys(poses) as Pose[]).map((key) => (
          <button
            key={key}
            aria-pressed={key === pose}
            disabled={saving}
            onClick={() => {
              if (key === pose) return
              change(key, coupon)
            }}
          >
            {poses[key]}
          </button>
        ))}
        <button
          className="finPractice"
          disabled={saving}
          aria-pressed={coupon}
          onClick={() => change('flat', !coupon)}
        >
          {coupon ? 'Back to my model' : 'Try a test piece'}
        </button>
      </div>
      <div className="finGrid">
        <div>
          <div className="finView">
            {visible ? (
              <Viewer model={visible} />
            ) : (
              <p role="status">{warning || 'Looking for places to add fins…'}</p>
            )}
          </div>
          {!!result?.fins.length && (
            <button
              className="secondary full"
              disabled={saving}
              onClick={() => {
                setNotice('')
                toggle(!showFins)
              }}
            >
              {showFins ? 'Hide orange fins' : 'Show orange fins'}
            </button>
          )}
        </div>
        <div className="finInfo" aria-live="polite">
          <strong>
            {coupon ? '32 mm test ledge · ' : ''}
            {printer.name} · {printer.nozzle} mm nozzle
          </strong>
          {result && (
            <>
              <p className="finCount">
                {result.fins.length
                  ? result.fins.length +
                    (result.fins.length === 1 ? ' fin · ' : ' fins · ') +
                    result.fins.reduce((n, f) => n + f.teeth.length, 0) +
                    ' tiny teeth'
                  : 'No clear spot for fins'}
              </p>
              {result.fins.length ? (
                <p>
                  Wide feet hold the thin orange walls down. Only the teeth touch the model. Look for room to
                  break them away.
                </p>
              ) : (
                <p>
                  Fins need an open path from a ledge to the plate. Check for other overhangs in{' '}
                  {slicerName(printer)}.
                </p>
              )}
              <div className="finMeasure">
                <span>Plate contact</span>
                <b>
                  {Math.round(result.bare.footprint)}
                  {result.withFins ? ' → ' + Math.round(result.withFins.footprint) : ''} mm²
                </b>
                {pose !== 'flat' && (
                  <>
                    <span>Tilted alone</span>
                    <b>{stability(result.bare)}</b>
                  </>
                )}
                {result.withFins && (
                  <>
                    <span>With fins</span>
                    <b>{stability(result.withFins)}</b>
                  </>
                )}
                <span>Finished model</span>
                <b>{stability(result.finished)}</b>
              </div>
              <p>
                These estimates use solid plastic and the finished model’s original pose. Check early layers
                too. Fins only help once the teeth connect.
              </p>
              {(result.finished.margin ?? 0) <= 0 && (
                <p className="finCaution">
                  It may tip after removal. Widen the real base if it needs to stand.
                </p>
              )}
              {result.fins.length > 0 && !ready && (
                <p className="finCaution">These fins may tip with the part. Try a different angle.</p>
              )}
            </>
          )}
        </div>
      </div>
      {ready && (
        <>
          <div className="finSteps">
            <b>Compare two slices with a grown-up</b>
            <ol>
              <li>
                Hide the fins for a plain copy at this angle. Slice it with regular supports. Note time and
                grams.
              </li>
              <li>
                In the fin copy only, try turning off automatic supports. Check the feet, walls, teeth and
                every new layer. If anything starts in midair, use regular supports or change the angle.
              </li>
              <li>
                Test a small piece first. Let it cool and ask an adult to help remove the fins. Keep teeth
                away from moving parts and delicate details.
              </li>
            </ol>
            <label>
              <input
                type="checkbox"
                checked={checked}
                disabled={saving}
                onChange={(e) => confirm(e.target.checked)}
              />{' '}
              I’ll check the layers. This is a one-color test copy.
            </label>
          </div>
          <div className="actions">
            <button className="secondary" disabled={!checked || saving} onClick={() => save('stl')}>
              <Download />
              {showFins ? 'Save fin STL' : 'Save plain STL'}
            </button>
            {isStock(printer) && (
              <button className="primary" disabled={!checked || saving} onClick={() => save('flash')}>
                {showFins ? 'Open fin copy in Flash Studio' : 'Open plain copy in Flash Studio'}
              </button>
            )}
          </div>
          <p className="hintText" role="status">
            {notice ||
              (saving
                ? 'Preparing a copy…'
                : isStock(printer)
                  ? 'The Flash Studio copy starts with PLA and automatic supports on. Your original stays the same.'
                  : 'Import at 100% scale and choose the matching printer and filament in your slicer.')}
          </p>
        </>
      )}
    </dialog>
  )
}

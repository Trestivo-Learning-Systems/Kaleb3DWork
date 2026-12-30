import { nozzleAdvice } from './print/nozzle'
import { PrinterFit, Printers, usePrinter } from './print/Printers'
import { isStock, printerSpecs } from './print/profiles'
import { UpdatePanel } from './UpdatePanel'
import { canAddBase, addBase } from './sculpt/base'
import { practice } from './sculpt/examples'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChevronRight,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  ShieldCheck,
  Trash2,
  X,
  Check,
  Layers,
  Camera,
  LockKeyhole,
  Box,
  Lightbulb,
  ScanEye,
  Download,
  LoaderCircle,
  FileImage,
  Printer,
} from 'lucide-react'
import type { Capture, Design, Preferences, Provider } from './contracts'
import { models } from '../desktop/ai/models'
import { concept } from './concept'
import { jpeg, type Project, type Save } from './storage'
import { measureMesh } from './analysis'
import type { Model } from './geometry'
import { views } from './Viewer'
import { FinButton } from './print/FinLab'

export const labels: Record<Provider | 'offline' | 'web', string> = {
  subq: 'SubQ',
  openai: 'OpenAI',
  claude: 'Claude',
  gemini: 'Gemini',
  offline: 'Local',
  web: 'Wikipedia',
}
export const message = (error: unknown) =>
  error instanceof Error
    ? error.message.replace(/^Error invoking remote method .*?: (Error: )?/, '')
    : 'Please try again.'
export const enabled = (prefs: Preferences, p: Provider) => !prefs.offline && prefs.connected.includes(p)
export function Modal({
  children,
  close,
  wide = false,
  raw = false,
}: {
  children: ReactNode
  close: () => void
  wide?: boolean
  raw?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={raw ? 'bare' : wide ? 'dialog wide' : 'dialog'}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect()
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close()
        }
      }}
    >
      {!raw && (
        <button className="round close" aria-label="Close" onClick={close}>
          <X />
        </button>
      )}
      {children}
    </dialog>
  )
}
export function Settings({
  prefs,
  done,
  browse,
}: {
  prefs: Preferences
  done: (p: Preferences) => void
  browse: () => void
}) {
  const { printer } = usePrinter()
  const [provider, setProvider] = useState(prefs.provider),
    [model, setModel] = useState(prefs.model)
  const [offline, setOffline] = useState(prefs.offline),
    [key, setKey] = useState(''),
    [show, reveal] = useState(false)
  const [remove, setRemove] = useState(false),
    [error, setError] = useState(''),
    [waiting, setWaiting] = useState(false)
  const active = prefs.connected.includes(provider)
  const temporary = prefs.temporary?.includes(provider)
  const [sessionOnly, setSessionOnly] = useState(!active || !!temporary)
  const save = async () => {
    setWaiting(true)
    try {
      const next = await window.studio.update({
        provider,
        model,
        offline,
        remove,
        key: key || undefined,
        sessionOnly: !!key && sessionOnly,
      })
      done(next)
    } catch (e) {
      setError(message(e))
    } finally {
      setKey('')
      reveal(false)
      setWaiting(false)
    }
  }
  return (
    <>
      <h2>
        <KeyRound /> Studio settings
      </h2>
      <p>
        Grown-ups manage online AI and paid credits. Use a temporary key while you work together, then close
        the app.
      </p>
      {prefs.recovered && (
        <p className="error" role="alert">
          The settings file was damaged. Paid AI is paused. Saving settings keeps a backup. Ask a grown-up to
          reconnect any keys.
        </p>
      )}
      <div className="twocol">
        <label>
          AI helper
          <select
            value={provider}
            onChange={(e) => {
              const p = e.target.value as Provider
              setProvider(p)
              setModel(models[p][0])
              setSessionOnly(!prefs.connected.includes(p) || !!prefs.temporary?.includes(p))
              setKey('')
              reveal(false)
              setRemove(false)
            }}
          >
            {(Object.keys(models) as Provider[]).map((p) => (
              <option key={p} value={p}>
                {p === 'subq' ? 'Subquadratic' : labels[p]}
                {prefs.temporary?.includes(p)
                  ? ' · until close'
                  : prefs.connected.includes(p)
                    ? ' · saved'
                    : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Model
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            {models[provider].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="keyTitle">
        <b>{labels[provider]} key</b>
        {active && (
          <span className="smallBadge">
            <LockKeyhole size={14} />{' '}
            {remove ? 'Will be removed' : temporary ? 'Until app closes' : 'Saved securely'}
          </span>
        )}
      </div>
      <div className="secret">
        <input
          aria-label="New API key"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="new-password"
          type={show ? 'text' : 'password'}
          value={key}
          onBlur={() => reveal(false)}
          placeholder={active ? 'Leave empty to keep the current key' : 'Paste a new key'}
          disabled={remove}
          onChange={(e) => {
            setKey(e.target.value)
            if (!e.target.value) reveal(false)
          }}
        />
        <button
          disabled={!key}
          className="round"
          aria-label="Show new key"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => reveal(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
        {active && (
          <button
            className="round"
            title={remove ? 'Keep saved key' : 'Remove saved key on save'}
            onClick={() => {
              setRemove(!remove)
              setKey('')
              reveal(false)
            }}
          >
            {remove ? <Check /> : <Trash2 />}
          </button>
        )}
      </div>
      {key && (
        <label className="check">
          <input type="checkbox" checked={sessionOnly} onChange={(e) => setSessionOnly(e.target.checked)} />
          {active && !temporary
            ? 'Replace saved key and forget it when the app closes'
            : 'Forget this key when the app closes'}
        </label>
      )}
      <p className="fine">
        <ShieldCheck size={16} />{' '}
        {key && sessionOnly
          ? 'This key stays encrypted in memory for this session.'
          : 'Keys are encrypted for this Windows account. Only new entries can be shown.'}
      </p>
      <label className="check">
        <input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} /> Pause all
        paid AI calls
      </label>
      <p className="hintText">
        Design and Ask share words, recent chat, nozzle size and design data. Explore searches Wikipedia.
        Local pictures work offline. SubQ can plan drawings and review shared images. OpenAI photos are
        optional.
      </p>
      <hr />
      <details className="printerSettings">
        <summary>
          <Printer />
          Printer profiles · {printer.name}
          <ChevronRight />
        </summary>
        <Printers />
      </details>
      <button className="rowLink" onClick={browse}>
        <Printer /> {prefs.flash.installed ? 'Change Flash Studio location' : 'Find Flash Studio'}
        <ChevronRight />
      </button>
      {error && <p className="error">{error}</p>}
      <button className="primary full" disabled={waiting} onClick={save}>
        Save settings
      </button>
      <hr />
      <UpdatePanel />
    </>
  )
}
export function Photos({
  dino,
  local,
  draw,
  example,
  initial,
  prefs,
  select,
  settings,
}: {
  dino: () => void
  local: () => void
  draw: () => void
  example: (project: Project) => void
  initial: string
  prefs: Preferences
  select: (url: string, brief: string) => void
  settings: () => void
}) {
  const [brief, write] = useState(initial),
    [waiting, setWaiting] = useState(false),
    [error, setError] = useState('')
  const make = async () => {
    setWaiting(true)
    try {
      select(await window.studio.photo(brief), brief)
    } catch (e) {
      setError(message(e))
    } finally {
      setWaiting(false)
    }
  }
  return (
    <>
      <h2>
        <Camera /> Start with a photo
      </h2>
      <div className="choosePhotoActions">
        <button className="primary" onClick={local} disabled={waiting}>
          <Camera />
          Create on this PC
        </button>
        <button className="secondary" onClick={draw} disabled={waiting}>
          <FileImage />
          Draw with SubQ <ChevronRight />
        </button>
      </div>
      <p className="hintText">
        Create a photo-style picture offline or ask SubQ for an editable illustration.
      </p>
      <label className="secondary full choose">
        <ImagePlus /> Choose a picture from this PC
        <input
          disabled={waiting}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f)
              try {
                select(await jpeg(f), brief)
              } catch (ex) {
                setError(message(ex))
              }
          }}
        />
      </label>
      <p className="hintText">
        Keep private details out of any picture you share. You can edit the picture before drafting it in 3D.
      </p>

      <button className="secondary full" onClick={dino} disabled={waiting}>
        <Camera /> Dino spin · 12 practice pictures
      </button>
      <hr />
      <b>Practice with a SubQ draft</b>
      <div className="practice">
        {practice.map((item, i) => (
          <button
            key={i}
            disabled={waiting}
            onClick={() => example(structuredClone(item))}
            aria-label={['Try dinosaur', 'Try biplane', 'Try submarine'][i]}
          >
            <img src={item.reference} alt="" />
            <span>
              {['Try dinosaur', 'Try biplane', 'Try submarine'][i]}
              <small>Works offline</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <hr />
      <details className="photoGenerate">
        <summary>Make a photo with OpenAI</summary>
        <p>
          Describe just one object. Think about who will use it, what shape it has and which parts need to be
          strong.
        </p>
        <textarea
          className="field"
          value={brief}
          maxLength={1100}
          onChange={(e) => write(e.target.value)}
          placeholder="A tiny castle with round towers and a wide base for my board game."
        />
        {enabled(prefs, 'openai') ? (
          <button className="primary full" disabled={!brief.trim() || waiting} onClick={make}>
            {waiting ? (
              <>
                <LoaderCircle className="spin" />
                Making your photo…
              </>
            ) : (
              <>
                <FileImage />
                Create photo with OpenAI
              </>
            )}
          </button>
        ) : (
          <button className="secondary full" onClick={settings}>
            Set up OpenAI for photo creation <ChevronRight />
          </button>
        )}
        <p className="hintText">
          This sends your description to OpenAI and uses image credits. Design can make a local picture
          without a photo key.
        </p>
      </details>
      {error && <p className="error">{error}</p>}
    </>
  )
}
export function ScreenHelp({ prefs, settings }: { prefs: Preferences; settings: () => void }) {
  const { printer } = usePrinter()
  const [pic, show] = useState<Capture>(),
    [text, write] = useState('What should I click next?'),
    [reply, setReply] = useState(''),
    [busy, setBusy] = useState(false)
  const capture = async () => {
    try {
      setBusy(true)
      show(await window.studio.capture())
      setReply('')
    } catch (e) {
      setReply(message(e))
    } finally {
      setBusy(false)
    }
  }
  const send = async () => {
    if (!pic) return
    setBusy(true)
    try {
      setReply(
        await window.studio.guide(
          pic.id,
          (isStock(printer) ? 'AD5X. ' : 'Custom printer, ' + printerSpecs(printer) + '. ') + text,
        ),
      )
    } catch (e) {
      setReply(message(e))
    } finally {
      show(undefined)
      setBusy(false)
    }
  }
  return (
    <>
      <h2>
        <ScanEye /> Help with my screen
      </h2>
      <p>
        Open Flash Studio and close anything private there. Preview one window, check it, then choose whether
        to share the picture, your question and printer specifications with SubQ.
      </p>
      {pic && (
        <>
          <img className="reviewSheet" src={pic.image} alt="Check this window before sharing" />
          <input className="field" value={text} maxLength={500} onChange={(e) => write(e.target.value)} />
        </>
      )}
      {reply && <p className="note">{reply}</p>}
      {!enabled(prefs, 'subq') ? (
        <button className="secondary full" onClick={settings}>
          Set up SubQ <ChevronRight />
        </button>
      ) : pic ? (
        <button className="primary full" disabled={busy || !text.trim()} onClick={send}>
          Share this picture with SubQ
        </button>
      ) : (
        <button className="primary full" disabled={busy} onClick={capture}>
          Preview Flash Studio window
        </button>
      )}
      <p className="hintText">Only a still picture. You stay in control of every click.</p>
    </>
  )
}
function Balance({
  stats,
  width,
  depth,
}: {
  stats: ReturnType<typeof measureMesh>
  width: number
  depth: number
}) {
  const b = stats.balance
  if (!b) return <p>I couldn’t find a flat base to check. Try adding a flat foot.</p>
  const side = Math.max(width, depth) * 1.23
  return (
    <details className="balance">
      <summary>Could it tip over?</summary>
      <div>
        <svg
          role="img"
          aria-label="Top view with the weight center over the support area"
          viewBox={[-side / 2, -side / 2, side, side].join(' ')}
        >
          <rect
            x={-width / 2}
            y={-depth / 2}
            width={width}
            height={depth}
            fill="none"
            stroke="#9eb4c4"
            strokeDasharray={side * 0.04}
            strokeWidth={side * 0.01}
          />
          <polygon
            points={b.hull.map(([x, y]) => x + ',' + -y).join(' ')}
            fill="#8ce5cf"
            stroke="#138977"
            strokeWidth={side * 0.012}
          />
          <circle
            cx={b.cx}
            cy={-b.cy}
            r={side * 0.043}
            fill="#17344b"
            stroke="#fff"
            strokeWidth={side * 0.012}
          />
        </svg>
        <div>
          <p>
            Imagine a solid model. Looking down, the dark dot shows where its weight balances. Green joins the
            points touching the table.
          </p>
          <p>
            <b>
              {b.margin > 0
                ? 'The dot is about ' + b.margin.toFixed(1) + ' mm inside the edge.'
                : 'The dot is on or outside the edge.'}
            </b>{' '}
            {b.margin < b.height * 0.32
              ? 'Try a wider base or a shorter top.'
              : 'A wide base and a low center help it stand.'}{' '}
            Hollow spaces in a print can change the balance.
          </p>
        </div>
      </div>
    </details>
  )
}
export function Checkup({
  applyBase,
  model,
  prefs,
  settings,
  start,
  reference,
}: {
  applyBase: (model: Model) => void
  model: Model
  prefs: Preferences
  settings: () => void
  start: () => void
  reference?: string
}) {
  const { printer } = usePrinter()
  const [candidate, preview] = useState<Awaited<ReturnType<typeof addBase>>>()
  const [building, build] = useState(false)
  const suggest = async () => {
    build(true)
    setReply('')
    await new Promise((resolve) => setTimeout(resolve, 60))
    try {
      preview(await addBase(model))
    } catch {
      setReply('A wider base didn’t pass all the checks. Try moving the feet under the heavy parts.')
    } finally {
      build(false)
    }
  }
  const [data, setData] = useState<{ sheet: string; stats: ReturnType<typeof measureMesh> }>()
  const [reply, setReply] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setData({ sheet: views(model), stats: measureMesh(model) })
      } catch {
        setReply('The views could not be checked. Try building your model again.')
      }
    }, 45)
    return () => clearTimeout(t)
  }, [model])
  const review = async () => {
    if (!data) return
    setBusy(true)
    try {
      const prompt =
        'Printer specifications: ' +
        printerSpecs(printer) +
        '. Consider details and strength with this nozzle. ' +
        nozzleAdvice(printer.nozzle) +
        ' Model: ' +
        model.design.name +
        '. Overall width, depth, height in mm: ' +
        model.dimensions.map((n) => n.toFixed(1)).join(', ') +
        '. Estimated plate contact ' +
        data.stats.footprint.toFixed(0) +
        ' square mm. Estimated uniform solid balance margin in mm (negative is outside base): ' +
        (data.stats.balance?.margin.toFixed(1) ?? 'unknown') +
        '. Downward projected area (rough estimate in square mm): ' +
        data.stats.overhang.toFixed(1) +
        '. Goal: ' +
        (reference || model.design.kind) +
        '. Tell me what to improve for durability.'
      setReply(await window.studio.review(data.sheet, prompt))
    } catch (e) {
      setReply(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <h2>
        <ScanEye /> Look from every side
      </h2>
      {data ? (
        <div className="inspection">
          <img
            className="reviewSheet"
            src={data.sheet}
            alt="The mesh from the front, right, back, left, top and an angle"
          />
          <div>
            <strong className="ok">
              <Check /> Mesh checked
            </strong>
            <p>
              {model.dimensions.map((x) => +x.toFixed(1)).join(' × ')} mm
              <br />
              {data.stats.count.toLocaleString()} triangles
            </p>
            <PrinterFit dimensions={model.dimensions} />
            <p>
              <strong>{printer.nozzle} mm nozzle</strong> · {nozzleAdvice(printer.nozzle)}
            </p>
            <h3>Will it hold up?</h3>
            {data.stats.summary.map((s, i) => (
              <div key={i} className="point">
                {s}
              </div>
            ))}
          </div>
        </div>
      ) : (
        !reply && <p>Inspecting the mesh…</p>
      )}
      {data &&
        canAddBase(model) &&
        (!data.stats.balance || data.stats.balance.margin <= 4 || data.stats.tiny) && (
          <div className="baseTest">
            {candidate ? (
              <>
                <img src={views(candidate.model)} alt="New base from six angles" />
                <div>
                  <b>Try a wider landing</b>
                  <p>
                    Estimated balance margin{' '}
                    {candidate.before !== undefined ? candidate.before.toFixed(1) + ' → ' : ''}
                    {candidate.after.toFixed(1)} mm. A bigger positive number gives the weight more room
                    inside the feet. This solid base will print with the model.
                  </p>
                  <div className="actions">
                    <button className="secondary" onClick={() => preview(undefined)}>
                      Skip
                    </button>
                    <button className="primary" onClick={() => applyBase(candidate.model)}>
                      Keep base
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <span>
                  {data.stats.balance && data.stats.balance.margin <= 0
                    ? 'This could tip over.'
                    : 'Would wider feet help?'}
                </span>
                <button className="secondary" disabled={busy || building} onClick={suggest}>
                  {building ? 'Checking…' : 'Try a display base'}
                </button>
              </>
            )}
          </div>
        )}
      {data && <Balance stats={data.stats} width={model.dimensions[0]} depth={model.dimensions[1]} />}
      {data && !candidate && <FinButton model={model} disabled={busy || building} />}
      {reply && <p className="note">{reply}</p>}
      <p className="hintText">
        These checks are estimates. Check the slice and test the printed part with a grown-up.
      </p>
      <div className="actions">
        <button
          className="secondary"
          disabled={!data || busy || !!candidate || building}
          onClick={enabled(prefs, 'subq') ? review : settings}
        >
          <ScanEye />
          {busy ? 'Looking…' : enabled(prefs, 'subq') ? 'Share views with SubQ' : 'Set up SubQ review'}
        </button>
        <button disabled={!data || !!candidate || building} className="primary" onClick={start}>
          {printer.slicer === 'flash' ? 'Flash Studio guide' : 'Print guide'} <ChevronRight />
        </button>
      </div>
    </>
  )
}
export function Saved({
  onCopies,
  clear,
  list,
  open,
  remove,
}: {
  onCopies: () => void
  clear: () => void
  list: Save[]
  open: (s: Project) => void
  remove: (id: string) => void
}) {
  const [confirm, ask] = useState('')
  return (
    <>
      <h2>
        <Layers /> My builds
      </h2>
      <button className="secondary" onClick={onCopies}>
        My model copies
      </button>
      <p>
        {list.length
          ? 'Pick a picture to keep working on it. Each saved copy stays on this PC.'
          : 'Press Save in the studio to keep your first idea here.'}
      </p>
      <details className="photoGenerate">
        <summary>Clear my current work</summary>
        <p>
          This PC remembers the current draft and photos when you close the app. Clear them and the undo list
          here. Saved copies below stay where they are.
        </p>
        <button className="secondary" onClick={() => (confirm === 'working' ? clear() : ask('working'))}>
          {confirm === 'working' ? 'Clear draft now' : 'Clear current draft'}
        </button>
      </details>
      <div className="savedGrid">
        {list.map((s) => (
          <div key={s.id}>
            <button onClick={() => open(s.project)}>
              <img
                loading="lazy"
                src={
                  s.project.photo ||
                  (s.project.design.kind === 'tile' || s.project.trace
                    ? s.project.reference
                    : concept(s.project.design, 170))
                }
                alt=""
              />
              <b>{s.project.design.name}</b>
              <small>{new Date(s.date).toLocaleString()}</small>
            </button>
            <button
              aria-label="Delete saved copy"
              onClick={() => (confirm === s.id ? remove(s.id) : ask(s.id))}
            >
              <Trash2 size={14} />
              {confirm === s.id ? 'Delete this copy?' : 'Remove'}
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
export function Enhancements({
  design,
  advice,
  ask,
  local,
  challenge,
}: {
  design: Design
  advice: string[]
  ask: () => void
  local: () => void
  challenge: string
}) {
  return (
    <>
      <h2>
        <Lightbulb /> {advice[0]}
      </h2>
      <p className="note">{advice[1]}</p>
      <h3>Try one change</h3>
      <p>{challenge}</p>
      {design.kind !== 'custom' && (
        <button className="secondary full" onClick={local}>
          Try a change locally <Box />
        </button>
      )}
      <hr />
      <h3>Ask your design buddy</h3>
      <p>“{advice[2]}”</p>
      <button className="primary full" onClick={ask}>
        Use this prompt <ChevronRight />
      </button>
      <p className="hintText">
        Tell it how you plan to use the object. Compare the new picture and undo the change if you prefer your
        first idea.
      </p>
    </>
  )
}
export function Export({
  built,
  deliver,
}: {
  built?: Model
  deliver: (format: '3mf' | 'stl' | 'picture', single?: boolean) => void
}) {
  const { printer, damaged } = usePrinter()
  return (
    <>
      <h2>
        <Download /> Save a file
      </h2>
      {built && (
        <>
          <PrinterFit dimensions={built.dimensions} />
          <button className="rowLink" disabled={damaged} onClick={() => deliver('3mf')}>
            <Layers /> 3MF model with color parts <ChevronRight />
          </button>
          <button className="rowLink" disabled={damaged} onClick={() => deliver('3mf', true)}>
            <Printer /> {isStock(printer) ? 'One-color AD5X test project' : 'One-color 3MF'} <ChevronRight />
          </button>
          <button className="rowLink" onClick={() => deliver('stl')}>
            <Box /> STL model in one color <ChevronRight />
          </button>
        </>
      )}
      <button className="rowLink" onClick={() => deliver('picture')}>
        <FileImage /> Idea picture as JPG <ChevronRight />
      </button>
      <p>
        {built
          ? !isStock(printer)
            ? 'Portable 3MF keeps the geometry. Pick the matching printer and material in your slicer. Choose one color if there are more colors than spool slots.'
            : 'The 3MF starts with AD5X, 0.4 mm nozzle and PLA settings. Check the actual plate and spool before slicing. Use STL for geometry alone.'
          : 'Build in 3D to save a 3MF or STL too.'}
      </p>
    </>
  )
}

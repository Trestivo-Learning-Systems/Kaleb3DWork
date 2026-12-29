import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  ClipboardCheck,
  Crosshair,
  ExternalLink,
  Flame,
  Info,
  Layers,
  LifeBuoy,
  Link2,
  Printer,
  RotateCcw,
  ShieldCheck,
  Spool as SpoolIcon,
  Thermometer,
  X,
} from 'lucide-react'
import type { Design, FlashInfo, GuideProps, GuideTab } from '../contracts'
import './guide.css'

type Spool = { color: string; brand: string; material: string; diameter: string; nozzle: string; bed: string }
const emptySpool: Spool = { color: '', brand: '', material: '', diameter: '', nozzle: '', bed: '' }
const storageKey = 'kaleb3d.ad5x.spools.v1'
const channels = [1, 2, 3, 4]

function readSpools(): Spool[] {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return channels.map(() => ({ ...emptySpool }))
    const parsed = JSON.parse(raw)
    return channels.map((_, i) => {
      const next = { ...emptySpool }
      for (const key of Object.keys(next) as (keyof Spool)[]) {
        const value = Array.isArray(parsed) ? parsed[i]?.[key] : undefined
        if (typeof value === 'string') next[key] = value.slice(0, 48)
        else if (key === 'diameter' && Number.isFinite(value)) next[key] = String(value)
      }
      return next
    })
  } catch {
    return channels.map(() => ({ ...emptySpool }))
  }
}

export default function Guide({
  colors,
  tab,
  onTab,
  onClose,
  onLaunch,
  onPin,
  pinned,
  design,
  dimensions,
  flash,
  onBrowse,
  onAsk,
  onScreen,
  canLaunch,
}: GuideProps) {
  const [spools, setSpools] = useState<Spool[]>(readSpools)
  const [openChannel, setOpenChannel] = useState(0)
  const [saved, setSaved] = useState(false)
  const [writeFailed, failed] = useState(false)
  const [edited, dirty] = useState(false)
  const [flow, setFlow] = useState<'none' | 'change' | 'first-layer' | 'feed' | 'color'>('none')
  const [launching, setLaunching] = useState(false)
  const [single, setSingle] = useState(false)
  const [slots, assign] = useState<string[]>([])
  const planned = single ? [design.color] : colors
  const chosen = planned.map((_, i) => slots[i]).filter(Boolean)
  const duplicate = chosen.length !== new Set(chosen).size
  const checkMaterial = chosen.some((slot) => {
    const note = spools[Number(slot) - 1]
    return note.material !== 'PLA' || Number(note.diameter.trim().replace(',', '.')) !== 1.75
  })
  const [launchMessage, setLaunchMessage] = useState('')

  useEffect(() => {
    if (!edited) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(spools))
      failed(false)
    } catch {
      setSaved(false)
      failed(true)
      return
    }
    setSaved(true)
    const t = window.setTimeout(() => setSaved(false), 1300)
    return () => window.clearTimeout(t)
  }, [spools, edited])
  const title = useMemo(() => design?.name || 'your model', [design])
  const updateSpool = (index: number, key: keyof Spool, value: string) => {
    assign([])
    dirty(true)
    setSpools((old) => old.map((item, i) => (i === index ? { ...item, [key]: value.slice(0, 48) } : item)))
  }
  const launch = async () => {
    if (!canLaunch) {
      setLaunchMessage('Build your 3D model first, then open it here.')
      return
    }
    setLaunching(true)
    setLaunchMessage('')
    try {
      const ok = await onLaunch(single)
      setLaunchMessage(
        ok
          ? 'Sent to Flash Studio. Check that the whole model appears.'
          : 'Flash Studio could not be opened. Check the app location and try again.',
      )
    } catch {
      setLaunchMessage('Flash Studio could not be opened. Check the app location and try again.')
    } finally {
      setLaunching(false)
    }
  }

  return (
    <section className={`guide ${pinned ? 'guide--pinned' : ''}`} aria-label="AD5X print helper">
      <header className="guide__header">
        <div className="guide__brand">
          <span className="guide__logo">
            <Printer size={19} />
          </span>
          <div>
            <div className="guide__eyebrow">KALEB'S PRINT HELPER</div>
            <h1>AD5X guide</h1>
          </div>
        </div>
        <div className="guide__head-actions">
          <button
            className="guide__icon-btn"
            onClick={() => onPin(!pinned)}
            title={pinned ? 'Unpin guide' : 'Keep guide on top'}
            aria-label={pinned ? 'Unpin guide' : 'Keep guide on top'}
          >
            <Link2 size={17} />
          </button>
          <button className="guide__icon-btn" onClick={onClose} aria-label="Close guide">
            <X size={18} />
          </button>
        </div>
      </header>
      <nav className="guide__tabs" aria-label="Guide sections">
        {(
          [
            ['spools', 'Spools', SpoolIcon],
            ['trouble', 'Help', LifeBuoy],
            ['flash', 'Flash Studio', Layers],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            className={`guide__tab ${tab === id ? 'is-active' : ''}`}
            onClick={() => onTab(id as GuideTab)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      <main key={tab} className="guide__body">
        {tab === 'spools' && (
          <>
            <div className="guide__intro">
              <div>
                <p className="guide__kicker">READY, SET, PRINT</p>
                <h2>Know what’s in each slot</h2>
                <p>Read the spool label together, then save the details here. This stays on this computer.</p>
              </div>
              <div className="guide__orb">
                <SpoolIcon size={25} />
              </div>
            </div>
            <div className="guide__notice">
              <Info size={17} />
              <span>
                Use the temperatures and material profile printed on the spool or recommended by its maker.
                Don’t guess. Ask an adult to check.
              </span>
            </div>
            <div className="guide__channel-list">
              {channels.map((channel, i) => (
                <article className={`guide__channel ${openChannel === i ? 'is-open' : ''}`} key={channel}>
                  <button
                    className="guide__channel-head"
                    onClick={() => setOpenChannel(openChannel === i ? -1 : i)}
                    aria-expanded={openChannel === i}
                  >
                    <span className="guide__channel-number">{channel}</span>
                    <span
                      className="guide__swatch"
                      style={{ backgroundColor: spools[i].color || '#e7edf0' }}
                    />
                    <span className="guide__channel-title">
                      <b>Channel {channel}</b>
                      <small>{spools[i].color || 'Add spool details'}</small>
                    </span>
                    {openChannel === i ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                  </button>
                  {openChannel === i && (
                    <div className="guide__fields">
                      <label>
                        Color name
                        <input
                          value={spools[i].color}
                          onChange={(e) => updateSpool(i, 'color', e.target.value)}
                          placeholder="Example: sky blue"
                        />
                      </label>
                      <label>
                        Brand
                        <input
                          value={spools[i].brand}
                          onChange={(e) => updateSpool(i, 'brand', e.target.value)}
                          placeholder="Read the spool label"
                        />
                      </label>
                      <label>
                        Material
                        <select
                          value={spools[i].material}
                          onChange={(e) => updateSpool(i, 'material', e.target.value)}
                        >
                          <option value="">Choose from the label</option>
                          {['PLA', 'PLA+', 'PETG', 'TPU', 'ABS', 'ASA', 'Other'].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Filament diameter (mm)
                        <input
                          inputMode="decimal"
                          value={spools[i].diameter}
                          onChange={(e) => updateSpool(i, 'diameter', e.target.value)}
                          placeholder="Read the label"
                        />
                      </label>
                      <label>
                        <span>
                          <Thermometer size={13} /> Nozzle temperature (°C)
                        </span>
                        <input
                          inputMode="decimal"
                          value={spools[i].nozzle}
                          onChange={(e) => updateSpool(i, 'nozzle', e.target.value)}
                          placeholder="Use spool maker’s range"
                        />
                      </label>
                      <label>
                        <span>
                          <Flame size={13} /> Bed temperature (°C)
                        </span>
                        <input
                          inputMode="decimal"
                          value={spools[i].bed}
                          onChange={(e) => updateSpool(i, 'bed', e.target.value)}
                          placeholder="Use spool maker’s range"
                        />
                      </label>
                      <p className="guide__micro">
                        <ShieldCheck size={14} /> In Flash Studio, choose the matching filament preset and
                        check its temperatures before slicing.
                      </p>
                    </div>
                  )}
                </article>
              ))}
            </div>
            <div className="guide__saved">
              {writeFailed ? (
                <span role="alert">Could not save these spool notes. Check free space and try again.</span>
              ) : (
                <>
                  <Check size={15} />
                  {saved ? 'Saved on this computer' : 'Your spool notes save automatically'}
                </>
              )}
            </div>
            <div className="guide__card guide__card--mint">
              <h3>
                <RotateCcw size={17} /> Changing a spool?
              </h3>
              <p>Keep fingers away from the hot nozzle. Let the printer do its unload and load steps.</p>
              <button
                className="guide__text-button"
                onClick={() => setFlow(flow === 'change' ? 'none' : 'change')}
              >
                {flow === 'change' ? 'Hide steps' : 'Show the safe steps'} <ArrowRight size={15} />
              </button>
              {flow === 'change' && (
                <ol className="guide__steps">
                  <li>Ask an adult to help and check the spool is the right material.</li>
                  <li>On the printer screen, choose the channel you are changing and tap unload.</li>
                  <li>Wait while the printer heats, cuts, and pulls the old filament back.</li>
                  <li>Put on the new spool. Keep the strand tidy and feed it into that IFS channel.</li>
                  <li>
                    Set the right material and color on screen, then choose load and wait for the purge to
                    finish.
                  </li>
                </ol>
              )}
            </div>
          </>
        )}

        {tab === 'trouble' && (
          <>
            <div className="guide__intro">
              <div>
                <p className="guide__kicker">SMALL STEPS, SAFE HANDS</p>
                <h2>What’s going wrong?</h2>
                <p>Pick what you see. Stop and ask an adult if anything feels hot, stuck, or confusing.</p>
              </div>
              <div className="guide__orb guide__orb--gold">
                <LifeBuoy size={24} />
              </div>
            </div>
            <div className="guide__trouble-grid">
              <button
                className={`guide__trouble ${flow === 'feed' ? 'is-selected' : ''}`}
                onClick={() => setFlow(flow === 'feed' ? 'none' : 'feed')}
              >
                <span className="guide__trouble-icon">
                  <ArrowDown size={19} />
                </span>
                <b>Filament won’t feed</b>
                <small>It stops or the printer says it can’t load.</small>
                <ArrowRight size={16} />
              </button>
              <button
                className={`guide__trouble ${flow === 'first-layer' ? 'is-selected' : ''}`}
                onClick={() => setFlow(flow === 'first-layer' ? 'none' : 'first-layer')}
              >
                <span className="guide__trouble-icon">
                  <Layers size={19} />
                </span>
                <b>Print won’t stick</b>
                <small>The first layer lifts or curls.</small>
                <ArrowRight size={16} />
              </button>
              <button
                className={`guide__trouble ${flow === 'color' ? 'is-selected' : ''}`}
                onClick={() => setFlow(flow === 'color' ? 'none' : 'color')}
              >
                <span className="guide__trouble-icon">
                  <SpoolIcon size={19} />
                </span>
                <b>Wrong color appears</b>
                <small>The preview and spool don’t match.</small>
                <ArrowRight size={16} />
              </button>
            </div>
            {flow !== 'none' && flow !== 'change' && (
              <div className="guide__card guide__card--flow">
                <button
                  className="guide__close-flow"
                  onClick={() => setFlow('none')}
                  aria-label="Close steps"
                >
                  <X size={16} />
                </button>
                {flow === 'feed' && (
                  <>
                    <p className="guide__kicker">FILAMENT WON’T FEED</p>
                    <h3>Check the easy things first</h3>
                    <ol className="guide__steps">
                      <li>Pause and read the exact message on the printer.</li>
                      <li>Check the spool can turn freely and the strand is not crossed or tangled.</li>
                      <li>Ask an adult to check that the filament type and channel match the screen.</li>
                      <li>
                        Try the printer’s normal unload, then load controls. Wait for each step to finish.
                      </li>
                      <li>
                        If it still fails, stop. Don’t pull filament backward or open the hot end. Ask an
                        adult to contact support.
                      </li>
                    </ol>
                  </>
                )}
                {flow === 'first-layer' && (
                  <>
                    <p className="guide__kicker">FIRST LAYER</p>
                    <h3>Pause and look</h3>
                    <ol className="guide__steps">
                      <li>Check the plate is seated and the surface is clean and dry.</li>
                      <li>Check the selected plate and filament profiles match what is installed.</li>
                      <li>Use the printer’s normal leveling option if the screen asks for it.</li>
                      <li>
                        Watch from a safe distance. If the print keeps lifting, stop it and ask an adult to
                        review the model and plate settings.
                      </li>
                      <li>Don’t touch the nozzle or moving parts while the printer is working.</li>
                    </ol>
                  </>
                )}
                {flow === 'color' && (
                  <>
                    <p className="guide__kicker">COLOR CHECK</p>
                    <h3>Match the preview to the printer</h3>
                    <ol className="guide__steps">
                      <li>In Flash Studio, open the editable 3MF and slice it there.</li>
                      <li>Look at Preview by filament and compare each color to the four channel notes.</li>
                      <li>Check every color-to-channel mapping, then confirm IFS is enabled.</li>
                      <li>
                        If the preview and spools disagree, fix the mapping before printing. Ask an adult to
                        check.
                      </li>
                    </ol>
                  </>
                )}
              </div>
            )}
            <div className="guide__notice guide__notice--amber">
              <AlertTriangle size={17} />
              <span>
                Don’t open the extruder, clear a clog, or touch a hot part. Those jobs need an adult who knows
                the printer.
              </span>
            </div>
            <button
              className="guide__ask"
              onClick={() =>
                onAsk(
                  'Help me safely troubleshoot my Flashforge AD5X. Ask what I see and give one simple step at a time.',
                )
              }
            >
              <CircleHelp size={17} /> Ask for help
            </button>
          </>
        )}

        {tab === 'flash' && (
          <>
            <div className="guide__intro">
              <div>
                <p className="guide__kicker">LAST CHECK BEFORE PRINT</p>
                <h2>Flash Studio handoff</h2>
                <p>Review your model and the printer settings together before sending anything.</p>
              </div>
              <div className="guide__orb">
                <ClipboardCheck size={24} />
              </div>
            </div>
            <div className="guide__model-card">
              <span className="guide__model-icon">
                <Layers size={18} />
              </span>
              <div>
                <small>MODEL TO PREPARE</small>
                <b>{title}</b>
                <span>
                  {dimensions?.length
                    ? dimensions.map((n) => `${Math.round(n)} mm`).join(' × ')
                    : 'Size shown in the design'}
                  {design?.kind ? ` · ${design.kind}` : ''}
                </span>
              </div>
            </div>
            {canLaunch && (
              <div className="guide__card">
                <h3>Choose a print</h3>
                <p>
                  Starts with AD5X, a 0.4 mm nozzle, PLA and 0.20 mm layers. Check these against your printer
                  and the spool label.
                </p>
                {colors.length > 1 && (
                  <div className="printModes">
                    <button
                      className={!single ? 'picked' : ''}
                      onClick={() => {
                        setSingle(false)
                        assign([])
                      }}
                    >
                      All {colors.length} colors
                    </button>
                    <button
                      className={single ? 'picked' : ''}
                      onClick={() => {
                        setSingle(true)
                        assign([])
                      }}
                    >
                      One-color test
                    </button>
                  </div>
                )}
                <p>
                  {single
                    ? 'One color skips the color changes. Choose the matching PLA spool.'
                    : 'Which spool will you use for each color? Color 1 can go in any slot.'}
                </p>
                <div className="guideColors">
                  {planned.map((c, i) => (
                    <label key={i}>
                      <span>
                        <i style={{ backgroundColor: c }} />
                        Color {i + 1}
                      </span>
                      <select
                        aria-label={'Slot for color ' + (i + 1)}
                        value={slots[i] || ''}
                        onChange={(e) => {
                          const next = [...slots]
                          next[i] = e.target.value
                          assign(next)
                        }}
                      >
                        <option value="">Pick a slot</option>
                        {channels.map((n, j) => (
                          <option key={n} value={n}>
                            IFS {n} · {spools[j].color || 'No notes'} {spools[j].material}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                {duplicate && (
                  <div role="status" className="guide__notice guide__notice--amber">
                    <AlertTriangle size={16} />
                    Two colors use the same slot. Give each color its own spool.
                  </div>
                )}
                {checkMaterial && (
                  <div role="status" className="guide__notice guide__notice--amber">
                    <AlertTriangle size={16} />
                    Check the label with an adult. This project starts with 1.75 mm PLA. Update the notes or
                    choose a matching material profile before slicing.
                  </div>
                )}
                <p>
                  This is a practice match. Enable IFS and set the real slots in Flash Studio.{' '}
                  <button className="guide__text-button" onClick={() => onTab('spools')}>
                    Spool notes <ArrowRight size={14} />
                  </button>
                </p>
                {planned.length > 1 && (
                  <p>
                    Use Arrange to leave room for the color-change tower. Check that it fits beside the model.
                  </p>
                )}
                {['robot', 'custom', 'rocket'].includes(design.kind) && (
                  <p>Tree supports start on. Check the support preview before printing.</p>
                )}
                {['top', 'robot'].includes(design.kind) && (
                  <p>A brim helps the small base stick. Ask an adult to help remove it.</p>
                )}
              </div>
            )}
            {planned.length > 1 && (
              <p>
                <strong>Before you send it</strong> · Your practice slots stay here. In Flash Studio, turn on
                IFS and match each color to the spool you loaded. Review the filament preview together.
              </p>
            )}
            <div className="guide__flash-status">
              <span className={`guide__status-dot ${flash?.installed ? 'is-ready' : ''}`} />
              <div>
                <b>{flash?.installed ? 'Flash Studio found' : 'Flash Studio location needed'}</b>
                <small>{flash?.path || 'Find the installed Flash Studio app on this computer.'}</small>
              </div>
              <button className="guide__small-btn" onClick={() => void onBrowse()}>
                {flash?.installed ? 'Change' : 'Browse'}
              </button>
            </div>
            <button
              className="guide__launch"
              disabled={!flash?.installed || !canLaunch || launching}
              onClick={() => void launch()}
            >
              <ExternalLink size={17} />
              {launching ? 'Opening…' : 'Open model in Flash Studio'}
            </button>
            {launchMessage && <p className="guide__launch-message">{launchMessage}</p>}
            {!canLaunch && (
              <p className="guide__launch-message">Build your 3D model first to enable this button.</p>
            )}
            <button className="guide__screen-help" onClick={onScreen}>
              <Crosshair size={16} />
              Help with my screen
            </button>
            <div className="guide__card">
              <h3>
                <ClipboardCheck size={17} /> Your 5-point check
              </h3>
              <ol className="guide__checklist">
                <li>
                  Choose <b>Flashforge AD5X</b> and the installed nozzle size.
                </li>
                <li>Pick the plate and filament profiles that match the real printer and spools.</li>
                <li>
                  Slice, then inspect <b>Preview by filament</b> and every IFS channel assignment.
                </li>
                <li>
                  Check the first layer and supports. If a floating region is flagged, stop. Review Enable
                  support with an adult and slice again.
                </li>
                <li>Only an adult should press Print. Stay nearby and follow the printer’s screen.</li>
              </ol>
            </div>
            <div className="guide__note">
              <Info size={15} />
              <span>
                For the saved flat PLA bookmark profile, 0.08 mm layers are a starting point. Other models
                need their own settings. Temperatures and color-change layers depend on the actual job.
              </span>
            </div>
            <button
              className="guide__text-button guide__sources"
              onClick={() => {
                setFlow('color')
                onTab('trouble')
              }}
            >
              Need a reminder about channel colors? <ArrowRight size={15} />
            </button>
          </>
        )}
      </main>
      <footer className="guide__footer">
        <span>
          <ShieldCheck size={14} /> Ask an adult before starting the printer
        </span>
        <button onClick={onClose}>Done</button>
      </footer>
    </section>
  )
}

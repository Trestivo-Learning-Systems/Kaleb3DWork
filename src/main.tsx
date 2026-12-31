import { validPhotoFit } from './geometry/photoLattice'
import { photoBrief, wantsPhotoStyle } from './picture/photoStyle'
import { Player } from './tutorials/Player'
import { DinoPractice } from './tutorials/DinoPractice'
import { lastProject } from './recovery'
import { buildScan } from './sculpt/scan'
import { LocalPhoto } from './picture/LocalPhoto'
import { PictureLab } from './picture/PictureLab'
import { tracePhotos } from './geometry/outlineBody'
import { CompareSculpt, PhotoDraft, PartEditor } from './sculpt/Workshop'
import { buildPictureTile, tileDesign } from './geometry/tile'
import { PrinterProvider, usePrinter } from './print/Printers'
import { checkSize } from './print/profiles'
import { printerProject } from './ad5x'
import { createRoot } from 'react-dom/client'
import { useEffect, useState, useRef, type ReactNode, type CSSProperties } from 'react'
import {
  ArrowRight,
  Boxes,
  Wrench,
  Box,
  CirclePlay,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Globe2,
  Image as ImageIcon,
  Images,
  Layers,
  Lightbulb,
  LoaderCircle,
  MessageCircle,
  MousePointer2,
  Palette,
  Pencil,
  Plus,
  Printer,
  Redo2,
  Brush,
  Save,
  ScanEye,
  Settings as Gear,
  Shuffle,
  Sparkles,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react'
import mark from './mark.svg'
import demo from './demo.json'
import { concept, starter, templateKeys, templates } from './concept'
import { exportStl, type Model } from './geometry'
import {
  minimumSize,
  type Answer,
  type Design,
  type GuideTab,
  type Preferences,
  type Question,
} from './contracts'
import { upgrades } from './analysis'
import { Viewer } from './Viewer'
import { saveProject, shelf, forget, jpeg, imageBytes, type Project, type Save as SaveData } from './storage'
import {
  Settings,
  ScreenHelp,
  Checkup,
  Photos,
  Modal,
  Export,
  Saved,
  Enhancements,
  labels,
  message,
  enabled,
} from './Dialogs'
import Guide from './print/Guide'
import './style.css'
import { RemixStudio, type RemixSession } from './remix/RemixStudio'
import { findSample } from './samples/library'
import { processJob, sendCopy } from './remix/client'
import { saveCopy } from './remix/library'
import { mm } from './remix/edits'
import { unpack } from './remix/transport'
import { modelSnapshot, asEditable } from './studio/copy'
import { previewModel } from './studio/build'
import { DesignCoach } from './studio/DesignCoach'
import { DesignLab } from './studio/DesignLab'

type Popup =
  | 'lab'
  | 'coach'
  | 'videos'
  | 'dino'
  | 'settings'
  | 'saved'
  | 'imports'
  | 'importGuide'
  | 'importScreen'
  | 'importSettings'
  | 'guide'
  | 'photos'
  | 'illustrate'
  | 'paint'
  | 'photoStyle'
  | 'renderPhoto'
  | 'remix'
  | 'check'
  | 'upgrade'
  | 'screen'
  | 'export'
  | 'rename'
  | 'reference'
  | 'compare'
  | 'tips'
  | 'parts'
const castle = demo.castle as Design
const exercise = 'A purple rocket for my desk, 85 mm tall, with gold fins'
const prompts = [
  'A purple rocket with gold fins',
  'A lime green robot with more detail',
  'A red name tag that says KALEB',
  'A blue vase, 90 mm tall',
  'A golden spinning top',
]
const colors = ['#21b8aa', '#4b95f5', '#9a6bea', '#ff7589', '#ff9937', '#f7c73f', '#193b55']
const challenges: Record<Design['kind'], string> = {
  robot: 'Try extra details. Then compare the antenna, hands and shoulders with the simpler version.',
  rocket: 'Try wider fins. Extra material at the joint helps each fin resist bumps.',
  top: 'Widen the grip so you have more to hold onto when you spin it.',
  tag: 'Try a longer tag. Check if the letters are easier to read and the key ring still fits.',
  vase: 'Try a thicker wall. It uses more plastic but gives bumps less chance to crack it.',
  tray: 'Add a little more material to the walls and floor. How much will fit inside now?',
  tile: 'Switch from Light to Thick to give your tile a stronger back. Compare the side view.',
  custom: 'Trace a path from every part to the base. Which connection is the thinnest?',
}
function Artwork({ design, size }: { design: Design; size?: number }) {
  try {
    return <img src={concept(design, size)} alt={design.name + ' concept'} />
  } catch (e) {
    return <span title={message(e)}>Picture unavailable. Check graphics acceleration.</span>
  }
}
const starterProject = { design: starter('robot') }
const placeholder: Preferences = {
  provider: 'subq',
  model: 'subq-savant-1.5',
  offline: false,
  connected: [],
  flash: { installed: false },
}
function App() {
  const { printer, damaged } = usePrinter()
  const [remixSession, setRemixSession] = useState<RemixSession>()
  const [showCopies, setShowCopies] = useState(false)
  const [showSamples, setShowSamples] = useState(false)
  const openModels = (copies = false, samples = false) => {
    setShowSamples(samples)
    setShowCopies(copies)
    open('imports')
  }
  const pendingDraft = useRef<Promise<void>>(Promise.resolve())
  const saveWorking = (item: Project) => {
    const next = pendingDraft.current
      .catch(() => {})
      .then(() => saveProject(item, 'working'))
      .then(() => {})
    pendingDraft.current = next
    next.catch(() => notice('Could not save this draft. Check your free disk space.'))
  }
  useEffect(() => {
    window.studio.onClosing(async () => {
      await pendingDraft.current
    })
  }, [])
  const [coachResume, resumeCoach] = useState(false)
  const [photoResume, resumePhoto] = useState<{
    side?: string
    view: 'angle' | 'front'
    brief: string
    size: number
  }>()
  const [problem, flag] = useState('')
  const [project, setProject] = useState<Project>(starterProject)
  const [undo, history] = useState<Project[]>([]),
    [redo, future] = useState<Project[]>([])
  const [built, render] = useState<Model>(),
    [busy, setBusy] = useState(''),
    [prefs, setPrefs] = useState(placeholder)
  const [popup, modal] = useState<Popup>(),
    [tab, guideTab] = useState<GuideTab>('trouble'),
    [pinned, pin] = useState(false)
  const [saved, setShelf] = useState<SaveData[]>([]),
    [toast, notice] = useState('')
  const [styleBrief, setStyleBrief] = useState('')
  const [styleRequest, setStyleRequest] = useState('')
  const [buddyRequest, setBuddyRequest] = useState('')
  const [prompt, setPrompt] = useState(''),
    [mode, setMode] = useState<Question['mode']>('design'),
    [chat, setChat] = useState<{ q: string; a: Answer; brief?: string }[]>([])
  const [gallery, setGallery] = useState(true),
    [rename, title] = useState(''),
    [shade, chooseShade] = useState<'color' | 'accent'>('color')
  const [slider, slide] = useState<number>(),
    [typing, writeText] = useState<string>(),
    [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null),
    thread = useRef<HTMLDivElement>(null),
    generation = useRef(0)
  const d = project.design,
    photo = project.photo
  const onCloud = enabled(prefs, prefs.provider)
  useEffect(() => {
    let damaged = false,
      active = true
    const start = generation.current
    void window.studio
      .settings()
      .then((p) => {
        if (!active) return
        setPrefs(p)
        if (p.recovered)
          notice('Settings could not be read. Paid AI is paused. Check Settings with an adult.')
      })
      .catch(() => notice('Cannot read your settings. Try reopening the studio.'))
    void shelf(() => {
      damaged = true
    })
      .catch(() => {
        damaged = true
        return [] as SaveData[]
      })
      .then((items) => {
        if (!active) return
        setShelf(items)
        let quick = null
        try {
          quick = localStorage.getItem('studio.draft')
        } catch {
          damaged = true
        }
        const restored = lastProject(items, quick)
        if (restored.draft && generation.current === start) setProject(restored.draft)
        if (damaged || restored.damaged) notice('I skipped damaged data. Check My builds for saved copies.')
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notice(''), 4500)
      return () => clearTimeout(t)
    }
  }, [toast])
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [chat, gallery, busy])
  const setPinned = async (next: boolean) => {
    await window.studio.pin(next)
    pin(next)
  }
  const close = () => {
    if (pinned) void setPinned(false)
    modal(undefined)
  }
  const open = (id: Popup) => {
    if (pinned && !['guide', 'screen', 'importGuide', 'importScreen'].includes(id)) void setPinned(false)
    modal(id)
  }
  const guide = (which: GuideTab) => {
    guideTab(which)
    open('guide')
  }
  const stopBuddy = () => {
    if (!buddyRequest) return
    generation.current++
    void window.studio.cancelBuddy().catch(() => {})
    setPrompt((fresh) => fresh || buddyRequest)
    setBuddyRequest('')
    setBusy('')
  }
  const edit = (next: Project, from: 'undo' | 'redo' | 'change' = 'change') => {
    if (from !== 'undo') history((h) => [...h.slice(-23), project])
    else history((h) => h.slice(0, -1))
    if (from === 'undo') future((h) => [...h, project])
    else if (from === 'redo') future((h) => h.slice(0, -1))
    else future([])
    if (next.design.photoFit && !validPhotoFit(next.design)) {
      const { photoFit: _discarded, ...design } = next.design
      next = { ...next, design }
    }
    if (next.design.kind !== d.kind) chooseShade('color')
    const minimum = next.design.sculpt || next.trace ? 40 : minimumSize[next.design.kind]
    if (next.design.size < minimum) {
      next = { ...next, design: { ...next.design, size: minimum } }
      notice('I set the size to ' + minimum + ' mm so small parts stay printable.')
    }
    // A small synchronous checkpoint protects the last edit during an immediate
    // close or reload. Keep pictures and reference images exclusively in IndexedDB.
    try {
      if (!next.photo && !next.reference && !next.side && !next.otherPhotos?.front && !next.otherPhotos?.rear)
        localStorage.setItem('studio.draft', JSON.stringify(next))
      else localStorage.removeItem('studio.draft')
    } catch {
      // Do not let a stale synchronous checkpoint override a good indexed save.
      try {
        localStorage.removeItem('studio.draft')
      } catch {
        /* unavailable */
      }
      notice('Quick save failed. Check free space and save a copy in My builds.')
    }
    resumePhoto(undefined)
    if (buddyRequest) stopBuddy()
    flag('')
    generation.current++
    setBusy('')
    render(undefined)
    setError('')
    slide(undefined)
    writeText(undefined)
    saveWorking(next)
    setProject(next)
  }
  const change = (patch: Partial<Design>) => edit({ ...project, design: { ...d, ...patch } })
  const reset = (next: Project) => {
    edit(next)
    setChat([])
    setGallery(true)
    setPrompt('')
    setMode('design')
    chooseShade('color')
    close()
  }
  const save = async () => {
    try {
      await saveProject(project)
      setShelf(await shelf())
      notice('Saved to My builds')
    } catch {
      notice('Could not save this copy. Check your disk space.')
    }
  }
  const undoLast = () => {
    if (undo.length) edit(undo.at(-1)!, 'undo')
  }
  const redoLast = () => {
    if (redo.length) edit(redo.at(-1)!, 'redo')
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        popup ||
        !(e.metaKey || e.ctrlKey) ||
        /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName)
      )
        return
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        e.shiftKey ? redoLast() : undoLast()
      }
      if (e.key.toLowerCase() === 'y') {
        e.preventDefault()
        redoLast()
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const ask = async (text = prompt, task = mode, reference?: string) => {
    const q = text.trim()
    if (!q || busy) return
    const token = ++generation.current
    setError('')
    setPrompt('')
    setGallery(false)
    if (task === 'design') setBuddyRequest(q)
    setBusy(
      task === 'research' ? 'Looking on Wikipedia…' : task === 'ask' ? 'Thinking…' : 'Designing a picture…',
    )
    const turns = chat
      .filter((turn) => !turn.a.failedProvider)
      .slice(-3)
      .flatMap((t) => [
        { role: 'user' as const, text: t.q.slice(0, 480) },
        { role: 'assistant' as const, text: t.a.message.slice(0, 480) },
      ])
    try {
      const a = await window.studio.ask(
        { prompt: q, mode: task, design: d, history: turns, nozzle: printer.nozzle },
        reference,
      )
      if (token !== generation.current) return
      setBuddyRequest('')
      if (task === 'design' && !a.design) setPrompt((fresh) => fresh || q)
      let brief = q
      if (a.design) {
        brief = a.localEdit
          ? ((project.brief || d.name).slice(0, 420) + '. ' + q).slice(0, 830)
          : a.design.kind === 'custom' &&
              d.kind === 'custom' &&
              project.brief &&
              /\b(?:it|ti|its|this|same|more|change|keep|add|remove|make the)\b/i.test(q)
            ? wantsPhotoStyle(q)
              ? project.brief
              : (project.brief.slice(0, 420) + '. ' + q).slice(0, 830)
            : q
        edit({
          ...(a.design.sculpt && d.sculpt ? project : {}),
          design: a.design,
          brief,
          reference: reference || project.reference,
        })
        chooseShade('color')
      }
      setChat((c) => [...c.slice(-18), { q, a, brief }])
    } catch (e) {
      if (token === generation.current) {
        setError(message(e))
        setPrompt(q)
      }
    } finally {
      if (token === generation.current) {
        setBusy('')
        setBuddyRequest('')
      }
    }
  }
  const startStyle = (brief: string, request = '') => {
    setStyleRequest(request)
    setStyleBrief(brief)
    open('photoStyle')
  }
  const compose = (q: string, task: Question['mode']) => {
    close()
    setMode(task)
    setPrompt(q)
    setGallery(!chat.length)
    requestAnimationFrame(() => input.current?.focus())
  }
  const modifyCopy = async () => {
    if (!built || busy) return
    const token = ++generation.current
    setBusy('Making an editable copy…')
    try {
      const object = modelSnapshot(built)
      const { original, edit, model } = await processJob({ kind: 'edit', object })
      if (token !== generation.current) return
      if (remixSession && (remixSession.history.length || remixSession.redo.length)) {
        await saveCopy(remixSession, mm(remixSession.model.dimensions))
        if (token !== generation.current) return
        notice('I saved your previous model in My copies.')
      }
      setRemixSession({
        original,
        edit,
        object,
        model: unpack(model),
        source: 'Studio · ' + built.name,
        history: [],
        redo: [],
      })
      openModels()
    } catch (e) {
      if (token === generation.current) setError(message(e))
    } finally {
      if (token === generation.current) setBusy('')
    }
  }
  const build = async () => {
    if (busy) return
    const token = ++generation.current
    setBusy('Building and checking your 3D model…')
    setError('')
    await new Promise((ok) => setTimeout(ok, 60))
    try {
      const model = project.scan
        ? (
            await buildScan(
              d,
              project.scan,
              (line) => {
                if (token === generation.current) setBusy(line)
              },
              () => {
                if (token !== generation.current) throw Error('Stopped')
              },
            )
          ).model
        : project.trace
          ? await tracePhotos(d, project.reference!, project.side, project.rounded)
          : d.kind === 'tile'
            ? await buildPictureTile(d, project.reference)
            : await previewModel(d)
      if (token === generation.current) render(model)
    } catch (e) {
      if (token === generation.current && d.sculpt) {
        if (project.reference) {
          flag(message(e).slice(0, 550))
          modal('reference')
        } else {
          setError('Try Undo or Edit parts. ' + message(e).slice(0, 260))
        }
      } else if (token === generation.current)
        setError(
          project.trace
            ? 'Try Edit photos or go back with Undo. ' + message(e)
            : d.kind === 'tile'
              ? message(e)
              : 'This picture needs a stronger shape before we can build it. ' +
                (d.kind === 'custom'
                  ? 'Try making the pieces overlap more or using fewer shapes.'
                  : 'Try a different size or less detail.') +
                ' (' +
                message(e).slice(0, 140) +
                ')',
        )
    } finally {
      if (token === generation.current) setBusy('')
    }
  }
  const browse = async () => {
    try {
      const flash = await window.studio.browse()
      setPrefs((v) => ({ ...v, flash }))
      if (!flash.installed) notice('Choose the installed Flash Studio program on Windows.')
    } catch (e) {
      notice(message(e))
    }
  }
  const deliver = async (format: '3mf' | 'stl' | 'picture' | 'flash', single = false) => {
    try {
      if (!built && format !== 'picture') return false
      if ((format === '3mf' || format === 'flash') && damaged)
        throw Error('Check your printer profiles first.')
      if (format === 'flash' && (printer.slicer !== 'flash' || !checkSize(printer, built!.dimensions).fits))
        return false
      const data =
        format === 'picture'
          ? imageBytes(
              await jpeg(photo || (d.kind === 'tile' || project.trace ? project.reference! : concept(d))),
            )
          : format === 'stl'
            ? exportStl(built!)
            : printerProject(built!, printer, single)
      const ok = await window.studio.deliver(d.name + (single ? ' - Test' : ''), format, data)
      if (format !== 'flash' && ok) {
        close()
        notice('Your file is saved.')
      }
      return ok
    } catch (e) {
      notice(message(e))
      return false
    }
  }
  const finishSize = (n: number) => {
    slide(undefined)
    if (Number.isFinite(n) && n !== d.size) change({ size: Math.max(20, Math.min(180, Math.round(n))) })
  }
  const finishText = () => {
    const text = typing?.trim()
    writeText(undefined)
    if (text && text !== d.text) change({ text })
  }
  const activeUpgrade = upgrades[d.kind]
  const step = popup === 'guide' && tab === 'flash' && built ? 2 : built ? 1 : 0
  const current = onCloud ? labels[prefs.provider] : 'Local mode'
  const stages = ['Picture', '3D model', 'Print']
  const keepScan = (scan: import('./sculpt/scan').ScanSet, m: Model) => {
    const right =
      scan.photos.length % 4 === 0
        ? scan.photos[((scan.reverse ? 3 : 1) * scan.photos.length) / 4]
        : undefined
    reset({
      design: m.design,
      trace: true,
      scan,
      reference: scan.photos[0],
      side: right,
      view: 'front',
      brief: 'A solid from ' + scan.photos.length + ' pictures.',
      note: 'Photo spin follows the visible edges. Look for extra bridges, flat feet and details hidden on the inside.',
    })
    render(m)
    setGallery(false)
  }
  let content: ReactNode
  switch (popup) {
    case 'coach':
      if (d.sculpt)
        content = (
          <DesignCoach
            design={d}
            built={built}
            prefs={prefs}
            start={prompt}
            keep={(model) => {
              edit({ ...project, design: model.design })
              render(model)
              setPrompt('')
              close()
              notice('New version kept. Undo brings the original back.')
            }}
            manual={() => open('parts')}
            settings={(brief) => {
              setPrompt(brief)
              resumeCoach(true)
              open('settings')
            }}
          />
        )
      break
    case 'lab':
      content = (
        <DesignLab
          choose={(model, editParts) => {
            reset({ design: model.design })
            render(model)
            if (editParts) open('parts')
          }}
        />
      )
      break
    case 'videos':
      content = <Player />
      break
    case 'dino':
      content = <DinoPractice back={() => open('photos')} keep={keepScan} />
      break
    case 'imports':
      content = (
        <RemixStudio
          session={remixSession}
          update={setRemixSession}
          prefs={prefs}
          settings={() => open('importSettings')}
          guide={() => {
            guideTab('flash')
            open('importGuide')
          }}
          showCopies={showCopies}
          showSamples={showSamples}
        />
      )
      break
    case 'importGuide': {
      if (!remixSession) break
      const model = remixSession.model
      const sampleMaterial = findSample(remixSession.object.sampleId)?.material
      content = (
        <Guide
          key={JSON.stringify(printer)}
          tab={tab}
          onTab={guideTab}
          onPin={setPinned}
          pinned={pinned}
          onClose={() => openModels()}
          sampleMaterial={sampleMaterial}
          onLaunch={(single, format) => sendCopy(model, format, printer, single, undefined, sampleMaterial)}
          colors={[...new Set(model.parts.map((p) => p.color))]}
          design={model.design}
          dimensions={model.dimensions}
          flash={prefs.flash}
          onBrowse={browse}
          onAsk={(q) => compose(q, 'ask')}
          canLaunch
          onScreen={() => open('importScreen')}
        />
      )
      break
    }
    case 'importScreen':
      content = <ScreenHelp prefs={prefs} settings={() => open('importSettings')} />
      break
    case 'importSettings':
      content = (
        <Settings
          prefs={prefs}
          done={(p) => {
            setPrefs(p)
            openModels()
          }}
          browse={browse}
        />
      )
      break
    case 'guide':
      content = (
        <Guide
          key={JSON.stringify(printer)}
          tab={tab}
          onTab={guideTab}
          onPin={setPinned}
          pinned={pinned}
          onClose={close}
          onLaunch={(single, format) => deliver(format, single)}
          colors={[...new Set(built?.parts.map((p) => p.color))]}
          design={d}
          dimensions={built?.dimensions || []}
          flash={prefs.flash}
          onBrowse={browse}
          onAsk={(q) => compose(q, 'ask')}
          canLaunch={!!built}
          onScreen={() => open('screen')}
        />
      )
      break
    case 'screen':
      content = <ScreenHelp prefs={prefs} settings={() => open('settings')} />
      break
    case 'settings':
      content = (
        <Settings
          prefs={prefs}
          done={(p) => {
            setPrefs(p)
            if (photoResume) open('reference')
            else if (coachResume) {
              resumeCoach(false)
              open('coach')
            } else close()
            notice('Settings saved')
          }}
          browse={browse}
        />
      )
      break
    case 'saved':
      content = (
        <Saved
          onCopies={() => openModels(true)}
          clear={() => {
            reset(starterProject)
            history([])
            future([])
            setShelf((s) => s.filter((i) => i.id !== 'working'))
            notice('Current draft cleared.')
          }}
          list={saved.filter((x) => x.id !== 'working')}
          open={reset}
          remove={async (id) => {
            try {
              await forget(id)
              setShelf(await shelf())
            } catch {
              notice('Could not update My builds. Check free space and try again.')
            }
          }}
        />
      )
      break
    case 'check':
      if (built)
        content = (
          <Checkup
            applyBase={(m) => {
              edit({ ...project, design: m.design })
              render(m)
              close()
              notice('Base added. Check the new model before printing.')
            }}
            model={built}
            prefs={prefs}
            settings={() => open('settings')}
            start={() => guide('flash')}
            reference={project.brief}
          />
        )
      break
    case 'photoStyle':
    case 'renderPhoto':
    case 'remix':
      content = (
        <LocalPhoto
          prefs={prefs}
          image={popup === 'remix' ? photo : undefined}
          brief={popup === 'photoStyle' ? styleBrief : popup === 'remix' ? project.brief || '' : prompt}
          photoStyle={popup === 'photoStyle'}
          shapes={
            popup === 'photoStyle' && styleRequest && !photo && !d.sculpt && !project.trace
              ? () => {
                  close()
                  void ask(styleRequest, 'design')
                }
              : undefined
          }
          record={popup === 'remix' ? project.renderInfo : undefined}
          keep={(r) =>
            reset({
              design: { ...starter('robot'), name: 'My local picture' },
              photo: r.image,
              brief: r.record.prompt,
              renderInfo: r.record,
            })
          }
        />
      )
      break
    case 'illustrate':
    case 'paint':
      content = (
        <PictureLab
          photoStyle={startStyle}
          tryLocal={(text) => {
            setPrompt(text)
            open('renderPhoto')
          }}
          local={() => open('remix')}
          prefs={prefs}
          initial={popup === 'paint' ? project.brief || '' : prompt}
          image={popup === 'paint' ? photo : undefined}
          drawing={popup === 'paint' ? project.drawing : undefined}
          settings={() => open('settings')}
          keep={(url, brief, drawing) =>
            reset({
              photo: url,
              brief,
              drawing,
              design: { ...starter('robot'), name: drawing ? 'My illustration' : 'My picture' },
            })
          }
        />
      )
      break
    case 'photos':
      content = (
        <Photos
          dino={() => open('dino')}
          local={() => open('renderPhoto')}
          draw={() => open('illustrate')}
          example={(item) => {
            reset(item)
            setGallery(false)
            setChat([
              {
                q: item.brief!,
                a: { message: item.note! + ' Pick Build in 3D to start.', origin: 'offline' },
              },
            ])
          }}
          initial={prompt}
          prefs={prefs}
          settings={() => open('settings')}
          select={(url, brief) =>
            reset({ photo: url, brief, design: { ...starter('robot'), name: 'My photo idea' } })
          }
        />
      )
      break
    case 'export':
      content = <Export built={built} deliver={(f, single) => void deliver(f, single)} />
      break
    case 'upgrade':
      content = (
        <Enhancements
          design={d}
          advice={activeUpgrade}
          challenge={challenges[d.kind]}
          ask={() =>
            compose(
              activeUpgrade[2],
              ['tray', 'vase', 'tag', 'top', 'tile'].includes(d.kind) ? 'ask' : 'design',
            )
          }
          local={() => {
            if (d.kind === 'tag') finishSize(Math.min(180, d.size + 12))
            else change({ detail: 95 })
            close()
          }}
        />
      )
      break
    case 'rename':
      content = (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (rename.trim()) {
              change({ name: rename.trim() })
              close()
            }
          }}
        >
          <h2>Name your design</h2>
          <input
            className="field"
            autoFocus
            onFocus={(e) => e.target.select()}
            maxLength={48}
            value={rename}
            onChange={(e) => title(e.target.value)}
          />
          <button className="primary full" disabled={!rename.trim()}>
            Done
          </button>
        </form>
      )
      break
    case 'tips':
      content = (
        <>
          <h2>
            <Sparkles /> Try a better prompt
          </h2>
          <p>
            A prompt is how you tell your buddy what you imagine. Start with “a rocket.” Then give three
            clues.
          </p>
          <div className="point">
            <b>What’s it for?</b> I want it to stand on my desk.
          </div>
          <div className="point">
            <b>What size?</b> 85 mm tall, about as long as a playing card.
          </div>
          <div className="point">
            <b>What stands out?</b> A purple body and gold fins.
          </div>
          <p className="note">“{exercise}”</p>
          <p>
            Change just one word and see what happens. Did it keep the other details? AI can guess wrong. Try
            Ask to learn why a wide base helps.
          </p>
          <button className="primary full" onClick={() => compose(exercise, 'design')}>
            Try this prompt <ArrowRight />
          </button>
          <hr />
          <h3>How does AI make a castle?</h3>
          <p>
            SubQ picked 11 shapes for this example. Can you spot the two cylinders? Try changing the colors
            and check which parts touch.
          </p>
          <button
            aria-label="Remix the AI castle"
            className="draftLink"
            onClick={() =>
              reset({
                design: castle,
                brief: 'A castle for my board game with two round towers and a wide base',
              })
            }
          >
            <Artwork design={castle} size={144} />
            Remix the AI castle <ChevronRight size={16} />
          </button>
        </>
      )
      break
    case 'parts':
      if (d.sculpt || (d.kind === 'custom' && !!d.parts?.length))
        content = (
          <PartEditor
            converted={!d.sculpt}
            design={d.sculpt ? d : asEditable(d)}
            apply={(design, solid?: Model) => {
              if (design !== d) edit({ ...project, design })
              if (solid && (built || !project.reference)) render(solid)
              close()
            }}
          />
        )
      break
    case 'compare':
      if (d.sculpt || project.trace) {
        content = (
          <CompareSculpt
            project={project}
            model={built}
            refit={(m) => {
              edit({ ...project, design: m.design })
              render(m)
              close()
              notice('Fit saved to your draft. Use Undo to go back.')
            }}
            restore={() =>
              reset({
                photo: project.reference,
                side: project.side,
                view: project.view,
                brief: project.brief,
                drawing: project.drawing,
                renderInfo: project.renderInfo,
                design: { ...starter('robot'), name: project.drawing ? 'My illustration' : 'My picture' },
              })
            }
            request={() => open('reference')}
            edit={() => open('parts')}
          />
        )
        break
      }
      content = (
        <>
          <h2>
            <Images /> What changed?
          </h2>
          <div className="comparison">
            <div>
              <h3>Your picture</h3>
              <img src={project.reference} alt="Original reference" />
            </div>
            <div>
              <h3>{built ? 'Your 3D model' : 'Your draft'}</h3>
              {built ? <Viewer model={built} inspect /> : <Artwork design={d} />}
            </div>
          </div>
          <p>
            {d.kind === 'tile'
              ? 'Turn the tile toward the light. Can you spot where the dark lines rise? Check the base from the side. The whole picture becomes a pattern in one color.'
              : 'Check the outline, colors and size. Which parts did your buddy guess? Look closely at the base and thin pieces before you print.'}
          </p>
          {d.kind === 'tile' ? (
            <button className="primary full" onClick={close}>
              Back to my tile <ArrowRight />
            </button>
          ) : (
            <button
              className="primary full"
              onClick={() => compose('Keep the same overall shape, but ', 'design')}
            >
              Describe a change <Pencil />
            </button>
          )}
        </>
      )
      break
    case 'reference':
      content = (
        <PhotoDraft
          project={project}
          prefs={prefs}
          startText={prompt || (!d.sculpt ? project.brief || '' : '')}
          model={built}
          issue={problem}
          keepScan={keepScan}
          trace={(side, size, rounded) =>
            reset({
              design: {
                kind: 'custom',
                name: rounded ? 'Rounded silhouette' : 'Two-view sculpture',
                color: '#21b8aa',
                accent: '#ff9937',
                size,
              },
              drawing: project.drawing,
              renderInfo: project.renderInfo,
              reference: photo || project.reference,
              side,
              view: 'front',
              trace: true,
              rounded,
              brief: rounded
                ? 'A solid rounded on both sides using my chosen depth.'
                : 'A one-color solid following the two outlines.',
            })
          }
          fix={() => open('parts')}
          resume={photoResume}
          settings={(selection) => {
            resumePhoto(selection)
            open('settings')
          }}
          tile={() =>
            reset({
              design: { ...tileDesign },
              brief: 'A raised picture tile with a flat back',
              drawing: project.drawing,
              renderInfo: project.renderInfo,
              reference: photo || project.reference,
            })
          }
          accept={(a, request, description, checkedModel, otherPhotos, localOnly) => {
            reset({
              design: a.design,
              brief: description,
              drawing: project.drawing,
              renderInfo: project.renderInfo,
              reference: request.front,
              side: request.side,
              otherPhotos,
              view: request.view,
              note: a.message,
            })
            if (checkedModel) render(checkedModel)
            setChat([{ q: description, a: { message: a.message, origin: localOnly ? 'offline' : 'subq' } }])
            setGallery(false)
          }}
        />
      )
      break
  }
  return (
    <div className={'app' + (pinned ? ' pinned' : '')}>
      {!pinned && (
        <>
          <header className="topbar">
            <div className="wordmark">
              <img src={mark} alt="" />
              <b>
                Kaleb’s <span>3D</span> <small>Workbench</small>
              </b>
            </div>
            <nav>
              <button
                className="navActive"
                onClick={() => {
                  setGallery(true)
                  setMode('design')
                }}
              >
                <Box />
                Studio
              </button>
              <button className="labNav" onClick={() => open('lab')}>
                <Boxes />
                Design lab
              </button>
              <button onClick={() => openModels()}>
                <FolderOpen />
                Open model
              </button>
              <button onClick={() => open('saved')}>
                <Layers />
                My builds
              </button>
              <button onClick={() => guide('trouble')}>
                <Printer />
                Printer help
              </button>
              <button onClick={() => open('videos')}>
                <CirclePlay />
                Videos
              </button>
            </nav>
            <div className="topRight">
              <button
                className="device"
                title="Set up spools"
                aria-label={'Printers and spools · ' + printer.name}
                onClick={() => guide(damaged ? 'printers' : 'spools')}
              >
                <span className="spools">
                  {['#34b8a2', '#f4bd59', '#f37f78', '#7496ef'].slice(0, printer.slots).map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>{' '}
                <span className="printerName">{damaged ? 'Check printer' : printer.name}</span>{' '}
                <ChevronDown size={16} />
              </button>
              <button
                className="round gear"
                onClick={() => open('settings')}
                aria-label="Settings"
                title="Settings"
              >
                <Gear />
              </button>
            </div>
          </header>
          <main className="workspace">
            <section className="buddy">
              <div className="buddyHead">
                <h2>
                  <Sparkles />
                  Design buddy
                </h2>
                <button className="smallBadge" onClick={() => open('settings')} title="Choose AI helper">
                  <i />
                  {current}
                </button>
              </div>
              <div className="modeBar">
                {(
                  [
                    ['design', 'Design', WandSparkles],
                    ['ask', 'Ask', MessageCircle],
                    ['research', 'Explore', Globe2],
                  ] as const
                ).map(([id, name, Icon]) => (
                  <button
                    key={id}
                    className={id === mode ? 'chosen' : ''}
                    onClick={() => {
                      setMode(id)
                      if (chat.length && id !== 'design') setGallery(false)
                      input.current?.focus()
                    }}
                  >
                    <Icon />
                    {name}
                  </button>
                ))}
              </div>
              {gallery && (
                <div className="welcome">
                  <h3>
                    {mode === 'design'
                      ? 'What do you want to make?'
                      : mode === 'ask'
                        ? 'What are you curious about?'
                        : 'Find ideas on Wikipedia'}
                  </h3>
                </div>
              )}
              {!gallery && (
                <div className="chat" ref={thread}>
                  {chat.map(({ q, a, brief }, i) => (
                    <div key={i}>
                      <div className="mine">{q}</div>
                      <small>
                        <Sparkles size={15} />
                        {a.failedProvider
                          ? labels[a.failedProvider] + ' · Couldn’t finish'
                          : labels[a.origin]}
                      </small>
                      <div className="theirs">
                        {a.message}
                        {a.sources?.map((source) => (
                          <button
                            key={source.url}
                            onClick={() => void window.studio.source(source.url)}
                            className="source"
                          >
                            <Globe2 size={14} />
                            {source.title}
                          </button>
                        ))}
                      </div>
                      {i === chat.length - 1 &&
                        !busy &&
                        !photo &&
                        !d.sculpt &&
                        !project.trace &&
                        (a.design?.kind === 'custom' || (a.failedProvider && mode === 'design')) && (
                          <button
                            type="button"
                            className="secondary full"
                            onClick={() => startStyle(photoBrief(q, project.brief, d.name))}
                          >
                            <Camera /> Try photo style
                          </button>
                        )}
                      {a.design && (
                        <button
                          className="draftLink"
                          onClick={() =>
                            edit({
                              ...(a.design!.sculpt && d.sculpt ? project : {}),
                              design: a.design!,
                              brief: brief ?? q,
                              reference: project.reference,
                            })
                          }
                        >
                          <Artwork design={a.design} size={110} />
                          {a.design.name}
                          <ChevronRight size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                  {busy && (
                    <span className="thinking">
                      <LoaderCircle size={17} className="spin" />
                      {busy}
                    </span>
                  )}
                </div>
              )}
              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (busy) return
                  if (
                    mode === 'design' &&
                    wantsPhotoStyle(prompt) &&
                    !project.trace &&
                    !d.sculpt &&
                    (!photo || project.brief)
                  ) {
                    startStyle(photoBrief(prompt, project.brief, d.name), prompt)
                  } else if (d.sculpt && !project.reference && !photo && mode === 'design') {
                    open('coach')
                  } else if ((photo || d.sculpt || project.trace) && mode === 'design') {
                    if (!prompt && !d.sculpt) setPrompt((project.brief || '').slice(0, 850))
                    open('reference')
                  } else void ask()
                }}
              >
                <textarea
                  ref={input}
                  value={prompt}
                  aria-label="Message your design buddy"
                  maxLength={1000}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  placeholder={
                    mode === 'design'
                      ? photo
                        ? 'Describe what to keep from this picture…'
                        : d.sculpt
                          ? 'Make the eyes bigger or the tail stronger…'
                          : 'A little robot with a big smile and orange headphones…'
                      : mode === 'ask'
                        ? 'How can I make this stronger?'
                        : 'Try “castle towers” or “rocket fins”'
                  }
                />
                <div>
                  <button
                    type="button"
                    className="addPhoto"
                    title="Create or choose a reference photo"
                    onClick={() => open('photos')}
                  >
                    <Camera />
                    Photo
                  </button>
                  <button
                    disabled={
                      (!prompt.trim() && !((photo || d.sculpt || project.trace) && mode === 'design')) ||
                      !!busy
                    }
                    type="submit"
                    className="primary send"
                  >
                    {mode === 'design'
                      ? photo
                        ? 'Use photo'
                        : d.sculpt
                          ? 'Revise draft'
                          : project.trace
                            ? 'Use photos'
                            : 'Make picture'
                      : mode === 'ask'
                        ? 'Ask buddy'
                        : 'Search'}
                    <ArrowRight />
                  </button>
                </div>
              </form>
              {gallery ? (
                <>
                  <div className="quick">
                    <button
                      onClick={() =>
                        compose(prompts[Math.max(0, prompts.indexOf(prompt) + 1) % prompts.length], 'design')
                      }
                    >
                      <Shuffle />
                      Give me an idea
                    </button>
                    {chat.length > 0 ? (
                      <button onClick={() => setGallery(false)}>
                        Chat <ChevronRight />
                      </button>
                    ) : (
                      <button onClick={() => open('tips')}>
                        <Lightbulb />
                        Prompt tips
                      </button>
                    )}
                  </div>
                  <div className="starters">
                    <div className="starterTitle">
                      <h3>Pick a starter</h3>
                      <button className="sampleLink" onClick={() => openModels(false, true)}>
                        Tops &amp; arena <ChevronRight size={16} />
                      </button>
                    </div>
                    <div className="tiles">
                      {templateKeys.map((k) => (
                        <button
                          aria-label={templates[k][0]}
                          key={k}
                          className={d.kind === k && !photo ? 'selected' : ''}
                          onClick={() => reset({ design: starter(k) })}
                          style={{ '--tint': templates[k][3] } as CSSProperties}
                        >
                          <Artwork design={starter(k)} size={184} />
                          <span>{templates[k][0]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <button
                  className="back"
                  onClick={() => {
                    setGallery(true)
                    setMode('design')
                  }}
                >
                  <ChevronLeft /> Back to starters
                </button>
              )}
            </section>
            <section className="editor">
              <div className="stageHead">
                <div className="steps">
                  {stages.map((s, i) => (
                    <span key={s} className={i === step ? 'now' : i < step ? 'past' : ''}>
                      {i !== 0 && <i />}
                      <b>{i < step ? <Check size={16} /> : i + 1}</b>
                      {s}
                    </span>
                  ))}
                </div>
                <div className="toolRow">
                  <button
                    className="round"
                    title="Undo"
                    aria-label="Undo"
                    disabled={!undo.length}
                    onClick={undoLast}
                  >
                    <Undo2 />
                  </button>
                  <button
                    className="round"
                    title="Redo"
                    aria-label="Redo"
                    disabled={!redo.length}
                    onClick={redoLast}
                  >
                    <Redo2 />
                  </button>
                  <i />
                  <button className="saveButton" onClick={save}>
                    <Save />
                    Save
                  </button>
                  <button
                    className="round"
                    title="Export a file"
                    aria-label="Export"
                    onClick={() => open('export')}
                  >
                    <Download />
                  </button>
                </div>
              </div>
              <div
                className={
                  'stage' +
                  (built ? ' model' : '') +
                  (photo || (!built && (d.kind === 'tile' || project.trace)) ? ' photo' : '')
                }
              >
                <div className="stageTitle">
                  <button
                    onClick={() => {
                      title(d.name)
                      open('rename')
                    }}
                  >
                    {d.name}
                    <Pencil size={16} />
                  </button>
                  <span>
                    {built
                      ? built.dimensions.map((n) => +n.toFixed(1)).join(' × ') + ' mm'
                      : photo
                        ? 'Reference photo'
                        : d.kind === 'tile'
                          ? 'Tile plan · Dark areas rise'
                          : project.trace
                            ? project.scan
                              ? project.scan.photos.length + ' photo spin'
                              : project.rounded
                                ? 'Rounded outline plan'
                                : 'Two-view outline plan'
                            : d.sculpt
                              ? d.sculpt.forms.length + ' shapes · Draft'
                              : 'Idea picture'}
                  </span>
                  {project.reference && ((d.kind !== 'tile' && !project.trace) || !!built) && (
                    <button className="compareLink" onClick={() => open('compare')}>
                      <Images />
                      Compare photo
                    </button>
                  )}
                </div>
                {built ? (
                  <Viewer model={built} inspect />
                ) : (
                  <div className="picture">
                    {photo || d.kind === 'tile' || project.trace ? (
                      <img src={photo || project.reference} alt="Idea to turn into a draft" />
                    ) : (
                      <Artwork design={d} />
                    )}
                  </div>
                )}
                {busy && (
                  <div className="busy">
                    <LoaderCircle className="spin" />
                    {busy}
                    {buddyRequest && (
                      <button type="button" className="secondary" onClick={stopBuddy}>
                        Stop designing
                      </button>
                    )}
                  </div>
                )}
                <div className="stageBottom">
                  {built ? (
                    <div className="stageActions">
                      <button className="secondary" onClick={() => render(undefined)}>
                        <ImageIcon />
                        Picture
                      </button>
                      <button
                        className="secondary"
                        disabled={!!busy}
                        onClick={modifyCopy}
                        title="Add a name, make holes and change the mesh on a separate copy"
                      >
                        <Wrench />
                        Modify a copy
                      </button>
                    </div>
                  ) : photo ? (
                    <button className="secondary" onClick={() => open('paint')}>
                      <Brush />
                      Edit picture
                    </button>
                  ) : (
                    <button
                      className="tip"
                      onClick={() => open(d.sculpt ? 'parts' : project.trace ? 'reference' : 'upgrade')}
                    >
                      <Lightbulb />
                      {d.sculpt ? 'Adjust a shape' : project.trace ? 'Edit photos' : 'Improve it'}
                    </button>
                  )}
                  {built ? (
                    <button className="primary" onClick={() => open('check')}>
                      <ScanEye />
                      Check my model <ArrowRight />
                    </button>
                  ) : photo ? (
                    <button
                      className="primary"
                      onClick={() => {
                        setPrompt((prompt || project.brief || '').slice(0, 880))
                        open('reference')
                      }}
                    >
                      Draft from photo
                      <ArrowRight />
                    </button>
                  ) : (
                    <button className="primary" disabled={!!busy} onClick={build}>
                      <Box /> Build in 3D <ArrowRight />
                    </button>
                  )}
                </div>
              </div>
              <div className="editing">
                {photo ? (
                  <div className="photoNote">
                    <Camera />
                    <div>
                      <b>Look closely before you build</b>
                      <p>Which parts should stay? What should be stronger? Tell your buddy when you draft.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="colorGroup">
                      <div className="miniTitle">
                        <b>Colors</b>
                        {!project.trace && !['tray', 'vase', 'tile'].includes(d.kind) && (
                          <button onClick={() => chooseShade(shade === 'color' ? 'accent' : 'color')}>
                            {shade === 'color' ? 'Main' : 'Accent'} <ChevronDown />
                          </button>
                        )}
                      </div>
                      <div className="swatches">
                        {colors.map((c) => (
                          <button
                            key={c}
                            style={{ background: c }}
                            aria-label={'Use ' + c}
                            className={d[shade].toLowerCase() === c ? 'selectedColor' : ''}
                            onClick={() => change({ [shade]: c })}
                          >
                            {d[shade].toLowerCase() === c && <Check size={17} />}
                          </button>
                        ))}
                        <label title="Custom color">
                          <Plus />
                          <input
                            type="color"
                            aria-label="Custom color"
                            value={d[shade]}
                            onChange={(e) => change({ [shade]: e.target.value })}
                          />
                        </label>
                      </div>
                    </div>
                    <div className="divider" />
                    <div className="sizeGroup">
                      <div className="miniTitle">
                        <b>Size</b>
                        <span>
                          <input
                            aria-label="Size in millimeters"
                            value={slider ?? d.size}
                            type="number"
                            min={d.sculpt || project.trace ? 40 : minimumSize[d.kind]}
                            max={180}
                            onChange={(e) => slide(Number(e.target.value))}
                            onBlur={(e) => finishSize(Number(e.target.value))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur()
                            }}
                          />
                          mm
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Longest side"
                        min={d.sculpt || project.trace ? 40 : minimumSize[d.kind]}
                        max="180"
                        value={slider ?? d.size}
                        onChange={(e) => slide(Number(e.target.value))}
                        onPointerUp={(e) => finishSize(Number(e.currentTarget.value))}
                        onKeyUp={(e) => finishSize(Number(e.currentTarget.value))}
                        onBlur={(e) => finishSize(Number(e.currentTarget.value))}
                      />
                    </div>
                    {d.kind === 'custom' && !!d.parts?.length && !d.sculpt && !project.trace && (
                      <>
                        <div className="divider" />
                        <div className="detailGroup sculptTools">
                          <button className="secondary" onClick={() => open('parts')}>
                            <Layers />
                            Edit as shapes
                          </button>
                        </div>
                      </>
                    )}
                    {d.sculpt && (
                      <>
                        <div className="divider" />
                        <div className="detailGroup sculptTools">
                          <button className="secondary" onClick={() => open('parts')}>
                            <Layers />
                            Edit parts
                          </button>
                          {project.reference ? (
                            <button className="secondary" disabled={!!busy} onClick={() => open('reference')}>
                              <Sparkles />
                              {enabled(prefs, 'subq') ? 'Revise with SubQ' : 'Refine from photos'}
                            </button>
                          ) : (
                            <button className="secondary" disabled={!!busy} onClick={() => open('coach')}>
                              <WandSparkles />
                              Design coach
                            </button>
                          )}
                        </div>
                      </>
                    )}
                    {d.kind !== 'custom' && (
                      <>
                        <div className="divider" />
                        <div className="detailGroup">
                          {d.kind === 'tag' ? (
                            <label>
                              Label
                              <input
                                value={typing ?? d.text ?? 'KALEB'}
                                aria-label="Name tag text"
                                maxLength={7}
                                onChange={(e) =>
                                  writeText(e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ''))
                                }
                                onBlur={finishText}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') e.currentTarget.blur()
                                }}
                              />
                            </label>
                          ) : (
                            <>
                              <b>
                                {
                                  (
                                    {
                                      robot: 'Details',
                                      rocket: 'Fin width',
                                      top: 'Grip',
                                      vase: 'Walls',
                                      tray: 'Walls',
                                      tile: 'Base',
                                    } as const
                                  )[d.kind]
                                }
                              </b>
                              <div>
                                {(d.kind === 'robot'
                                  ? ['Simple', 'Fun', 'Extra']
                                  : ['Light', 'Mid', 'Thick']
                                ).map((name, i) => (
                                  <button
                                    className={
                                      ((d.detail ?? 0) >= 80 ? 2 : (d.detail ?? 0) >= 55 ? 1 : 0) === i
                                        ? 'picked'
                                        : ''
                                    }
                                    key={name}
                                    onClick={() => change({ detail: [15, 58, 90][i] })}
                                  >
                                    {name}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </section>
          </main>
        </>
      )}
      {popup && content && (
        <Modal
          key={popup}
          close={
            popup === 'importScreen'
              ? () => open('importGuide')
              : popup === 'importGuide' || popup === 'importSettings'
                ? () => openModels()
                : popup === 'screen'
                  ? () => open('guide')
                  : popup === 'settings' && photoResume
                    ? () => open('reference')
                    : () => {
                        resumePhoto(undefined)
                        if (coachResume) {
                          resumeCoach(false)
                          open('coach')
                        } else close()
                      }
          }
          wide={
            popup === 'lab' ||
            popup === 'coach' ||
            popup === 'videos' ||
            popup === 'dino' ||
            popup === 'saved' ||
            popup === 'imports' ||
            popup === 'check' ||
            popup === 'compare' ||
            popup === 'photoStyle' ||
            popup === 'renderPhoto' ||
            popup === 'remix' ||
            popup === 'illustrate' ||
            popup === 'paint' ||
            popup === 'reference' ||
            popup === 'parts'
          }
          raw={popup === 'guide' || popup === 'importGuide'}
        >
          {content}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {error && (
        <div className="toast failure" role="alert">
          <span>{error}</span>
          <button className="round" onClick={() => setError('')}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <PrinterProvider>
    <App />
  </PrinterProvider>,
)

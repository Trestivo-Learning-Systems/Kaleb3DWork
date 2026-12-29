import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  LoaderCircle,
  RotateCcw,
  ScanEye,
  Upload,
  X,
} from 'lucide-react'
import { measureMesh } from '../analysis'
import { jpeg } from '../storage'
import type { Design } from '../contracts'
import type { Model } from '../geometry'
import { views, Viewer } from '../Viewer'
import { scanPhoto, buildScan, type ScanSet } from './scan'
import './scan.css'

type Props = {
  canReview: boolean
  front: string
  size: number
  initial?: ScanSet
  back: () => void
  keep: (scan: ScanSet, m: Model) => void
}
type PhotoCheck = { overlay?: string; warning?: string; error?: string; loading: boolean }

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
const angleFor = (index: number, count: number) => Math.round((360 * index) / count)

export function PhotoScan({ canReview, front, size: startingSize, initial, back, keep }: Props) {
  const [photos, setPhotos] = useState<string[]>(() =>
    initial?.photos?.length ? [...initial.photos] : [front],
  )
  const [checks, setChecks] = useState<PhotoCheck[]>([])
  const [trim, setTrim] = useState(initial?.trim ?? 0)
  const [sensitivity, setSensitivity] = useState(initial?.sensitivity ?? 50)
  const [elevation, setElevation] = useState(initial?.elevation ?? 10)
  const [distance, setDistance] = useState(initial?.distance ?? 6)
  const [distanceKnown, setDistanceKnown] = useState(initial ? initial.distance !== 6 : false)
  const [reverse, setReverse] = useState(initial?.reverse ?? false)
  const [cropped, setCropped] = useState(initial?.cropped ?? false)
  const [size, setSize] = useState(clamp(startingSize || 90, 40, 180))
  const [phase, setPhase] = useState<'capture' | 'build' | 'result'>('capture')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [built, setBuilt] = useState<{ scan: ScanSet; model: Model; scores: number[]; tiny: boolean }>()
  const [advice, setAdvice] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [notice, setNotice] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const active = useRef(true)
  const building = useRef(false)
  const sequence = useRef(0)
  const [importing, setImporting] = useState(false)
  const loadingFiles = useRef(false)
  const runId = useRef(0)

  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      runId.current++
    }
  }, [])

  useEffect(() => {
    const id = ++runId.current
    setChecks(photos.map(() => ({ loading: true })))
    Promise.all(
      photos.map(async (url, index) => {
        const previous = photos.indexOf(url)
        if (previous !== index)
          return {
            loading: false,
            error: 'Same as photo ' + (previous + 1) + '. Replace this one with a new angle.',
          }
        try {
          const result = await scanPhoto(url, sensitivity)
          return { overlay: result.overlay, warning: result.warning, loading: false }
        } catch (cause) {
          return {
            error: cause instanceof Error ? cause.message : 'I could not check this photo.',
            loading: false,
          }
        }
      }),
    ).then((items) => {
      if (id === runId.current) setChecks(items)
    })
    return () => {
      if (id === runId.current) runId.current++
    }
  }, [photos, sensitivity])

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || loadingFiles.current || building.current) return
    loadingFiles.current = true
    setImporting(true)
    setNotice('')
    const remaining = Math.max(0, 24 - photos.length)
    const chosen = Array.from(files).slice(0, remaining)
    const total = files.length
    // Keep only two full-resolution phone images decoded at once.
    const results: PromiseSettledResult<string>[] = []
    for (let i = 0; i < chosen.length; i += 2) {
      if (!active.current) return
      results.push(...(await Promise.allSettled(chosen.slice(i, i + 2).map((file) => jpeg(file)))))
    }
    setImporting(false)
    loadingFiles.current = false
    const incoming = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
    if (incoming.length) setPhotos((current) => [...current, ...incoming].slice(0, 24))
    const failed = results.filter((result) => result.status === 'rejected').length
    if (total > remaining && failed)
      setNotice(`Added ${incoming.length} in order. ${failed} could not be opened. The limit is 24 photos.`)
    else if (total > remaining) setNotice(`Added ${incoming.length} in order. The limit is 24 photos.`)
    else if (failed)
      setNotice(
        `${failed} photo${failed === 1 ? '' : 's'} could not be opened. Choose or replace those photos again.`,
      )
    else if (incoming.length)
      setNotice(
        `Added ${incoming.length} ${incoming.length === 1 ? 'photo' : 'photos'} in the order selected.`,
      )
    else setNotice('No photos were added.')
    if (pick.current) pick.current.value = ''
  }

  const shift = (index: number, delta: number) => {
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= photos.length) return
    setPhotos((current) => {
      const next = [...current]
      const [item] = next.splice(index, 1)
      next.splice(nextIndex, 0, item)
      return next
    })
  }

  const remove = (index: number) => {
    setPhotos((current) => current.filter((_, i) => i !== index))
    setNotice(
      photos.length - 1 < 4
        ? 'Photo removed. Add more views to reach the 4-photo minimum.'
        : 'Photo removed from the spin.',
    )
  }

  const replacePhoto = async (index: number, file: File | undefined) => {
    if (!file || loadingFiles.current || building.current) return
    loadingFiles.current = true
    setImporting(true)
    try {
      const replacement = await jpeg(file)
      setPhotos((current) => current.map((photo, i) => (i === index ? replacement : photo)))
      setNotice(`Photo ${index + 1} was replaced.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'I could not open that photo.')
    } finally {
      setImporting(false)
      loadingFiles.current = false
    }
  }

  const makeScan = (): ScanSet => ({
    photos: [...photos],
    elevation,
    distance: distanceKnown ? distance : 6,
    reverse,
    sensitivity,
    cropped,
    trim,
  })

  const build = async () => {
    if (
      loadingFiles.current ||
      building.current ||
      photos.length < 4 ||
      photos.length > 24 ||
      checks.length !== photos.length ||
      checks.some((item) => item.loading || item.error)
    )
      return
    building.current = true
    const ticket = ++sequence.current
    const running = () => active.current && ticket === sequence.current
    setAdvice('')
    setPhase('build')
    setError('')
    setProgress('Getting the photos ready…')
    active.current = true
    const scan = makeScan()
    const design: Design = {
      kind: 'custom',
      name: 'Photo spin',
      size,
      color: '#21b8aa',
      accent: '#ff9937',
    }
    try {
      const result = await buildScan(
        design,
        scan,
        (line) => {
          if (running()) setProgress(line)
        },
        () => {
          if (!running()) throw new Error('Scan stopped')
        },
      )
      if (!running()) return
      setBuilt({ scan, model: result.model, scores: result.scores, tiny: measureMesh(result.model).tiny })
      setPhase('result')
      setProgress('')
    } catch (cause) {
      if (running()) {
        setError(cause instanceof Error ? cause.message : 'I could not build a scan from these photos.')
        setPhase('capture')
        setProgress('')
      }
    } finally {
      if (ticket === sequence.current) building.current = false
    }
  }

  const stop = () => {
    ++sequence.current
    building.current = false
    setPhase('capture')
    setProgress('')
    setNotice('Scan stopped. Your photos are still here.')
  }

  if (phase === 'build')
    return (
      <div className="photoScan photoScanWorking">
        <div className="photoScanWaitIcon">
          <LoaderCircle className="spin" size={38} />
        </div>
        <h2 role="status">{progress || 'Building your photo spin…'}</h2>
        <p>We’re lining up the outlines on this computer. This can take a little while.</p>
        <button className="photoScanButton soft" onClick={stop}>
          <ArrowLeft size={17} /> Back to capture settings
        </button>
        <small>Your photos stay on this computer.</small>
      </div>
    )

  if (phase === 'result' && built) {
    const other = 1 + built.scores.slice(1).indexOf(Math.min(...built.scores.slice(1)))
    const worst = built.scores.indexOf(Math.min(...built.scores))
    const review = async () => {
      if (!canReview || reviewing || advice) return
      setReviewing(true)
      try {
        const message = await window.studio.inspectSpin({
          first: built.scan.photos[0],
          other: built.scan.photos[other],
          sheet: views(built.model),
          angle: ((built.scan.reverse ? -1 : 1) * 360 * other) / built.scores.length,
          number: other + 1,
        })
        if (active.current) setAdvice(message)
      } catch {
        if (active.current)
          setAdvice('SubQ could not finish this check. You can still turn the model and use your scan.')
      } finally {
        if (active.current) setReviewing(false)
      }
    }
    const scoreText = (value: number) => `${Math.round(clamp(value <= 1 ? value * 100 : value, 0, 100))}%`
    const average = built.scores.length
      ? built.scores.reduce((total, value) => total + value, 0) / built.scores.length
      : 0
    return (
      <div className="photoScan photoScanResult">
        <header className="photoScanHead">
          <div className="photoScanMark">
            <Check size={18} />
          </div>
          <div>
            <h2>Your photo spin</h2>
            <p>Turn it around and check the whole shape.</p>
          </div>
        </header>
        <div className="photoScanCompare">
          <div className="photoScanViewer">
            <Viewer model={built.model} />
          </div>
          <section className="photoScanScores">
            <h3>Outline match</h3>
            <strong className="photoScanScore">{scoreText(average)}</strong>
            <p>
              Average for the {built.scores.length} pictures you used. Check photo {worst + 1} first.
            </p>
            <ol>
              {built.scores.map((value, index) => (
                <li key={index}>
                  <span>Photo {index + 1}</span>
                  <b>{scoreText(value)}</b>
                </li>
              ))}
            </ol>
            <p className="photoScanCaveat">
              {built.tiny && (
                <>
                  <b>Small footprint.</b> Try Undo scan, then Flatten bottom in Advanced options. Check for
                  lost details.
                  <br />
                </>
              )}
              An outline can match a mirror image too. Check left and right, hidden details and the base
              before printing.
            </p>
          </section>
        </div>
        <div className="photoScanResultPhotos" aria-label="Photos used for this scan">
          {built.scan.photos.map((photo, index) => (
            <div key={index} className={index === worst ? 'scanLowest' : undefined}>
              <span>{index + 1}</span>
              <img src={photo} alt={`Scan photo ${index + 1}`} />
            </div>
          ))}
        </div>
        {canReview && (
          <div className="scanCoach">
            {advice ? (
              <p role="status">
                <b>SubQ</b> · {advice}
              </p>
            ) : (
              <>
                <p>
                  Share photos 1 and {other + 1} and six model views with SubQ for one tip. One paid request.
                </p>
                <button className="photoScanButton soft" disabled={reviewing} onClick={() => void review()}>
                  {reviewing ? 'Checking…' : 'Ask SubQ'}
                </button>
              </>
            )}
          </div>
        )}
        <footer className="photoScanFooter">
          <button className="photoScanButton soft" disabled={reviewing} onClick={() => setPhase('capture')}>
            <ArrowLeft size={17} /> Undo scan
          </button>
          <button className="photoScanButton primary" onClick={() => keep(built.scan, built.model)}>
            Use this scan <ArrowRight size={17} />
          </button>
        </footer>
      </div>
    )
  }

  const ready = checks.length === photos.length && checks.every((item) => !item.loading)
  const canBuild =
    !importing && ready && photos.length >= 4 && photos.length <= 24 && !checks.some((item) => item.error)
  const direction = reverse ? 'Counter-clockwise' : 'Clockwise'
  return (
    <div className="photoScan">
      <header className="photoScanHead">
        <div className="photoScanMark">
          <ScanEye size={19} />
        </div>
        <div>
          <h2>Photo spin</h2>
          <p>Make a 3D shape from a circle of pictures.</p>
        </div>
      </header>

      <div className="photoScanTips">
        <div>
          <b>Keep the camera still</b>
          <span>Center the whole object. Keep the same zoom and distance.</span>
        </div>
        <div>
          <b>Turn the object evenly</b>
          <span>Use a plain, contrasting background and turn by the same amount each photo.</span>
        </div>
        <p>
          For a toy with a nose, turn it until the nose points LEFT in the right-side photo. Keep the camera
          at the same height.
        </p>
      </div>

      <div className="photoScanBody">
        <section className="photoScanGallery">
          <div className="photoScanSectionHead">
            <div>
              <h3>Your photo order</h3>
              <span>
                {photos.length} of 24 photos ·{' '}
                {importing
                  ? 'opening pictures…'
                  : checks.some((item) => item.error)
                    ? 'check highlighted pictures'
                    : photos.length >= 4
                      ? 'ready to check'
                      : `add ${4 - photos.length} more`}
              </span>
            </div>
            <label className={`photoScanButton addPhotos ${photos.length >= 24 ? 'disabled' : ''}`}>
              <Upload size={16} /> Add photos
              <input
                ref={pick}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={importing || photos.length >= 24}
                onChange={(event) => void addFiles(event.currentTarget.files)}
              />
            </label>
          </div>
          <div className="photoScanGrid">
            {photos.map((photo, index) => {
              const check = checks[index]
              const stepAngle = angleFor(index, photos.length)
              const angle = reverse && stepAngle ? 360 - stepAngle : stepAngle
              const special =
                index === 0
                  ? 'Front'
                  : Math.abs(angle - 90) <= 360 / photos.length / 2
                    ? 'Right side'
                    : Math.abs(angle - 180) <= 360 / photos.length / 2
                      ? 'Back'
                      : ''
              return (
                <article className="photoScanThumb" key={`${index}-${photo.slice(-18)}`}>
                  <div className="photoScanThumbImage">
                    <img src={photo} alt={`Photo ${index + 1}`} />
                    {check?.overlay && (
                      <img className="photoScanOverlay" src={check.overlay} alt="Detected object outline" />
                    )}
                    {check?.loading && (
                      <span className="photoScanChecking">
                        <LoaderCircle className="spin" size={14} /> checking
                      </span>
                    )}
                    <span className="photoScanNumber">{index + 1}</span>
                    <span className="photoScanDegree">{angle}°</span>
                  </div>
                  <div className="photoScanThumbMeta">
                    <b>{special || `View ${index + 1}`}</b>
                    <span>
                      {check?.warning
                        ? 'Check outline'
                        : check?.error
                          ? 'Needs a clear photo'
                          : check?.loading
                            ? 'Checking…'
                            : 'Outline found'}
                    </span>
                  </div>
                  {check?.warning && <small className="photoScanWarning">{check.warning}</small>}
                  {check?.error && <small className="photoScanWarning">{check.error}</small>}
                  <div className="photoScanThumbActions">
                    <button
                      aria-label={`Move photo ${index + 1} earlier`}
                      title="Move earlier"
                      disabled={importing || index === 0}
                      onClick={() => shift(index, -1)}
                    >
                      <ArrowLeft size={15} />
                    </button>
                    <button
                      aria-label={`Move photo ${index + 1} later`}
                      title="Move later"
                      disabled={importing || index === photos.length - 1}
                      onClick={() => shift(index, 1)}
                    >
                      <ArrowRight size={15} />
                    </button>
                    <label className="photoScanReplace" title="Replace this photo">
                      <Upload size={14} />
                      <input
                        disabled={importing}
                        aria-label={`Replace photo ${index + 1}`}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(event) => void replacePhoto(index, event.currentTarget.files?.[0])}
                      />
                    </label>
                    <button
                      disabled={importing}
                      aria-label={`Remove photo ${index + 1}`}
                      title="Remove photo"
                      onClick={() => remove(index)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
          {notice && (
            <p className="photoScanNotice" role="status">
              {notice}
            </p>
          )}
        </section>

        <aside className="photoScanSettings">
          <div className="photoScanField">
            <label htmlFor="photo-spin-size">
              Model size <strong>{size} mm</strong>
            </label>
            <input
              id="photo-spin-size"
              aria-label="Model size"
              type="range"
              min="40"
              max="180"
              step="1"
              value={size}
              onChange={(event) => setSize(+event.currentTarget.value)}
            />
            <small>Longest side of the finished shape.</small>
          </div>
          <div className="photoScanField">
            <label htmlFor="photo-spin-elevation">
              Camera elevation <strong>{elevation}°</strong>
            </label>
            <input
              id="photo-spin-elevation"
              aria-label="Camera elevation"
              type="range"
              min="0"
              max="35"
              step="1"
              value={elevation}
              onChange={(event) => setElevation(+event.currentTarget.value)}
            />
            <div className="photoScanShortcuts">
              <button onClick={() => setElevation(0)}>Level · 0°</button>
              <button onClick={() => setElevation(10)}>Gentle · 10°</button>
              <button onClick={() => setElevation(30)}>High · 30°</button>
            </div>
            <small>Match the angle you used. A higher camera can show more of a toy’s back.</small>
          </div>
          <div className="photoScanDirection">
            <div>
              <b>Turn direction</b>
              <span>{direction} · same step each photo</span>
            </div>
            <button
              className={reverse ? 'picked' : ''}
              aria-label="Reverse turn direction"
              aria-pressed={reverse}
              onClick={() => setReverse((value) => !value)}
            >
              <RotateCcw size={16} /> Reverse
            </button>
          </div>
          <details className="photoScanAdvanced">
            <summary>
              Advanced options <ChevronDown size={16} />
            </summary>
            <label className="photoScanCheck">
              <input
                type="checkbox"
                checked={distanceKnown}
                onChange={(event) => setDistanceKnown(event.currentTarget.checked)}
              />{' '}
              I know the camera distance
            </label>
            {distanceKnown && (
              <div className="photoScanField">
                <label htmlFor="photo-spin-distance">
                  Distance <strong>{distance} object lengths</strong>
                </label>
                <input
                  id="photo-spin-distance"
                  type="range"
                  min="2"
                  max="20"
                  step="0.1"
                  value={distance}
                  onChange={(event) => setDistance(+event.currentTarget.value)}
                />
              </div>
            )}
            <fieldset className="photoScanFraming">
              <legend>Photo framing</legend>
              <label>
                <input
                  type="radio"
                  name="scan-framing"
                  checked={!cropped}
                  onChange={() => setCropped(false)}
                />{' '}
                Same framing <small>Recommended. Whole object stays in frame.</small>
              </label>
              <label>
                <input type="radio" name="scan-framing" checked={cropped} onChange={() => setCropped(true)} />{' '}
                Cropped pictures <small>For auto-cropped photos or changing zoom.</small>
              </label>
            </fieldset>
            <div className="photoScanField">
              <label htmlFor="photo-spin-sensitivity">
                Outline sensitivity <strong>{sensitivity}</strong>
              </label>
              <input
                id="photo-spin-sensitivity"
                type="range"
                min="0"
                max="100"
                step="1"
                value={sensitivity}
                onChange={(event) => setSensitivity(+event.currentTarget.value)}
              />
            </div>
            <div className="photoScanField">
              <label htmlFor="spin-trim">
                Flatten bottom <strong>{trim ? trim + '%' : 'Off'}</strong>
              </label>
              <input
                type="range"
                id="spin-trim"
                min="0"
                max="30"
                step="1"
                value={trim}
                onChange={(e) => setTrim(+e.target.value)}
              />
              <small>
                Cut away a pointed underside for a wider foot. This can remove toes or wheels. Try 5% and
                check the result.
              </small>
            </div>
          </details>
        </aside>
      </div>
      {error && (
        <p className="photoScanError" role="alert">
          {error}
        </p>
      )}
      <footer className="photoScanFooter">
        <button className="photoScanButton soft" onClick={back}>
          <ArrowLeft size={17} /> Back
        </button>
        {checks.some((c) => c.error) && (
          <button
            className="photoScanButton soft"
            onClick={() => setSensitivity(sensitivity >= 50 ? 25 : sensitivity > 10 ? 10 : 50)}
          >
            Try sensitivity {sensitivity >= 50 ? 25 : sensitivity > 10 ? 10 : 50}
          </button>
        )}
        <button className="photoScanButton primary" disabled={!canBuild} onClick={() => void build()}>
          {importing || checks.some((item) => item.loading) ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <Camera size={17} />
          )}{' '}
          Build photo spin <ArrowRight size={17} />
        </button>
      </footer>
      <p className="photoScanFootnote">
        Scanning stays on this computer. You can ask SubQ for a separate photo review afterward.
      </p>
    </div>
  )
}

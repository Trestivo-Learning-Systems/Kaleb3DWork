import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ImagePlus, LoaderCircle, ScanEye, X } from 'lucide-react'
import type { SculptRequest } from '../contracts'
import type { Model } from '../geometry'
import { Viewer, views } from '../Viewer'
import { message } from '../Dialogs'
import { jpeg } from '../storage'
import { imageGuidance } from './outline'
import { autoRequestLimit, autoReview, type AutoResult } from './reviewLoop'
import { meshFeedback } from './meshFeedback'
import { photoTarget, comparisonImage, projectedGuidance, type PhotoTarget } from './registration'

const percent = (n: number) => (n * 100).toFixed(1) + '%'
export type ExtraReviewPhotos = { front?: string; rear?: string }
type ExtraRole = keyof ExtraReviewPhotos
type Role = 'main' | 'right' | ExtraRole
type ReviewPhoto = { role: Role; label: string; url: string }
type OutlinePreview = { target: PhotoTarget; green: string }
type Props = {
  input: SculptRequest
  otherPhotos?: ExtraReviewPhotos
  canUseSubQ?: boolean
  preferLocal?: boolean
  back: (otherPhotos?: ExtraReviewPhotos) => void
  keep: (model: Model, note: string, otherPhotos?: ExtraReviewPhotos, localOnly?: boolean) => void
}

export function AutoReview({ input, otherPhotos, canUseSubQ = true, preferLocal, back, keep }: Props) {
  const { front, side, view, current } = input
  const [extra, setExtra] = useState<ExtraReviewPhotos>(otherPhotos ?? {})
  const [exclude, setExclude] = useState<Partial<Record<ExtraRole, boolean>>>({})
  const [uploading, setUploading] = useState<ExtraRole>()
  const [reading, setReading] = useState<{
    photos: ReviewPhoto[]
    outlines: Partial<Record<Role, OutlinePreview>>
  }>()
  const photos = useMemo<ReviewPhoto[]>(
    () => [
      { role: 'main', label: view === 'angle' ? 'Main picture' : 'Front', url: front },
      ...(side ? [{ role: 'right' as const, label: 'Right side', url: side }] : []),
      ...(view === 'angle' && extra.front
        ? [{ role: 'front' as const, label: 'Front', url: extra.front }]
        : []),
      ...(extra.rear ? [{ role: 'rear' as const, label: 'Rear', url: extra.rear }] : []),
    ],
    [front, side, view, extra.front, extra.rear],
  )
  const ready = reading?.photos === photos
  const outlines = ready ? reading.outlines : undefined
  const [trustReduced, confirmReduced] = useState(false)
  const reduced = photos.some(({ role }) => outlines?.[role]?.target.reducedShadows)
  const chosenTarget = (role: Role) => {
    if ((role === 'front' || role === 'rear') && exclude[role]) return
    const target = outlines?.[role]?.target
    return target?.reducedShadows && !trustReduced ? undefined : target
  }
  const chosenFront = photos.some(({ role }) => role === 'front') ? chosenTarget('front') : undefined
  const chosenRear = chosenTarget('rear')
  const unavailable =
    ready &&
    photos.some(({ role }) =>
      role === 'front' || role === 'rear' ? !exclude[role] && !chosenTarget(role) : !chosenTarget(role),
    )
  const [error, fail] = useState('')
  const [busy, progress] = useState('')
  const [status, count] = useState(0)
  const [saveCredits, setSaveCredits] = useState(false)
  const [result, show] = useState<AutoResult>()
  const [choice, choose] = useState<'original' | 'best' | 'alternative'>('best')
  const active = useRef(true)
  const lock = useRef(false)
  const stop = () => {
    if (!active.current) throw Error('Stopped')
  }
  const [localRun, setLocalRun] = useState(false)
  const cap = autoRequestLimit(!!current, saveCredits)
  const requestWord = cap === 1 ? 'request' : 'requests'
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    let valid = true
    confirmReduced(false)
    Promise.all(
      photos.map(async ({ role, url }) => {
        try {
          const target = await photoTarget(url, 50, true)
          if (target) return [role, { target, green: comparisonImage(target.mask, target.mask) }] as const
        } catch {
          // An unreadable image can stay visible for manual comparison.
        }
      }),
    ).then((items) => {
      if (valid)
        setReading({ photos, outlines: Object.fromEntries(items.filter((item) => item !== undefined)) })
    })
    return () => {
      valid = false
    }
  }, [photos])
  const cancel = () => {
    active.current = false
    back(extra)
  }
  async function upload(role: ExtraRole, file: File) {
    if (uploading || lock.current) return
    fail('')
    setUploading(role)
    try {
      const photo = await jpeg(file)
      if (active.current) {
        setExtra((prior) => ({ ...prior, [role]: photo }))
        setExclude((prior) => ({ ...prior, [role]: false }))
      }
    } catch (e) {
      if (active.current) fail(message(e))
    } finally {
      if (active.current) setUploading(undefined)
    }
  }
  async function localOnlyRequest(): Promise<never> {
    throw Error('Local refinement stays on this computer.')
  }
  async function run(localOnly: boolean) {
    if (lock.current || !ready || uploading || (localOnly ? !current : !canUseSubQ)) return
    setLocalRun(localOnly)
    lock.current = true
    fail('')
    count(0)
    progress('Reading your photos…')
    try {
      // Only the main and optional right photos are copied into a paid
      // request. The extras enter the local fitter as normalized masks.
      const chosen = [
        unavailable ? undefined : chosenTarget('main'),
        ...(side ? [unavailable ? undefined : chosenTarget('right')] : []),
      ]
      const guide =
        localOnly || unavailable
          ? ''
          : view === 'front'
            ? await imageGuidance(front, side, input.size)
            : projectedGuidance(chosen[0])
      stop()
      const answer = await autoReview(
        { ...input, brief: [input.brief, guide].filter(Boolean).join('\n') },
        {
          targets: chosen,
          extraTargets: unavailable ? undefined : { front: chosenFront, rear: chosenRear },
          draft: localOnly ? localOnlyRequest : window.studio.sculpt,
          review: localOnly ? localOnlyRequest : window.studio.refine,
          sheet: views,
          stop,
          progress: (line, n) => {
            stop()
            progress(line)
            count(n)
          },
        },
        { saveCredits, localOnly },
      )
      stop()
      show(answer)
      choose(answer.best === answer.original ? 'original' : 'best')
    } catch (e) {
      if (active.current) fail(message(e))
    } finally {
      lock.current = false
      if (active.current) progress('')
    }
  }
  if (busy)
    return (
      <div className="sculptPanel autoWait">
        <LoaderCircle className="spin" size={38} />
        <h2 role="status">{busy}</h2>
        <p>
          {localRun ? (
            'Checking and refining on this PC.'
          ) : (
            <>
              {status} of up to {cap} SubQ {requestWord}. This can take a few minutes.
            </>
          )}
        </p>
        <button className="secondary" onClick={cancel}>
          Stop after this step
        </button>
        {!localRun && (
          <p className="hintText">
            A request already sent can still use credits. Your project stays as it was.
          </p>
        )}
      </div>
    )
  if (!result)
    return (
      <div className="sculptPanel">
        <h2>
          <ScanEye /> Check my pictures
        </h2>
        <p>Look at the green shapes. Did I find the right edges?</p>
        <div className="fitChecks autoPhotoGrid">
          {photos.map(({ role, label, url }) => {
            const outline = outlines?.[role]
            const optional = role === 'front' || role === 'rear'
            return (
              <article className="autoInput" data-photo-role={role} key={role}>
                <header>
                  <b>{label}</b>
                  {optional && (
                    <button
                      type="button"
                      className="autoRemove"
                      aria-label={`Remove ${label.toLowerCase()} photo`}
                      onClick={() => setExtra((prior) => ({ ...prior, [role]: undefined }))}
                    >
                      <X size={15} />
                    </button>
                  )}
                </header>
                <div>
                  <img src={url} alt={label + ' reference'} />
                  {outline ? (
                    <img src={outline.green} alt={label + ' detected outline'} />
                  ) : (
                    <span>{ready ? 'I can’t see a clear outline.' : 'Looking for edges…'}</span>
                  )}
                </div>
                {outline?.target.warning && <small>{outline.target.warning}</small>}
                {optional && ready && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={!exclude[role]}
                      onChange={(event) => setExclude({ ...exclude, [role]: !event.target.checked })}
                    />
                    {label} outline in this check
                  </label>
                )}
              </article>
            )
          })}
        </div>
        <div className="autoUploads">
          {(['front', 'rear'] as const).map((role) =>
            (role === 'front' && view !== 'angle') || extra[role] ? null : (
              <label className="autoUpload" key={role}>
                <ImagePlus size={16} aria-hidden="true" />
                {uploading === role ? 'Reading photo…' : `Add ${role} photo`}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={`Add ${role} photo`}
                  disabled={!!uploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void upload(role, file)
                  }}
                />
              </label>
            ),
          )}
        </div>
        <p className="hintText">
          Optional front and rear photos stay on this computer. Use a straight view of the same object against
          a plain background.
        </p>
        {unavailable && (
          <p className="hintText">
            I can’t measure every outline yet. Check the pictures by eye or leave out an unclear optional
            view.
          </p>
        )}
        {reduced && (
          <>
            <label className="check">
              <input
                type="checkbox"
                checked={trustReduced}
                onChange={(e) => confirmReduced(e.target.checked)}
              />
              The green outlines look right
            </label>
            <p className="hintText">
              I reduced shadows. Check feet, gaps and edges in each green preview. Leave this off to compare
              by eye.
            </p>
          </>
        )}
        <p className="hintText">
          One photo gives clues about the visible shape. The other sides are estimates.
        </p>
        {canUseSubQ && (
          <>
            <p className="hintText">
              SubQ sees your main photo, the right photo if added, your instructions and the model views.
              Workbench checks the fit here.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={saveCredits}
                onChange={(e) => setSaveCredits(e.target.checked)}
                aria-describedby="auto-credit-hint"
              />
              Save credits
            </label>
            <p className="hintText" id="auto-credit-hint">
              Turn on Save credits for one review or repair. The full check can try twice.
            </p>
            <strong>
              Up to {cap} {requestWord} will use your SubQ credits.
            </strong>
          </>
        )}
        {current && (
          <p className="hintText">
            Local refinement checks the green outlines on this PC. It uses zero SubQ requests.
            {unavailable && ' Check the outlines above to turn it on.'}
          </p>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="secondary" onClick={cancel}>
            <ArrowLeft /> Back to photos
          </button>
          {current && (
            <button
              className={preferLocal || !canUseSubQ ? 'primary' : 'secondary'}
              disabled={!ready || !!uploading || unavailable}
              onClick={() => void run(true)}
            >
              Start local refinement
            </button>
          )}
          {canUseSubQ && (
            <button
              className={preferLocal ? 'secondary' : 'primary'}
              disabled={!ready || !!uploading}
              onClick={() => void run(false)}
            >
              Start auto refinement
            </button>
          )}
        </div>
      </div>
    )
  const { original, best, notes, alternative, registration } = result
  const selected = result[choice] ?? original
  const improved = best !== original
  const note =
    choice === 'alternative'
      ? 'You picked a different shape by eye.'
      : choice === 'original'
        ? 'I kept the first shape.'
        : notes
            .filter((n) => n.accepted)
            .map((n) => n.title)
            .join('. ') + '.'
  return (
    <div className="sculptPanel">
      <h2>
        <ScanEye /> Compare your models
      </h2>
      <p>
        {result.detailIdea
          ? 'Check the detail idea too. Some changes are hard to see in an outline.'
          : improved
            ? 'Switch between shapes and turn the model to check the back and top.'
            : alternative
              ? 'I couldn’t measure the outlines. Which shape looks closer to your pictures?'
              : 'I kept the draft. I couldn’t verify a closer match.'}
      </p>
      {(improved || alternative) && (
        <div className="choices photoPick autoPick">
          <button className={choice === 'original' ? 'sel' : ''} onClick={() => choose('original')}>
            First shape
          </button>
          {improved && (
            <button className={choice === 'best' ? 'sel' : ''} onClick={() => choose('best')}>
              Closer fit
            </button>
          )}
          {alternative && (
            <button className={choice === 'alternative' ? 'sel' : ''} onClick={() => choose('alternative')}>
              {registration ? 'Detail idea' : 'Other idea'}
            </button>
          )}
        </div>
      )}
      {choice === 'alternative' && result.detailIdea && <p className="fitNotes">{result.detailIdea}</p>}
      <div className="fitView">
        <div className="comparison">
          <div>
            <Viewer model={selected.model} key={choice} />
          </div>
        </div>
        <div>
          <div className="fitChecks autoResultGrid">
            {photos.map(({ role, label, url }) => {
              const target = chosenTarget(role)
              const index = target && registration ? registration.targets.indexOf(target) : -1
              const before = index >= 0 ? original.fit?.images[index] : undefined
              const after = index >= 0 ? selected.fit?.images[index] : undefined
              const comparing = !!before && !!after && selected !== original
              return (
                <article className="autoResult" data-photo-role={role} key={role}>
                  <b>{label}</b>
                  <img src={url} alt={label + ' photo'} />
                  {target && after ? (
                    <div className="autoOverlays">
                      {comparing && (
                        <figure>
                          <img
                            src={comparisonImage(target.mask, before)}
                            alt={label + ' first outline overlap'}
                          />
                          <figcaption>First · {percent(original.fit!.scores[index])}</figcaption>
                        </figure>
                      )}
                      <figure>
                        <img src={comparisonImage(target.mask, after)} alt={label + ' outline overlap'} />
                        <figcaption>
                          {comparing ? 'Fit' : 'Outline'} · {percent(selected.fit!.scores[index])}
                        </figcaption>
                      </figure>
                    </div>
                  ) : (
                    <small>Visual check</small>
                  )}
                </article>
              )
            })}
          </div>
          {registration && (
            <div className="maskKey">
              <b>Both</b>
              <b>Photo only</b>
              <b>Model only</b>
            </div>
          )}
        </div>
      </div>
      <p className="fitNotes">
        <strong>What I measured</strong> {meshFeedback(selected).display}
      </p>
      <p className="hintText">
        The scores measure the silhouette from each pictured angle. Turn the model to check hidden details and
        use your slicer to check thin spots and supports.
      </p>
      {(!selected.stats.balance || selected.stats.balance.margin <= 0 || selected.stats.tiny) && (
        <p className="buildIssue">Check the feet. Try a display base before printing.</p>
      )}
      {notes
        .filter((n) => n.title === 'Review stopped')
        .map((n) => (
          <p key={n.title} role="alert" className="error">
            Review stopped. {n.detail}
          </p>
        ))}
      <details>
        <summary>
          What did we try? · {result.calls} SubQ {result.calls === 1 ? 'request' : 'requests'}
        </summary>
        {notes.map((n, i) => (
          <p key={i}>
            <b>{n.title}</b>
            <br />
            {n.detail}
          </p>
        ))}
      </details>
      <div className="actions">
        <button className="secondary" onClick={cancel}>
          Back to photos
        </button>
        <button className="primary" onClick={() => keep(selected.model, note, extra, localRun)}>
          <Check />
          Use this model
        </button>
      </div>
    </div>
  )
}

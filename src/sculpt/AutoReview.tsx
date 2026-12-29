import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, LoaderCircle, ScanEye } from 'lucide-react'
import type { SculptRequest } from '../contracts'
import type { Model } from '../geometry'
import { Viewer, views } from '../Viewer'
import { message } from '../Dialogs'
import { imageGuidance } from './outline'
import { autoRequestLimit, autoReview, type AutoResult } from './reviewLoop'
import { meshFeedback } from './meshFeedback'
import {
  confirmedTargets,
  photoTarget,
  comparisonImage,
  projectedGuidance,
  type PhotoTarget,
} from './registration'

const percent = (n: number) => (n * 100).toFixed(1) + '%'
type Props = { input: SculptRequest; back: () => void; keep: (model: Model, note: string) => void }
export function AutoReview({ input, back, keep }: Props) {
  const { front, side, view, current } = input
  const [targets, masks] = useState<(PhotoTarget | undefined)[]>()
  const [trustReduced, confirmReduced] = useState(false)
  const reduced = targets?.some((t) => t?.reducedShadows)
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
  const cap = autoRequestLimit(!!current, saveCredits)
  const requestWord = cap === 1 ? 'request' : 'requests'
  useEffect(() => {
    active.current = true
    let valid = true
    masks(undefined)
    confirmReduced(false)
    Promise.all(
      [front, ...(side ? [side] : [])].map((url) => photoTarget(url, 50, true).catch(() => undefined)),
    ).then((items) => {
      if (valid) masks(items)
    })
    return () => {
      valid = false
      active.current = false
    }
  }, [front, side])
  const cancel = () => {
    active.current = false
    back()
  }
  async function run() {
    if (lock.current || !targets) return
    lock.current = true
    fail('')
    count(0)
    progress('Reading your photos…')
    try {
      const chosen = confirmedTargets(targets, trustReduced)
      const guide =
        view === 'front' ? await imageGuidance(front, side, input.size) : projectedGuidance(chosen[0])
      stop()
      const answer = await autoReview(
        { ...input, brief: [input.brief, guide].filter(Boolean).join('\n') },
        {
          targets: chosen,
          draft: window.studio.sculpt,
          review: window.studio.refine,
          sheet: views,
          stop,
          progress: (line, n) => {
            progress(line)
            count(n)
          },
        },
        { saveCredits },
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
          {status} of up to {cap} SubQ {requestWord}. This can take a few minutes.
        </p>
        <button className="secondary" onClick={cancel}>
          Stop after this step
        </button>
        <p className="hintText">
          A request already sent can still use credits. Your project stays as it was.
        </p>
      </div>
    )
  const name = (i: number) => (i ? 'Right side' : view === 'angle' ? 'Main picture' : 'Front')
  if (!result)
    return (
      <div className="sculptPanel">
        <h2>
          <ScanEye /> Check my pictures
        </h2>
        <p>Look at the green shapes. Did I find the right edges?</p>
        <div className="fitChecks">
          {[front, ...(side ? [side] : [])].map((url, i) => (
            <div className="autoInput" key={i}>
              <b>{name(i)}</b>
              <div>
                <img src={url} alt={name(i) + ' reference'} />
                {targets?.[i] ? (
                  <img
                    src={comparisonImage(targets[i]!.mask, targets[i]!.mask)}
                    alt={name(i) + ' detected outline'}
                  />
                ) : (
                  <span>{targets ? 'I can’t see a clear outline.' : 'Looking for edges…'}</span>
                )}
              </div>
              {targets?.[i]?.warning}
            </div>
          ))}
        </div>
        <p>
          {targets?.some((t) => !t)
            ? 'Try a plain background with space on every side. You can still compare by eye, but I won’t pick a winner.'
            : 'If any part looks missing, go back and try a clearer picture.'}
        </p>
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
              I reduced shadows. Check the feet, gaps and edges. Leave this off to compare by eye without
              scoring the shapes.
            </p>
          </>
        )}
        <p className="hintText">
          SubQ gets your pictures, instructions, parts, build notes and six views of the model. We’ll try
          changes and check the fit on this computer. You pick which model to keep.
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
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="actions">
          <button className="secondary" onClick={cancel}>
            <ArrowLeft /> Back to photos
          </button>
          <button className="primary" disabled={!targets} onClick={run}>
            Start auto refinement
          </button>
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
          <div className="fitChecks">
            {[front, ...(side ? [side] : [])].map((src, i) => (
              <div key={i}>
                <b>{name(i)}</b>
                <img src={src} alt={name(i) + ' photo'} />
                {registration && selected.fit && (
                  <>
                    <img
                      src={comparisonImage(registration.targets[i].mask, selected.fit.images[i])}
                      alt={name(i) + ' outline overlap'}
                    />
                    <strong>
                      {choice === 'best' && original.fit ? percent(original.fit.scores[i]) + ' → ' : ''}
                      {percent(selected.fit.scores[i])}
                    </strong>
                  </>
                )}
              </div>
            ))}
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
        Outline scores compare shapes from each angle. Hidden parts are guesses. Check thin spots and supports
        in Flash Studio.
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
        <button className="primary" onClick={() => keep(selected.model, note)}>
          <Check />
          Use this model
        </button>
      </div>
    </div>
  )
}

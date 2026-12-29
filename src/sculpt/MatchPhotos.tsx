import { useState, useEffect } from 'react'
import { Check, LoaderCircle, ScanEye } from 'lucide-react'
import { match, findFit, targets, diagram } from './fit'
import type { Model } from '../geometry'
import { readOutline } from './outline'
import { Viewer } from '../Viewer'

type Aim = NonNullable<ReturnType<typeof targets>>
type Candidate = Awaited<ReturnType<typeof findFit>>
type Score = ReturnType<typeof match>
type Evaluation = { target: Aim; before: Score; option: Candidate }
const percent = (x: number) => Math.round(x * 100) + '%'

export function MatchPhotos({
  model,
  front,
  right,
  back,
  apply,
}: {
  model: Model
  front: string
  right: string
  back: () => void
  apply: (next: Model) => void
}) {
  const [result, set] = useState<Evaluation>()
  const [error, fail] = useState(false)
  const [tryNew, choose] = useState(true)
  useEffect(() => {
    let active = true
    async function solve() {
      try {
        const [a, b] = await Promise.all([readOutline(front), readOutline(right)])
        const t = a && b && targets(a, b)
        if (!t) throw Error()
        if (!active) return
        const before = match(model, t)
        const option = await findFit(model, t)
        if (active) set({ target: t, before, option })
      } catch {
        if (active) fail(true)
      }
    }
    const timer = setTimeout(solve, 65)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [model, front, right])
  const option = result?.option,
    preview = option && tryNew
  const scores = preview ? option.after : result?.before
  return (
    <div className="sculptPanel">
      <h2>
        <ScanEye />
        Match my photos
      </h2>
      {!result ? (
        error ? (
          <p role="alert">
            I need one clear shape in each picture. Try a plain white background, no shadows and a little
            space all around the object.
          </p>
        ) : (
          <p role="status">
            <LoaderCircle className="spin" /> Checking both outlines here on your computer…
          </p>
        )
      ) : (
        <>
          <p>
            {option
              ? 'Flip between the two models. Which looks closer to your picture?'
              : model.design.sculpt
                ? 'I couldn’t find a better fit for both pictures. Try editing one part at a time.'
                : 'Look for missing pieces and extra bumps.'}
          </p>
          {option && (
            <div className="choices photoPick">
              <button className={!tryNew ? 'sel' : ''} onClick={() => choose(false)}>
                Original
              </button>
              <button className={tryNew ? 'sel' : ''} onClick={() => choose(true)}>
                Suggested fit
              </button>
            </div>
          )}
          <div className="fitView">
            <div className="comparison">
              <div>
                <Viewer model={preview ? option.model : model} key={preview ? 'next' : 'before'} />
              </div>
            </div>
            <div>
              <div className="fitChecks">
                {(['front', 'right'] as const).map((key, i) => (
                  <div key={key}>
                    <b>{i === 0 ? 'Front' : 'Right'}</b>
                    <img alt={key + ' outline overlap'} src={diagram(result.target[i], scores!.pair[i])} />
                    <strong>
                      {preview && percent(result.before[key]) + ' → '}
                      {percent(scores![key])}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="maskKey">
                <b>Both</b>
                <b>Photo only</b>
                <b>Model only</b>
              </div>
              <p className="hintText">
                These numbers show how much the outlines overlap. They can miss dents, colors and weak spots.
                Look at the back and top too.
              </p>
            </div>
          </div>
          {option && (
            <p className="fitNotes">
              {option.turn ? 'Turn the whole model to face the same way. ' : ''}
              {option.labels.length ? 'Make these parts fuller — ' + option.labels.join(', ') + '.' : ''}
            </p>
          )}
        </>
      )}
      <div className="actions">
        <button className="secondary" onClick={back}>
          Back to photos
        </button>
        {preview && (
          <button className="primary" onClick={() => apply(option.model)}>
            <Check />
            Keep this fit
          </button>
        )}
      </div>
    </div>
  )
}

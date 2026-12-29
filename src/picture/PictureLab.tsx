import { photoBrief, wantsPhotoStyle } from './photoStyle'
import { useState, useEffect, useRef } from 'react'
import { Brush, Check, LoaderCircle, Palette, ArrowRight } from 'lucide-react'
import { enabled, message } from '../Dialogs'
import type { Preferences } from '../contracts'
import { paint, square } from './canvas'
import { drawTop, mentionsTop, starterTop, simpleTop } from './top'
import type { Art } from './types'
import './lab.css'

export function PictureLab({
  local,
  tryLocal,
  photoStyle,
  prefs,
  initial,
  image,
  drawing,
  keep,
  settings,
}: {
  local: () => void
  tryLocal: (text: string) => void
  photoStyle: (text: string) => void
  prefs: Preferences
  initial: string
  image?: string
  drawing?: Art
  keep: (image: string, brief: string, art?: Art) => void
  settings: () => void
}) {
  const [prompt, write] = useState(image ? '' : initial.slice(0, 1100))
  const [busy, work] = useState(false),
    [error, fail] = useState('')
  const [before, original] = useState(image),
    [showOld, compare] = useState(false)
  const [preview, set] = useState(image),
    [layers, change] = useState(drawing)
  const [idea, remember] = useState(initial)
  const [revision, mark] = useState(0)
  const [seconds, tick] = useState(0)
  const [sketch, markSketch] = useState(false)
  const [freeform, useFullDrawing] = useState(false)
  const mounted = useRef(true)
  const attempt = useRef(0)
  const pending = useRef(false)
  const cancel = () => {
    ++attempt.current
    if (pending.current) void window.studio.cancelArt().catch(() => {})
    pending.current = false
  }
  useEffect(() => {
    if (!busy) return
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [busy])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      cancel()
    }
  }, [])
  const request = async (free = false) => {
    if (!prompt.trim() || (busy && !free)) return
    if (free) cancel()
    const id = ++attempt.current
    tick(0)
    work(true)
    fail('')
    try {
      const photo = preview ? await square(preview) : undefined
      if (!mounted.current || attempt.current !== id) return
      pending.current = !free
      const plan = free
        ? drawTop(starterTop)
        : await window.studio.art({ brief: prompt.trim(), image: photo, drawing: layers, freeform })
      if (!mounted.current || attempt.current !== id) return
      pending.current = false
      const pixels = await paint(plan, plan.background === 'photo' ? photo : undefined)
      if (!mounted.current || attempt.current !== id) return
      markSketch(free)
      original(preview)
      set(pixels)
      change(plan.background === 'photo' ? undefined : plan)
      remember((prior) => (preview ? [prior, prompt].filter(Boolean).join('. ').slice(-830) : prompt))
      write('')
      compare(false)
      mark((n) => n + 1)
    } catch (e) {
      if (mounted.current && attempt.current === id) fail(message(e))
    } finally {
      if (mounted.current && attempt.current === id) {
        pending.current = false
        work(false)
      }
    }
  }
  const colors = layers
    ? [
        ...new Set(
          layers.layers
            .map((l) => l[1])
            .filter((c): c is string => typeof c === 'string' && c.startsWith('#')),
        ),
      ]
    : []
  const repaint = async (from: string, to: string) => {
    if (!layers || busy || from === to) return
    const art = structuredClone(layers)
    for (const row of art.layers) if (row[1] === from) row[1] = to
    try {
      original(preview)
      set(await paint(art))
      compare(false)
      change(art)
      mark((n) => n + 1)
    } catch (e) {
      fail(message(e))
    }
  }
  return (
    <div className="sculptPanel artLab">
      <h2>
        <Brush />
        {preview ? 'Edit your picture' : 'Draw with SubQ'}
      </h2>
      <p>
        SubQ plans the changes. Your PC uses shapes, lines and colors to draw them. You can keep working on
        the picture before making a 3D model.
      </p>
      <div className="refColumns">
        <section>
          {preview ? (
            <div className="artSheet">
              <img alt="Picture preview" src={showOld && before ? before : preview} />
            </div>
          ) : (
            <div className="artSheet blankPaper">
              <Palette />
              <b>Start with an idea</b>
              <span>Describe the shape, its colors and what makes it special.</span>
            </div>
          )}
          {revision > 0 && before && (
            <div className="choices">
              <button className={showOld ? 'sel' : ''} onClick={() => compare(true)}>
                Before
              </button>
              <button className={!showOld ? 'sel' : ''} onClick={() => compare(false)}>
                After
              </button>
            </div>
          )}
          {!!colors.length && (
            <>
              <p className="hintText">Pick a paint color to change it on your PC for free.</p>
              <div className="paintTins">
                {colors.map((c, i) => (
                  <label key={c} style={{ background: c }}>
                    <input
                      type="color"
                      aria-label={'Drawing color ' + (i + 1)}
                      disabled={busy || showOld}
                      defaultValue={c}
                      onChange={(e) => void repaint(c, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            </>
          )}
        </section>
        <section>
          {image && !revision && (
            <button className="secondary full" disabled={busy} onClick={local}>
              Remix on this PC
            </button>
          )}
          <label>
            {preview ? 'What should change?' : 'What should I draw?'}
            <textarea
              className="field"
              autoFocus
              maxLength={1100}
              aria-label="Picture instructions"
              disabled={busy}
              value={prompt}
              onChange={(e) => {
                write(e.target.value)
                fail('')
              }}
              placeholder={
                preview
                  ? 'Make the blue parts purple and add yellow stars.'
                  : 'An orange submarine with a glass dome and three windows.'
              }
            />
          </label>
          <p className="hintText">
            {preview
              ? layers
                ? 'You can reshape this illustration or ask for new details.'
                : 'Try recoloring, adding a drawing, turning the picture or changing its brightness. This tool can’t realistically repaint a photo.'
              : 'Try a plain background and a straight-on view to make the silhouette clear.'}
          </p>
          <p className="hintText">
            {preview
              ? 'SubQ will see the current picture' +
                (layers ? ', its drawing layers' : '') +
                ' and your request.'
              : 'Only your description goes to SubQ.'}{' '}
            Each request uses credits.
          </p>
          {wantsPhotoStyle(prompt) && !busy && (
            <>
              <p className="hintText">
                For real-looking textures, try a new picture from your words. SubQ draws with simple shapes
                here.
              </p>
              <button
                className="primary full"
                disabled={showOld}
                onClick={() => photoStyle(photoBrief(prompt, preview ? idea : ''))}
              >
                Try photo style
              </button>
            </>
          )}
          {!preview && simpleTop(prompt) && enabled(prefs, 'subq') && (
            <label className="hintText">
              <input
                type="checkbox"
                disabled={busy}
                checked={!freeform}
                onChange={(e) => useFullDrawing(!e.target.checked)}
              />{' '}
              Quick top design
              <p>
                {freeform
                  ? 'SubQ will draw each shape. This takes longer.'
                  : 'SubQ picks colors, fins and a badge. Your PC draws the top.'}
              </p>
            </label>
          )}
          {sketch && (
            <p className="hintText" role="status">
              This is your free starter sketch. Pick a paint color to make it yours.
            </p>
          )}
          {showOld && <p className="hintText">Choose After to keep editing the new version.</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {enabled(prefs, 'subq') ? (
            <button
              className="secondary full"
              disabled={busy || showOld || !prompt.trim()}
              onClick={() => void request()}
            >
              {busy ? (
                <>
                  <LoaderCircle className="spin" />
                  Drawing… {seconds}s
                </>
              ) : preview ? (
                <>
                  Share and edit with SubQ <ArrowRight />
                </>
              ) : (
                <>
                  Send to SubQ and draw <ArrowRight />
                </>
              )}
            </button>
          ) : (
            <button className="secondary full" onClick={settings}>
              Set up SubQ for drawing
            </button>
          )}
          {busy && (
            <>
              <p className="hintText">
                This can take a few minutes. Leaving this request discards the reply and may still use
                credits.
              </p>
              <button
                className="secondary full"
                onClick={() => {
                  cancel()
                  work(false)
                }}
              >
                Stop drawing
              </button>
            </>
          )}
          {!preview && mentionsTop(prompt) && (
            <button className="secondary full" onClick={() => void request(true)}>
              {busy ? 'Use free top sketch instead' : 'Try a free top sketch'}
            </button>
          )}
          {!preview && error && prompt.trim() && (
            <button className="secondary full" onClick={() => tryLocal(prompt)}>
              Try this idea on my PC{prompt.length > 800 ? ' (first 800 letters)' : ''}
            </button>
          )}
          {revision > 0 && preview && (
            <button
              className="primary full"
              onClick={() => keep(preview, idea, layers)}
              disabled={busy || showOld}
            >
              <Check />
              Keep picture
            </button>
          )}
        </section>
      </div>
    </div>
  )
}

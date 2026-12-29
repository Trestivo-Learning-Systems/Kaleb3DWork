import { touchesEdge } from './photoStyle'
import { useState, useEffect, useRef } from 'react'
import { Camera, Check, Sparkles, LoaderCircle, Square, ImagePlus } from 'lucide-react'
import type { Preferences } from '../contracts'
import { enabled, message } from '../Dialogs'
import { square } from './canvas'
import type { LocalResult, PhotoRecord } from './types'

export function LocalPhoto({
  prefs,
  photoStyle,
  shapes,
  brief,
  image,
  record,
  keep,
}: {
  prefs: Preferences
  photoStyle?: boolean
  shapes?: () => void
  brief: string
  image?: string
  record?: PhotoRecord
  keep: (result: LocalResult) => void
}) {
  const [threads, showThreads] = useState<number>()
  useEffect(() => {
    void window.studio
      .pictureThreads()
      .then(showThreads)
      .catch(() => {})
  }, [])
  const [ready, available] = useState<boolean>()
  const check = () => {
    void window.studio
      .runtimeReady()
      .then(available)
      .catch(() => available(false))
  }
  useEffect(() => check(), [])
  const [prompt, write] = useState((record?.prompt || brief).slice(0, 800))
  const [bold, change] = useState(false),
    [working, work] = useState<'local' | 'online'>()
  const [seconds, tick] = useState(0),
    [failure, fail] = useState('')
  const [result, set] = useState<LocalResult>(),
    [original, show] = useState(false)
  const [previous, savePrevious] = useState<LocalResult>()
  const [edge, warn] = useState(false)
  const active = useRef(true),
    local = useRef(false)
  useEffect(
    () => () => {
      active.current = false
      if (local.current) void window.studio.cancelRender()
    },
    [],
  )
  useEffect(() => {
    if (!working) return
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [working])
  const start = async (online: boolean) => {
    if (working || !prompt.trim()) return
    work(online ? 'online' : 'local')
    tick(0)
    fail('')
    try {
      const photo = image ? await square(image) : undefined
      if (!active.current) return
      if (online) {
        const next = await window.studio.direct({ brief: prompt, image: photo })
        if (active.current) write(next)
      } else {
        local.current = true
        const next = await window.studio.renderPhoto({ prompt, image: photo, bold })
        if (active.current && local.current) {
          if (photoStyle) savePrevious(result)
          set(next)
          show(false)
        }
      }
    } catch (e) {
      if (online || local.current) fail(message(e))
    } finally {
      local.current = false
      work(undefined)
    }
  }
  const action = image ? 'Remix on this PC' : 'Create on this PC'
  return (
    <div className="sculptPanel artLab">
      <h2>
        <Camera />
        {photoStyle ? 'Make it look real' : image ? 'Remix a picture' : 'Make a local picture'}
      </h2>
      <p>
        {photoStyle
          ? 'Your PC can try a new picture with lifelike textures and lighting. It uses your words for a new view. Your design stays put until you choose Keep picture.'
          : 'Describe the whole picture you want. Your PC can draw it offline. Check the details before you keep it.'}
      </p>
      <div className="refColumns">
        <section>
          <div className="artSheet blankFrame">
            {result || image ? (
              <img
                alt="Local result"
                src={original ? image : result?.image || image}
                onLoad={(e) => {
                  if (!photoStyle) return
                  const canvas = document.createElement('canvas')
                  canvas.width = canvas.height = 256
                  const ctx = canvas.getContext('2d')
                  if (!ctx) return
                  ctx.drawImage(e.currentTarget, 0, 0, 256, 256)
                  warn(touchesEdge(ctx.getImageData(0, 0, 256, 256).data, 256, 256))
                }}
              />
            ) : (
              <div className="blankPaper">
                <ImagePlus />
                <b>{photoStyle ? 'Picture first, then 3D' : 'Start with a description'}</b>
                <span>
                  {photoStyle
                    ? 'Look for the whole outline, from top to bottom. In 3D you can shape the big details. Tiny textures may disappear.'
                    : 'Try a purple submarine, a bright blue dome and round windows on a white background.'}
                </span>
              </div>
            )}
          </div>
          {photoStyle && result && edge && (
            <p role="status" className="hintText">
              <strong>Check the edges.</strong> Is part of your idea cut off? For a 3D draft, try another
              picture with the whole shape in view.
            </p>
          )}
          {photoStyle && previous && result && (
            <button
              className="secondary full"
              disabled={!!working}
              onClick={() => {
                savePrevious(result)
                set(previous)
                write(previous.record.prompt)
              }}
            >
              Swap with my last picture
            </button>
          )}
          {image && result && (
            <div className="choices">
              <button onClick={() => show(true)} className={original ? 'sel' : ''}>
                Original
              </button>
              <button onClick={() => show(false)} className={!original ? 'sel' : ''}>
                Remix
              </button>
            </div>
          )}
          <p className="hintText">
            <strong>Powered by Stability AI</strong> · SD-Turbo · 512 × 512
            {result ? ' · ' + Math.round(result.record.ms / 1000) + ' seconds' : ''}
          </p>
          {(result || record) && (
            <details>
              <summary>How was it made?</summary>
              <p className="hintText">
                Seed {(result?.record || record)!.seed} · {(result?.record || record)!.steps} steps. A seed is
                the starting pattern of dots. A new seed changes the picture.
              </p>
            </details>
          )}
        </section>
        <section>
          <label>
            What do you want to see?
            <textarea
              autoFocus
              className="field"
              aria-label="Local picture description"
              maxLength={800}
              disabled={!!working}
              value={prompt}
              onChange={(e) => write(e.target.value)}
              placeholder="A bright purple submarine with blue windows on white."
            />
          </label>
          {image && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={bold}
                  onChange={(e) => change(e.target.checked)}
                  disabled={!!working}
                />
                Try a bigger change
              </label>
              <p className="hintText">
                Every try starts from your original picture. Details may change or disappear.
              </p>
            </>
          )}
          {failure && (
            <>
              <p role="alert" className="error">
                {failure}
              </p>
              <button className="secondary" onClick={() => void window.studio.openRuntimeHelp()}>
                Check Windows requirements
              </button>
            </>
          )}
          {ready === false ? (
            <div className="buildIssue">
              <b>One Windows component is missing.</b>
              <p>
                Ask an adult to install Microsoft Visual C++ v14 for X64. Return here and check again. Other
                drawing tools still work.
              </p>
              <button className="secondary full" onClick={() => void window.studio.openRuntimeHelp()}>
                Open Microsoft instructions
              </button>
              <button className="secondary full" onClick={check}>
                Check again
              </button>
            </div>
          ) : (
            <button
              className={result ? 'secondary full' : 'primary full'}
              disabled={!ready || !!working || !prompt.trim()}
              onClick={() => void start(false)}
            >
              {working ? (
                <>
                  <LoaderCircle className="spin" />
                  {working === 'local' ? 'Drawing here' : 'Asking SubQ'} · {seconds}s
                </>
              ) : result ? (
                'Try another on this PC'
              ) : (
                action
              )}
            </button>
          )}
          {working === 'local' && (
            <button
              className="secondary full"
              onClick={() => {
                local.current = false
                void window.studio.cancelRender()
              }}
            >
              <Square />
              Stop drawing
            </button>
          )}
          <p className="hintText">
            This PC draws one picture at a time
            {threads ? ' using ' + threads + ' CPU thread' + (threads === 1 ? '' : 's') : ''}. It can take
            several minutes. No AI credits needed.
          </p>
          {result && (
            <button className="primary full" disabled={!!working || original} onClick={() => keep(result)}>
              <Check />
              Keep picture
            </button>
          )}
          {photoStyle && shapes && !result && (
            <>
              <button className="secondary full" disabled={!!working} onClick={shapes}>
                Refine 3D shapes instead
              </button>
              <p className="hintText">
                Design buddy can change proportions using simple shapes. An online helper uses credits.
              </p>
            </>
          )}
          {enabled(prefs, 'subq') && (
            <>
              <button
                className="secondary full"
                disabled={!!working || !prompt.trim()}
                onClick={() => void start(true)}
              >
                <Sparkles />
                Help me describe it with SubQ
              </button>
              <p className="hintText">
                This shares your description{image ? ' and the original picture' : ''} with SubQ for a better
                prompt. It uses credits. Review the words before drawing.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { BookOpen, ExternalLink, Film, Play, RotateCcw, Video } from 'lucide-react'
import lessonsData from './lessons.json'
import './player.css'

type LessonStep = { at: number; text: string }
type Lesson = {
  id: string
  title: string
  file: string
  seconds: number
  steps: LessonStep[]
  chapters?: { at: number; title: string; short?: string }[]
}

const lessons = lessonsData as Lesson[]
let sessionLessonId = ''
const sessionTimes = new Map<string, number>()

function formatTime(seconds: number) {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

function captionAt(steps: LessonStep[], seconds: number) {
  let current: LessonStep | undefined
  for (const step of steps) {
    if (step.at > seconds) break
    current = step
  }
  return current?.text || 'Follow along with the lesson. You can pause or jump to any step.'
}

export function Player() {
  const initialLesson = lessons.find((lesson) => lesson.id === sessionLessonId) || lessons[0]
  const [lessonId, setLessonId] = useState(initialLesson?.id || '')
  const lesson = lessons.find((item) => item.id === lessonId)
  if (!lesson) return <p role="status">No videos found. Try the Tutorial videos folder in the family ZIP.</p>
  return <LessonView key={lessonId} lesson={lesson} selectLesson={setLessonId} />
}

function LessonView({ lesson, selectLesson }: { lesson: Lesson; selectLesson: (id: string) => void }) {
  const lessonId = lesson.id
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [source, setSource] = useState('')
  const [loading, setLoading] = useState(true)
  const [problem, setProblem] = useState('')
  const [openingDrive, setOpeningDrive] = useState(false)
  const [driveProblem, setDriveProblem] = useState('')
  const [time, setTime] = useState(() => sessionTimes.get(lessonId) || 0)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    sessionLessonId = lessonId
    const controller = new AbortController()
    let objectUrl = ''
    fetch('./assets/' + encodeURIComponent(lesson.file), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Video file is unavailable (${response.status}).`)
        return response.blob()
      })
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setSource(objectUrl)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setProblem(
          'This video couldn’t open. Follow the steps on the right or try the MP4 in your family ZIP.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [lessonId, lesson.file])

  const steps = lesson.steps
  const caption = captionAt(steps, time)
  const chapter = lesson.chapters?.findLastIndex((item) => time >= item.at)
  const active = steps.findLastIndex((step) => time >= step.at)
  const transcript = useRef<HTMLOListElement>(null)
  useEffect(() => {
    // A restored step can mount before its dialog is visible.
    const frame = requestAnimationFrame(() => {
      transcript.current?.children[active]?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [active, source])
  function remember(video: HTMLVideoElement) {
    if (video.ended) sessionTimes.delete(lessonId)
    else sessionTimes.set(lessonId, video.currentTime)
    setTime(video.currentTime)
    setEnded(video.ended)
  }

  function jumpTo(seconds: number) {
    // Seek just inside the first 50 ms frame. Chromium can land a few
    // microseconds before an exact boundary and select the previous caption.
    const safeTime = seconds > 0 ? seconds + 0.015 : 0
    sessionTimes.set(lessonId, safeTime)
    setTime(safeTime)
    setEnded(false)
    const video = videoRef.current
    if (video && Number.isFinite(video.duration)) video.currentTime = Math.min(safeTime, video.duration)
  }

  async function openDrive() {
    setOpeningDrive(true)
    setDriveProblem('')
    try {
      await window.studio.watchLesson(lessonId)
    } catch {
      setDriveProblem('Couldn’t open Drive. You can still watch the lesson here.')
    } finally {
      setOpeningDrive(false)
    }
  }

  return (
    <section className="videoPlayer" aria-label="Video lessons">
      <header className="videoPlayerHead">
        <div className="videoPlayerMark" aria-hidden="true">
          <Video size={21} />
        </div>
        <div className="videoPlayerHeading">
          <h2>Learn with videos</h2>
          <p>All eight lessons work offline. Pause to try a step.</p>
        </div>
        <button className="videoMusicButton" disabled={openingDrive} onClick={() => void openDrive()}>
          Open in Drive <ExternalLink size={14} aria-hidden="true" />
        </button>
      </header>
      {driveProblem && (
        <p className="videoPlayerProblem" role="alert">
          {driveProblem}
        </p>
      )}

      <div className="videoPlayerBody">
        <main className="videoPlayerMain">
          <div
            className={
              lesson.chapters?.[0]?.short ? 'videoPlayerTitleRow videoChapterRow' : 'videoPlayerTitleRow'
            }
          >
            <div>
              <span className="videoPlayerEyebrow">
                <Film size={14} /> LESSON {lessons.indexOf(lesson) + 1} OF {lessons.length}
              </span>
              <h3>{lesson.title}</h3>
            </div>
            {lesson.chapters ? (
              <div role="group" aria-label="Jump to a chapter" className="videoChapters">
                {lesson.chapters.map(({ title, short, at }, i) => (
                  <button
                    key={at}
                    title={formatTime(at) + ' · ' + title}
                    aria-label={title}
                    aria-current={chapter === i ? 'step' : undefined}
                    disabled={!source}
                    onClick={() => jumpTo(at)}
                  >
                    {short || title}
                  </button>
                ))}
              </div>
            ) : (
              <span className="videoPlayerDuration">{formatTime(Math.round(lesson.seconds))}</span>
            )}
          </div>
          <div className="videoFrame">
            {source ? (
              <video
                ref={videoRef}
                src={source}
                controls
                playsInline
                preload="auto"
                disablePictureInPicture
                controlsList="nodownload noremoteplayback"
                aria-label={lesson.title}
                onLoadedMetadata={(event) => {
                  const resume = sessionTimes.get(lessonId)
                  if (resume && resume < event.currentTarget.duration)
                    event.currentTarget.currentTime = resume
                }}
                onPlay={() => setPlaying(true)}
                onPause={(event) => {
                  setPlaying(false)
                  remember(event.currentTarget)
                }}
                onEnded={(event) => remember(event.currentTarget)}
                onTimeUpdate={(event) => remember(event.currentTarget)}
                onError={() => setProblem('This video format could not be played on this device.')}
              />
            ) : (
              <div className="videoFrameMessage" role="status">
                {loading ? (
                  <>
                    <span className="videoSpinner" /> Loading your lesson…
                  </>
                ) : (
                  <>
                    <BookOpen size={23} />
                    <span>{problem || 'Choose a lesson to begin.'}</span>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="videoPlayerCaption" aria-live="polite" aria-atomic="true">
            <span>CAPTIONS</span>
            <p>{caption}</p>
          </div>
          {!problem && (
            <div className="videoPlayerResume">
              <Play size={14} fill="currentColor" />
              {ended
                ? 'Your turn! Close the video and try it.'
                : playing
                  ? 'Pause to try a step. Reopen Videos to keep watching.'
                  : time > 1
                    ? `Continue at ${formatTime(time)}`
                    : 'Press play when you are ready'}
              {time > 1 && (
                <button onClick={() => jumpTo(0)} aria-label="Restart lesson">
                  <RotateCcw size={14} /> Start over
                </button>
              )}
            </div>
          )}
          {problem && source && (
            <p className="videoPlayerProblem" role="alert">
              {problem}
            </p>
          )}
        </main>

        <aside className="videoPlayerSide" aria-label="Choose a lesson or jump to a step">
          <div className="videoLessonPicker">
            <h3>Pick a lesson</h3>
            <div className="videoLessonList">
              {lessons.map((item, index) => (
                <button
                  key={item.id}
                  className={item.id === lessonId ? 'videoLessonChoice active' : 'videoLessonChoice'}
                  aria-current={item.id === lessonId ? 'true' : undefined}
                  onClick={() => selectLesson(item.id)}
                >
                  <span className="videoLessonNumber">{index + 1}</span>
                  <span className="videoLessonChoiceText">
                    <b>{item.title}</b>
                    <small>{formatTime(Math.round(item.seconds))}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="videoTranscript">
            <h3>Jump to a step</h3>
            {steps.length ? (
              <ol ref={transcript}>
                {steps.map((step, index) => {
                  const isCurrent = active === index
                  return (
                    <li key={`${step.at}-${index}`}>
                      <button
                        className={isCurrent ? 'videoStep active' : 'videoStep'}
                        aria-current={isCurrent ? 'step' : undefined}
                        onClick={() => jumpTo(step.at)}
                        disabled={!source}
                      >
                        <time>{formatTime(step.at)}</time>
                        <span>{step.text}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="videoTranscriptEmpty">Steps will appear here for this lesson.</p>
            )}
          </div>
        </aside>
      </div>
    </section>
  )
}

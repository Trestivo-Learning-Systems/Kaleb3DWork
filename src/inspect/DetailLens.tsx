import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Ruler, ScanLine, RotateCcw, Plus, Minus, X, Undo2, MousePointer2 } from 'lucide-react'
import { Viewer } from '../Viewer'
import type { Model } from '../geometry'
import { usePrinter } from '../print/Printers'
import { nozzleAdvice } from '../print/nozzle'
import { dimensions, distance, extent, planeAxes, section, snap, type Axis, type Point } from './sections'
import './lens.css'

const num = (n: number) => Number(n.toFixed(2))
function Slice({
  model,
  axis,
  at,
  pins,
  pick,
}: {
  model: Model
  axis: Axis
  at: number
  pins: Point[]
  pick: (p: Point) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState([0, 0])
  const [size, setSize] = useState([1, 1])
  const [miss, setMiss] = useState(false)
  const drag = useRef<{ x: number; y: number; pan: number[]; moved: boolean }>(undefined)
  const bounds = useMemo(() => extent(model), [model])
  const layers = useMemo(() => section(model, axis, at), [model, axis, at])
  const [u, v] = planeAxes[axis]
  const [w, h] = size
  const scale = Math.min(w / bounds.span[u], h / bounds.span[v]) * 0.76 * zoom
  const tx = w / 2 + pan[0] - (scale * (bounds.low[u] + bounds.high[u])) / 2
  const ty = h / 2 + pan[1] + (scale * (bounds.low[v] + bounds.high[v])) / 2
  const spacing =
    [0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((n) => n * scale >= 28) ?? 1000
  useLayoutEffect(() => {
    const box = canvas.current!.getBoundingClientRect()
    setSize([Math.max(1, box.width), Math.max(1, box.height)])
    const observer = new ResizeObserver(([e]) =>
      setSize([Math.max(1, e.contentRect.width), Math.max(1, e.contentRect.height)]),
    )
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => setMiss(false), [at])
  useEffect(() => {
    const c = canvas.current!,
      ctx = c.getContext('2d')!
    const dpr = Math.min(devicePixelRatio, 2)
    c.width = w * dpr
    c.height = h * dpr
    ctx.scale(dpr, dpr)
    const step = spacing * scale
    ctx.strokeStyle = '#d2e1e9'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = tx % step; x < w; x += step) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
    }
    for (let y = ty % step; y < h; y += step) {
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
    }
    ctx.stroke()
    ctx.lineCap = 'round'
    for (const layer of layers) {
      ctx.beginPath()
      for (const [a, b, c, d] of layer.segments) {
        ctx.moveTo(tx + a * scale, ty - b * scale)
        ctx.lineTo(tx + c * scale, ty - d * scale)
      }
      ctx.strokeStyle = '#17334f'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = layer.color
      ctx.lineWidth = 2.6
      ctx.stroke()
    }
    ctx.strokeStyle = '#ed5b16'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (const pin of pins) ctx.lineTo(tx + pin[u] * scale, ty - pin[v] * scale)
    ctx.setLineDash([5, 3])
    ctx.stroke()
    ctx.setLineDash([])
    pins.forEach((pin, i) => {
      const x = tx + pin[u] * scale,
        y = ty - pin[v] * scale
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, 2 * Math.PI)
      ctx.fillStyle = '#e95b19'
      ctx.fill()
      ctx.strokeStyle = 'white'
      ctx.stroke()
      ctx.font = 'bold 15px sans-serif'
      ctx.strokeText('AB'[i], x + 8, y - 7)
      ctx.fillStyle = '#172739'
      ctx.fillText('AB'[i], x + 8, y - 7)
    })
  }, [layers, tx, ty, scale, pins, w, h, u, v, spacing])
  const magnify = (factor: number, x = w / 2, y = h / 2) => {
    const next = Math.max(1, Math.min(32, zoom * factor))
    const ratio = next / zoom
    setPan(
      next === 1
        ? [0, 0]
        : [(pan[0] - x + w / 2) * ratio + x - w / 2, (pan[1] - y + h / 2) * ratio + y - h / 2],
    )
    setZoom(next)
  }
  return (
    <>
      <canvas
        className="cutCanvas"
        ref={canvas}
        aria-label="Cross section. Pick two points on the outlines."
        onWheel={(e) => magnify(e.deltaY > 0 ? 1 / 1.18 : 1.18, e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
        onPointerDown={(e) => {
          if (!e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, pan, moved: false }
        }}
        onPointerMove={(e) => {
          if (!drag.current || !e.isPrimary) return
          const d = drag.current,
            x = e.clientX - d.x,
            y = e.clientY - d.y
          if (Math.hypot(x, y) > 4) d.moved = true
          if (d.moved) setPan([d.pan[0] + x, d.pan[1] + y])
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = undefined
          if (!d || d.moved || e.button !== 0 || !e.isPrimary) return
          const point = snap(
            layers,
            axis,
            at,
            (e.nativeEvent.offsetX - tx) / scale,
            (ty - e.nativeEvent.offsetY) / scale,
            12 / scale,
          )
          setMiss(!point)
          if (point) pick(point)
        }}
      />
      <div className="cutScale">
        {dimensions[u]} → &nbsp; {dimensions[v]} ↑ &nbsp; · &nbsp; {spacing} mm grid
      </div>
      <div className="viewBar">
        <button title="Zoom in" onClick={() => magnify(1.4)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => magnify(1 / 1.4)}>
          <Minus />
        </button>
        <button
          title="Reset view"
          onClick={() => {
            setPan([0, 0])
            setZoom(1)
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="cutTip">
        {!layers.some((l) => l.segments.length)
          ? 'Empty here. Move the slice to find your model.'
          : miss
            ? 'Tap closer to a colored outline.'
            : 'Tap an outline to snap to it. Drag to slide.'}
      </div>
    </>
  )
}

export function DetailLens({ model, close }: { model: Model; close: () => void }) {
  const { printer } = usePrinter()
  const dialog = useRef<HTMLDialogElement>(null)
  const [inside, setInside] = useState(false)
  const [axis, setAxis] = useState<Axis>(2)
  const [fraction, setFraction] = useState(0.5)
  const [pins, setPins] = useState<Point[]>([])
  const [finish, setFinish] = useState<'Color' | 'Clay' | 'Edges'>('Color')
  const bounds = useMemo(() => extent(model), [model])
  const at = bounds.low[axis] + fraction * bounds.span[axis]
  const pick = (point: Point) => setPins((prev) => (prev.length === 1 ? [prev[0], point] : [point]))
  const move = (n: number) => {
    setFraction(Math.max(0.0001, Math.min(0.9999, n)))
    setPins([])
  }
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="detailLens"
      aria-label="Measure and look inside"
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <header>
        <Ruler />
        <h2>Measure & inspect</h2>
        <span>{model.name}</span>
        <button onClick={close} aria-label="Close inspector">
          <X />
        </button>
      </header>
      <div className="lensContent">
        <div className="lensScene">
          {inside ? (
            <Slice key={axis} {...{ model, axis, at, pins, pick }} />
          ) : (
            <Viewer model={model} pickPoint={pick} pins={pins} finish={finish} />
          )}
        </div>
        <aside>
          <div className="lensTabs">
            <button
              aria-pressed={!inside}
              onClick={() => {
                setInside(false)
                setPins([])
              }}
            >
              <Ruler />
              Surface
            </button>
            <button
              aria-pressed={inside}
              onClick={() => {
                setInside(true)
                setPins([])
              }}
            >
              <ScanLine />
              Inside
            </button>
          </div>
          {inside ? (
            <div className="lensControl">
              <strong>Slice across</strong>
              <div className="lensTabs">
                {dimensions.map((d, i) => (
                  <button
                    key={d}
                    aria-pressed={axis === i}
                    onClick={() => {
                      setAxis(i as Axis)
                      move(0.5)
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <label>
                From {['left', 'front', 'bottom'][axis]}{' '}
                <input
                  type="number"
                  key={axis + '-' + fraction}
                  min={0}
                  max={bounds.span[axis]}
                  step="0.1"
                  defaultValue={num(fraction * bounds.span[axis])}
                  onBlur={(e) => {
                    const n = e.currentTarget.valueAsNumber
                    if (Number.isFinite(n)) move(n / bounds.span[axis])
                    else e.currentTarget.value = String(num(fraction * bounds.span[axis]))
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />{' '}
                mm
              </label>
              <input
                aria-label="Slice position"
                type="range"
                min={0.0001}
                max={0.9999}
                step={0.0001}
                value={fraction}
                onChange={(e) => move(e.target.valueAsNumber)}
              />
              <p>See the outlines of each part. This view leaves the model untouched.</p>
            </div>
          ) : (
            <div className="lensControl">
              <strong>Surface style</strong>
              <div className="lensTabs">
                {(['Color', 'Clay', 'Edges'] as const).map((style) => (
                  <button key={style} aria-pressed={finish === style} onClick={() => setFinish(style)}>
                    {style}
                  </button>
                ))}
              </div>
              <p>Scroll to zoom in. Right-drag to slide. Use Clay to see tiny ridges without color.</p>
            </div>
          )}
          <div className="lensReadout" aria-live="polite">
            {pins.length === 2 ? (
              <>
                <b>{num(distance(pins[0], pins[1]))} mm</b>
                <small>Straight distance from A to B</small>
              </>
            ) : (
              <strong>
                <MousePointer2 />
                {pins.length ? 'Now pick point B' : 'Pick two points'}
              </strong>
            )}
            <div className="lensDims">
              {dimensions.map((d, i) => (
                <span key={d}>
                  {pins.length === 2 ? 'Δ' : ''}
                  {d}{' '}
                  <b>
                    {pins.length === 2
                      ? num(Math.abs(pins[1][i] - pins[0][i]))
                      : pins.length
                        ? num(pins[0][i])
                        : num(bounds.span[i])}
                  </b>
                </span>
              ))}
            </div>
            <small>
              {pins.length === 2
                ? 'Tap again to start over.'
                : pins.length
                  ? 'Point A in model coordinates (mm)'
                  : 'Full model size (mm)'}
            </small>
            {pins.length > 0 && (
              <button onClick={() => setPins([])}>
                <Undo2 /> Clear points
              </button>
            )}
          </div>
          <div className="lensControl">
            <strong>{printer.nozzle} mm nozzle</strong>
            <p>{nozzleAdvice(printer.nozzle)}</p>
          </div>
        </aside>
      </div>
    </dialog>
  )
}

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Pencil, Eraser, ImagePlus, Undo2 } from 'lucide-react'
import { exampleStamp, resolution as N } from '../geometry/stamp'
import './stamp.css'

const blank = '0'.repeat(N * N)
export function StampPad({ mask = blank, set }: { mask?: string; set: (mask: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [erase, eraser] = useState(false)
  const [size, brush] = useState(3)
  const [gray, setGray] = useState<number[]>()
  const [threshold, contrast] = useState(145)
  const [error, fail] = useState('')
  const [undo, history] = useState<string[]>([])
  const last = useRef<[number, number]>(undefined)
  const current = useRef(mask)
  current.current = mask
  const generation = useRef(0)
  useEffect(
    () => () => {
      generation.current++
    },
    [],
  )
  useEffect(() => {
    const c = canvas.current!.getContext('2d')!
    c.clearRect(0, 0, N, N)
    c.fillStyle = '#075c59'
    for (let i = 0; i < N * N; i++) if (mask[i] === '1') c.fillRect(i % N, Math.floor(i / N), 1, 1)
  }, [mask])
  const checkpoint = () => history((items) => [...items.slice(-19), current.current])
  const replace = (next: string) => {
    generation.current++
    setGray(undefined)
    fail('')
    current.current = next
    set(next)
  }
  const ink = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.x) * N) / r.width),
      y = Math.floor(((e.clientY - r.y) * N) / r.height)
    const [a, b] = last.current ?? [x, y]
    const pixels = current.current.split('')
    const count = Math.max(1, Math.abs(x - a), Math.abs(y - b))
    for (let k = 1; k <= count; k++) {
      const cx = Math.round(a + ((x - a) * k) / count),
        cy = Math.round(b + ((y - b) * k) / count)
      for (let j = -size; j <= size; j++)
        for (let i = -size; i <= size; i++) {
          if (cx + i >= 0 && cx + i < N && cy + j >= 0 && cy + j < N && i * i + j * j <= size * size)
            pixels[cx + i + N * (cy + j)] = erase ? '0' : '1'
        }
    }
    last.current = [x, y]
    replace(pixels.join(''))
  }
  const raster = (pixels: number[], cut: number) => pixels.map((n) => (n < cut ? '1' : '0')).join('')
  const load = async (file: File) => {
    const token = ++generation.current
    if (file.size > 12_000_000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      fail('Choose a JPG, PNG or WebP under 12 MB.')
      return
    }
    try {
      const image = await createImageBitmap(file)
      try {
        if (token !== generation.current) return
        const c = document.createElement('canvas')
        c.width = N
        c.height = N
        const ctx = c.getContext('2d')!
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, N, N)
        ctx.imageSmoothingQuality = 'high'
        const scale = N / Math.max(image.width, image.height)
        const w = scale * image.width,
          h = scale * image.height
        ctx.drawImage(image, (N - w) / 2, (N - h) / 2, w, h)
        const data = ctx.getImageData(0, 0, N, N).data
        const shades = Array.from({ length: N * N }, (_, i) =>
          Math.round(0.2126 * data[4 * i] + 0.7152 * data[4 * i + 1] + 0.0722 * data[4 * i + 2]),
        )
        checkpoint()
        setGray(shades)
        fail('')
        set(raster(shades, threshold))
      } finally {
        image.close()
      }
    } catch {
      if (token === generation.current)
        fail('That picture could not open. Try a small black drawing on white.')
    }
  }
  return (
    <section className="stampPad">
      <strong>Draw a stamp</strong>
      <div className="stampChoices">
        {(['Star', 'Heart', 'Paw'] as const).map((k) => (
          <button
            type="button"
            key={k}
            onClick={() => {
              checkpoint()
              replace(exampleStamp(k))
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <canvas
        ref={canvas}
        width={N}
        height={N}
        aria-label="Draw your stamp"
        onPointerDown={(e) => {
          if (e.button || !e.isPrimary) return
          e.currentTarget.setPointerCapture(e.pointerId)
          checkpoint()
          last.current = undefined
          ink(e)
        }}
        onPointerMove={(e) => {
          if (e.isPrimary && last.current && e.currentTarget.hasPointerCapture(e.pointerId)) ink(e)
        }}
        onLostPointerCapture={() => {
          last.current = undefined
        }}
      />
      <div className="stampChoices">
        <button type="button" title="Draw" aria-pressed={!erase} onClick={() => eraser(false)}>
          <Pencil />
        </button>
        <button type="button" title="Erase" aria-pressed={erase} onClick={() => eraser(true)}>
          <Eraser />
        </button>
        <button
          type="button"
          title="Undo stroke"
          disabled={!undo.length}
          onClick={() => {
            replace(undo.at(-1)!)
            history(undo.slice(0, -1))
          }}
        >
          <Undo2 />
        </button>
        <button
          type="button"
          onClick={() => {
            checkpoint()
            replace(blank)
          }}
        >
          Clear
        </button>
      </div>
      <label>
        Brush size
        <input type="range" min="1" max="8" value={size} onChange={(e) => brush(e.target.valueAsNumber)} />
      </label>
      <label className="choose">
        <ImagePlus />
        Trace a picture
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label="Trace a picture"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void load(file)
          }}
        />
      </label>
      {gray && (
        <label>
          Darkness
          <input
            type="range"
            min={1}
            max={255}
            value={threshold}
            onChange={(e) => {
              contrast(e.target.valueAsNumber)
              set(raster(gray, e.target.valueAsNumber))
            }}
          />
        </label>
      )}
      {error && <div role="alert">{error}</div>}
      <small>
        Use thick lines. Dark areas become the stamp. I fit your drawing to the width and depth below.
      </small>
    </section>
  )
}

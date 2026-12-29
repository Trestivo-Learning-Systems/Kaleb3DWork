import { useState } from 'react'
import { Palette } from 'lucide-react'
import { paletteSide, photoSpoolColors, withSpoolColors, type SpoolColor } from './spoolColors'
import './spoolColors.css'

export function SpoolColors({
  photo,
  slots,
  brief,
  limit,
  disabled,
  apply,
}: {
  photo: string
  slots: number
  brief: string
  limit: number
  disabled: boolean
  apply: (next: string) => void
}) {
  const [result, setResult] = useState<{
    photo: string
    slots: number
    palette?: SpoolColor[]
    problem?: string
  }>()
  const [busy, setBusy] = useState(false)
  const current = result?.photo === photo && result.slots === slots ? result : undefined
  const { palette, problem } = current ?? {}
  async function sample() {
    setBusy(true)
    setResult(undefined)
    try {
      // Only read the lesson/project image already held by this window.
      if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(photo)) throw Error('Missing local image')
      const image = new Image()
      image.src = photo
      await image.decode()
      const scale = Math.min(1, paletteSide / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw Error('Image sampling unavailable')
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const colors = photoSpoolColors(data, canvas.width, canvas.height, slots)
      setResult(
        colors.length
          ? { photo, slots, palette: colors }
          : {
              photo,
              slots,
              problem: 'I couldn’t pick out one clear subject. Try one object on a plain background.',
            },
      )
    } catch {
      setResult({ photo, slots, problem: 'I couldn’t read the picture. Try adding it again.' })
    } finally {
      setBusy(false)
    }
  }

  const next = palette ? withSpoolColors(brief, palette, limit) : brief
  const included = palette?.every(({ hex }) => brief.toUpperCase().includes(hex))
  return (
    <div className="spoolColors">
      <button
        type="button"
        className="secondary full"
        disabled={disabled || busy}
        onClick={() => void sample()}
      >
        <Palette aria-hidden="true" /> {busy ? 'Finding colors…' : 'Find my colors'}
      </button>
      {problem && <p role="status">{problem}</p>}
      {!!palette?.length && (
        <>
          <ul aria-label="Suggested spool colors">
            {palette.map(({ label, hex }) => (
              <li key={hex}>
                <span className="spoolColorChip" style={{ background: hex }} aria-hidden="true" />
                <span>
                  <strong>{label}</strong> <code>{hex}</code>
                </span>
              </li>
            ))}
          </ul>
          <p>Match these to your real spools. Lighting can change how the colors look.</p>
          <button
            type="button"
            className="secondary"
            disabled={disabled || next === brief}
            onClick={() => apply(next)}
          >
            Use these colors
          </button>
          {next === brief && (
            <p role="status">
              {included
                ? 'Colors are in your draft description.'
                : 'Make a little room in your description to add these colors.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}

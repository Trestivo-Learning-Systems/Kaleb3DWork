import { useEffect, useState } from 'react'
import { PhotoScan } from '../sculpt/PhotoScan'
import { jpeg } from '../storage'
import type { ScanSet } from '../sculpt/scan'
import type { Model } from '../geometry'

// Keep this session separate until the learner explicitly chooses Use this scan.
export function DinoPractice({
  back,
  keep,
}: {
  back: () => void
  keep: (scan: ScanSet, model: Model) => void
}) {
  const [photos, setPhotos] = useState<string[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    Promise.all(
      Array.from({ length: 12 }, (_, n) => jpeg('./assets/dino-' + String(n + 1).padStart(2, '0') + '.png')),
    )
      .then((images) => {
        if (active) setPhotos(images)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [])
  if (!photos)
    return (
      <p role="status">
        {failed
          ? 'The practice pictures could not open. Try the Spin practice folder in the family ZIP.'
          : 'Opening 12 dinosaur pictures…'}
      </p>
    )
  return (
    <PhotoScan
      front={photos[0]}
      size={95}
      canReview={false}
      initial={{ photos, elevation: 10, distance: 6, sensitivity: 50, reverse: false }}
      keep={keep}
      back={back}
    />
  )
}

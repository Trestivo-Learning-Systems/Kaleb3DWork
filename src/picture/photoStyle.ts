// Keep the subject in front of the short text encoder's token window. A follow-up
// such as “make it look real” carries little useful information on its own.
const realism =
  /\b(?:photo[ -]?realis(?:tic|tc|m|ticall?y)|realis(?:tic|tc|ic|tik|ticall?y|m)|real[ -]?(?:world|life|looking)|life[ -]?like|like (?:a |an )?(?:real|photo(?:graph)?)|(?:look|more|very|super) real|photo(?:graph)? of)\b/i

export function wantsPhotoStyle(request: string) {
  return (
    realism.test(request) &&
    !/\b(?:not|isn['’]?t|less|don['’]?t|no|without)\s+(?:(?:too|very|so|make|it|look|a|any|more)\s+){0,4}(?:photo|realis|real\b|life[ -]?like)/i.test(
      request,
    )
  )
}

export function photoBrief(request: string, previous = '', fallback = '') {
  const clean = (s: string) =>
    s
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/\bbeagel\b/gi, 'beagle')
      .replace(/\b(?:realistc|realisic)\b/gi, 'realistic')
      .replace(/\bteh\b/gi, 'the')
      .replace(/^(?:please |i want (?:to )?|let['’]?s |draw |make |create |show me |a picture of )+/i, '')
      .replace(/[.!?]+$/, '')
  const followUp = /\b(?:it|ti|that|this|same|more|look|instead|again|keep|change|turn|add|its)\b/i.test(
    request,
  )
  const current = clean(request)
  const prior =
    clean(previous)
      .replace(/^Wide shot, full length photograph of one /i, '')
      .split(/, (?:whole object|full body from head to tail),/i)[0] || clean(fallback)
  const carry = prior && (!current || followUp)
  let subject = carry ? prior : current || prior
  // Preserve specific edits (e.g. a collar), discard plain style-only filler.
  if (
    carry &&
    current &&
    current !== prior &&
    !current
      .split(' ')
      .every((word) =>
        /^(?:it|ti|this|that|to|look|make|much|a|bit|very|more|really|photo|realistic|real|lifelike|like|please)$/i.test(
          word,
        ),
      )
  ) {
    const change = current.replace(/^.*?\b(?:with|add|wearing|keep)\b\s+/i, 'with ')
    if (!/\b(?:real world|real life)\b/i.test(change) || /\bwith\b/i.test(change))
      subject += ', ' + change.slice(0, 160)
  }
  const animal =
    /\b(?:dog|puppy|beagle|cat|kitten|rabbit|bunny|fox|wolf|bear|hamster|horse|lion|tiger|squirrel)s?\b/i.test(
      subject,
    )
  const detail = animal
    ? 'full body from head to tail, feet on the ground, natural fur and eyes'
    : 'whole object, realistic surface detail'
  return (
    'Wide shot, full length photograph of one ' +
    subject.replace(/^(?:a|an|one) /i, '').slice(0, 470) +
    ', ' +
    detail +
    ', side view, small in the center, zoomed out, empty space all around, soft daylight, white studio background.'
  ).slice(0, 800)
}

// Look for a sustained contrast change along a border of a studio picture.
// Shadows and dark backgrounds can fool this hint. It never blocks a choice.
export function touchesEdge(rgba: Uint8ClampedArray, width: number, height: number) {
  if (width < 32 || height < 32 || rgba.length !== width * height * 4) return false
  for (const [first, stride, count] of [
    [0, 1, width],
    [(height - 1) * width, 1, width],
    [0, width, height],
    [width - 1, width, height],
  ]) {
    const pixels = Array.from({ length: count }, (_, i) => 4 * (first + stride * i))
    const bg = [0, 1, 2].map(
      (c) => pixels.map((i) => rgba[i + c]).sort((a, b) => a - b)[Math.floor(count / 2)],
    )
    let run = 0
    for (const i of pixels) {
      const contrast = Math.hypot(rgba[i] - bg[0], rgba[i + 1] - bg[1], rgba[i + 2] - bg[2])
      run = contrast >= 65 ? run + 1 : 0
      if (run >= Math.max(3, count * 0.018)) return true
    }
  }
  return false
}

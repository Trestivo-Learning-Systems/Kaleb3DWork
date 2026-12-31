import { refineSurface } from './refineSurface'
import { fitProfile, seatFeet } from './profileFit'
import type { Design, SculptRequest, SculptReply } from '../contracts'
import type { Model } from '../geometry'
import {
  compareMesh,
  explainFit,
  explainRows,
  improves,
  registerPhotos,
  registerExtraPhotos,
  type ExtraTargets,
  type PhotoTarget,
  type Registration,
} from './registration'
import { initialMesh, refineProportions, sturdyEnough, type ScoredMesh } from './repair'
import { meshFeedback } from './meshFeedback'

export type ReviewNote = { title: string; detail: string; accepted: boolean; scores?: number[] }
export type AutoResult = {
  original: ScoredMesh
  best: ScoredMesh
  alternative?: ScoredMesh
  detailIdea?: string
  notes: ReviewNote[]
  registration?: Registration
  calls: number
}
export type AutoHooks = {
  targets: (PhotoTarget | undefined)[]
  extraTargets?: ExtraTargets
  draft: (req: SculptRequest) => Promise<SculptReply>
  review: (req: SculptRequest) => Promise<{ design: Design; observation: string; change: string }>
  sheet: (model: Model) => Promise<string> | string
  progress?: (status: string, calls: number) => void
  stop?: () => void
}
export function autoRequestLimit(hasCurrent: boolean, saveCredits = false) {
  return (hasCurrent ? 0 : 1) + (saveCredits ? 1 : 2)
}
function diagnostic(e: unknown) {
  return (e instanceof Error ? e.message : String(e))
    .replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    .slice(0, 500)
}
export function preservesFeatures(old: Design, next: Design) {
  const forms = old.sculpt!.forms,
    proposed = next.sculpt!.forms
  return (
    proposed.length >= forms.length &&
    forms.every((a, i) => {
      const b = proposed[i]
      if ((a.cut || b.cut || a.label === 'Display base') && JSON.stringify(a) !== JSON.stringify(b))
        return false
      return a.label === b.label && (!a.mirrorX || !!b.mirrorX)
    }) &&
    proposed.slice(forms.length).every((f) => !f.cut)
  )
}
// Keep the local deformation and any additional references out of API payloads.
function recipe({ photoFit: _fit, ...design }: Design): Design {
  return design
}
export async function autoReview(
  input: SculptRequest,
  h: AutoHooks,
  { saveCredits = false, localOnly = false }: { saveCredits?: boolean; localOnly?: boolean } = {},
): Promise<AutoResult> {
  const notes: ReviewNote[] = []
  const stop = h.stop ?? (() => {})
  if (localOnly && !input.current) throw Error('Make a 3D draft first to fit it on this computer.')
  const cap = localOnly ? 0 : autoRequestLimit(!!input.current, saveCredits)
  let calls = 0
  const progress = (line: string) => {
    stop()
    h.progress?.(line, calls)
  }
  const paidStep = (line: string) => {
    if (calls >= cap) throw Error('This run reached its SubQ request limit.')
    calls++
    progress(line)
    stop()
  }
  const req = { ...input, sheet: undefined, issue: undefined, current: undefined }
  let design: Design
  if (input.current) design = { ...input.current, size: input.size }
  else {
    paidStep('SubQ is drawing the first set of parts…')
    design = (await h.draft(req)).design
  }
  progress('Joining the pieces and checking every edge…')
  let first: ScoredMesh
  try {
    first = await initialMesh(design, stop)
  } catch (e) {
    stop()
    if (localOnly) throw e
    paidStep('Asking SubQ to fix a part that did not build…')
    const repair = await h.draft({
      ...req,
      current: recipe(design),
      issue: 'Keep the subject and every important part. Fix this build problem. ' + diagnostic(e),
    })
    progress('Checking the repaired model…')
    if (input.current && !preservesFeatures(design, repair.design))
      throw Error('The repair would remove or rename a part or change a cut or base.')
    first = await initialMesh(
      input.current
        ? { ...design, sculpt: { ...design.sculpt!, forms: repair.design.sculpt!.forms } }
        : repair.design,
      stop,
    )
    notes.push({ title: 'Fixed the draft', detail: repair.message, accepted: true })
  }
  if (first.joined)
    notes.push({
      title: 'Joined the pieces',
      detail: 'I gave the parts a little more overlap so they form one closed shape.',
      accepted: true,
    })
  progress('Lining up the pictures with the model…')
  const sentViews =
    !input.side || h.targets[1]
      ? registerPhotos(first.model, input.view, h.targets[0], input.side ? h.targets[1] : undefined)
      : undefined
  const registration =
    sentViews && h.extraTargets
      ? registerExtraPhotos(
          first.model,
          sentViews,
          {
            front: input.view === 'angle' ? h.extraTargets.front : undefined,
            rear: h.extraTargets.rear,
          },
          stop,
        )
      : sentViews
  if (localOnly && !registration)
    throw Error('Check the outlines first. Try a picture with a plain background.')
  if (registration) first.fit = compareMesh(first.model, registration)
  let detailIdea: string | undefined
  let contender: ScoredMesh | undefined
  let best = first,
    alternative: ScoredMesh | undefined,
    feedback = ''
  while (calls < cap) {
    progress('Turning the model to take six snapshots…')
    let reply: Awaited<ReturnType<AutoHooks['review']>>
    try {
      const sheet = await h.sheet(best.model)
      const visible = sentViews &&
        best.fit && {
          mean:
            best.fit.scores.slice(0, sentViews.targets.length).reduce((sum, score) => sum + score, 0) /
            sentViews.targets.length,
          images: best.fit.images.slice(0, sentViews.targets.length),
          scores: best.fit.scores.slice(0, sentViews.targets.length),
        }
      const issue = [
        meshFeedback(best).review,
        sentViews && visible
          ? explainFit(sentViews, visible)
          : 'Outline unavailable. Review the photos visually.',
        sentViews && visible && visible.scores.some((score) => score < 1)
          ? explainRows(sentViews, visible)
          : '',
        feedback,
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 1400)
      paidStep('SubQ is comparing all six views to your pictures…')
      reply = await h.review({ ...req, current: recipe(best.model.design), sheet, issue })
    } catch (e) {
      stop()
      notes.push({ title: 'Review stopped', detail: diagnostic(e), accepted: false })
      break
    }
    progress('Checking the new shape, its balance and the photo match…')
    const current = best.model.design
    const detail = [reply.observation, reply.change].join(' ')
    if (JSON.stringify(reply.design.sculpt!.forms) === JSON.stringify(current.sculpt!.forms)) {
      notes.push({ title: 'SubQ suggested keeping this shape', detail: reply.observation, accepted: false })
      break
    }
    let candidate: ScoredMesh | undefined
    let reason = '',
      problem = ''
    if (!preservesFeatures(current, reply.design))
      reason = 'It would remove or rename a part or change a cut or base.'
    else
      try {
        const next = await initialMesh(
          { ...current, sculpt: { ...current.sculpt!, forms: reply.design.sculpt!.forms } },
          stop,
        )
        candidate = next
        if (registration) candidate.fit = compareMesh(next.model, registration)
        if (!sturdyEnough(best, next) || !sturdyEnough(first, next))
          reason = 'The base, balance or volume changed too much.'
        else if (!registration) {
          alternative = candidate
          notes.push({ title: 'Try a different shape', detail, accepted: false })
          break
        } else if (!improves(best.fit!, candidate.fit!) || !improves(first.fit!, candidate.fit!)) {
          reason = 'It did not improve the outlines together.'
          // An internal edit, such as a different seat cushion, can leave
          // the entire outer silhouette unchanged. Let the artist decide.
          if (
            !alternative &&
            candidate.fit!.scores.every((v, i) => Math.abs(v - best.fit!.scores[i]) <= 0.003)
          ) {
            alternative = candidate
            detailIdea = reply.change
          }
          // A proposal can correct a major feature but spoil one of the angles.
          // Keep it separate until local fitting can also recover the lost view.
          if (candidate.fit!.mean > (contender?.fit ?? best.fit)!.mean + 0.004) contender = candidate
        }
      } catch (e) {
        stop()
        reason = 'The pieces did not build as one closed shape.'
        problem = diagnostic(e)
      }
    if (reason) {
      notes.push({
        title:
          candidate && candidate === alternative
            ? 'Saved a detail idea to compare'
            : 'Kept the previous shape',
        detail: reason + ' ' + detail,
        accepted: false,
        scores: candidate?.fit?.scores,
      })
      feedback = [
        'Last edit rejected.',
        reason,
        problem,
        reply.change,
        candidate?.fit
          ? 'Proposed overlaps in %: ' +
            candidate.fit.scores
              .slice(0, sentViews?.targets.length)
              .map((x) => Math.round(x * 100))
              .join(', ')
          : '',
        'Try a different small fix, keeping good views and all original parts.',
      ].join(' ')
      if (!registration) break
    } else if (candidate) {
      best = candidate
      notes.push({
        title: 'Applied a SubQ improvement',
        detail: detail + (best.joined ? ' I also increased the overlap to join the parts.' : ''),
        accepted: true,
        scores: best.fit?.scores,
      })
      feedback = ''
    }
  }
  if (registration) {
    progress('Fine-tuning the proportions on this computer…')
    const baseline = best
    const scaled = await refineProportions(best, registration, stop)
    const adjusted = await fitProfile(scaled, registration, stop)
    const refined =
      improves(best.fit!, adjusted.fit!) &&
      improves(first.fit!, adjusted.fit!) &&
      sturdyEnough(first, adjusted)
        ? adjusted
        : scaled
    if (refined !== best && sturdyEnough(first, refined) && improves(first.fit!, refined.fit!)) {
      best = refined
      notes.push({
        title: 'Adjusted proportions on this computer',
        detail: 'I tested small changes and kept the shape that fits the pictures better.',
        accepted: true,
        scores: best.fit!.scores,
      })
    }
    if (contender) {
      progress('Checking whether a SubQ idea works with a smaller adjustment…')
      const retry = await refineProportions(contender, registration, stop)
      const result = await fitProfile(retry, registration, stop)
      if (
        result.fit!.mean > best.fit!.mean + 0.002 &&
        improves(first.fit!, result.fit!) &&
        improves(baseline.fit!, result.fit!) &&
        sturdyEnough(first, result) &&
        sturdyEnough(baseline, result)
      ) {
        if (best !== baseline) notes.pop()
        best = result
        notes.push({
          title: 'Refitted a SubQ idea',
          detail:
            'A change helped one view more than the other. I adjusted the proportions and checked both pictures again.',
          accepted: true,
          scores: result.fit!.scores,
        })
      }
    }
    stop()
    const seated = await seatFeet(best, registration)
    if (seated !== best && improves(first.fit!, seated.fit!)) {
      best = seated
      notes.push({
        title: 'Flattened the tips of the feet',
        detail:
          'I made tiny flat spots so the model can sit on the plate. Check the first layer in Flash Studio.',
        accepted: true,
        scores: best.fit!.scores,
      })
    }
    progress('Matching the curves to your pictures on this computer…')
    const fitted = await refineSurface(first, best, registration, stop, progress)
    if (fitted !== best) {
      best = fitted
      notes.push({
        title: 'Matched the curves on this computer',
        detail:
          'I adjusted the surface and checked the new shape against every outline. You can still edit the parts.',
        accepted: true,
        scores: best.fit!.scores,
      })
    }
  }
  stop()
  return { original: first, best, registration, notes, alternative, detailIdea, calls }
}

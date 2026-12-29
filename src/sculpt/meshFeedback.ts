import type { ScoredMesh } from './repair'

export function meshFeedback({ model, stats }: ScoredMesh) {
  const dimensions = model.dimensions.map((length) => length.toFixed(1)).join(' × ')
  const contact = stats.footprint.toFixed(1)
  const balance = stats.balance
  const margin = balance
    ? balance.margin === 0
      ? 'on the edge'
      : `${Math.abs(balance.margin) < 0.05 ? 'less than 0.05' : Math.abs(balance.margin).toFixed(1)} mm ${balance.margin > 0 ? 'inside' : 'outside'} the edge`
    : undefined

  return {
    review: [
      `Measured mesh bounds (X × Y × Z): ${dimensions} mm. Estimated bed contact: ${contact} mm².`,
      balance
        ? `Uniform-solid center of mass is ${balance.height.toFixed(1)} mm above the bed and lands ${margin} of the support area.`
        : 'Balance estimate unavailable without a flat support area.',
      stats.tiny ? 'Small contact patch. Consider flattening or widening the base.' : '',
      balance && balance.margin <= 0 ? 'Shift upper parts toward the support area or widen the base.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    display: `${dimensions} mm (wide × deep × tall). About ${contact} mm² touches the plate. ${
      margin
        ? `With even weight throughout, the center of weight would land ${margin} of the area supporting it.`
        : 'I couldn’t estimate balance from the contact points.'
    }`,
  }
}

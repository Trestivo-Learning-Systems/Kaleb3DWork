export const nozzleOptions = [
  {
    diameter: 0.2,
    use: 'Tiny lettering and miniatures',
    advice:
      'On a printer that supports 0.2 mm, start with details about 0.4 mm wide and try a 0.10 mm layer preset. Fine prints take longer.',
  },
  {
    diameter: 0.25,
    use: 'Fine detail on the AD5X',
    advice:
      'Start with details about 0.5 mm wide and try a 0.12 mm layer preset if your slicer offers one. Look for missing details in the preview.',
  },
  {
    diameter: 0.4,
    use: 'Everyday models',
    advice:
      'Start with details about 0.85 mm wide and 0.20 mm layers. This is a good balance for toys, tags and most builds.',
  },
  {
    diameter: 0.6,
    use: 'Chunky parts and thick walls',
    advice:
      'Start with details about 1.2 mm wide and a 0.24–0.30 mm layer preset. Widen tiny letters and thin ridges, then check the preview.',
  },
] as const

export function nozzleAdvice(nozzle: number): string {
  return (
    nozzleOptions.find(({ diameter }) => diameter === nozzle)?.advice ??
    'Use the slicer preset for the nozzle actually installed. Check that small details and thin walls show up in the layer preview.'
  )
}

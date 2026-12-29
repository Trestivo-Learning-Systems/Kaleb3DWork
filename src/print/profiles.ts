// Profiles describe physical constraints for planning. Only the original preset
// may add manufacturer machine settings to an exported project.
export type Printer = {
  id: string
  name: string
  width: number
  depth: number
  height: number
  nozzle: number
  slots: number
  slicer: 'flash' | 'other'
  shape: 'rectangle' | 'circle'
}
export const stock: Printer = Object.freeze({
  id: 'ad5x',
  name: 'AD5X',
  width: 220,
  depth: 220,
  height: 220,
  nozzle: 0.4,
  slots: 4,
  slicer: 'flash',
  shape: 'rectangle',
})
export type ProfileList = { current: string; custom: Printer[] }
export const printerKey = 'kaleb3d.printers.v1'
export const spoolKey = (p: Printer) => 'kaleb3d.' + p.id + '.spools.v1'
export const isStock = (p: Printer) => p.id === stock.id && p.nozzle === stock.nozzle
export const slicerName = (p: Printer) => (p.slicer === 'flash' ? 'Flash Studio' : 'your slicer')
export const sizeLabel = (p: Printer) =>
  (p.shape === 'circle' ? 'Ø ' + p.width : p.width + ' × ' + p.depth) + ' × ' + p.height + ' mm'
export const printerSpecs = (p: Printer) =>
  sizeLabel(p) + ' · ' + p.nozzle + ' mm nozzle · ' + p.slots + (p.slots === 1 ? ' spool' : ' spools')

export function problem(p: Printer, others: Printer[]) {
  if (
    !p ||
    typeof p.name !== 'string' ||
    !p.name.trim() ||
    p.name.length > 36 ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(p.name)
  )
    return 'Give your printer a short name.'
  if ([stock, ...others].some((o) => o.name.toLowerCase() === p.name.trim().toLowerCase()))
    return 'That name is taken. Try a different one.'
  if (![p.width, p.depth, p.height].every((n) => Number.isFinite(n) && n >= 10 && n <= 2000))
    return 'Use print dimensions between 10 and 2,000 mm.'
  if (!Number.isFinite(p.nozzle) || p.nozzle < 0.1 || p.nozzle > 2)
    return 'Check the nozzle size. Use 0.1 to 2 mm.'
  if (!Number.isInteger(p.slots) || p.slots < 1 || p.slots > 16) return 'Choose 1 to 16 spool slots.'
  if (
    !['rectangle', 'circle'].includes(p.shape) ||
    (p.shape === 'circle' && p.depth !== p.width) ||
    !['flash', 'other'].includes(p.slicer) ||
    typeof p.id !== 'string' ||
    !/^printer-[a-f0-9-]{36}$/.test(p.id) ||
    others.some((o) => o.id === p.id)
  )
    return 'Check your printer details.'
  return ''
}
export function parseProfiles(raw: string | null): ProfileList {
  if (raw === null) return { current: stock.id, custom: [] }
  const data = JSON.parse(raw)
  if (!Array.isArray(data?.custom)) throw Error('Unreadable printer list')
  const custom: Printer[] = []
  for (const saved of data.custom) {
    if (problem(saved, custom)) throw Error('Unreadable printer')
    const { id, name, width, depth, height, shape, nozzle, slots, slicer } = saved
    custom.push({ id, name: name.trim(), width, depth, height, shape, nozzle, slots, slicer })
  }
  if (![stock, ...custom].some((p) => p.id === data.current)) throw Error('Missing selected printer')
  return { current: data.current, custom }
}

// The centered bounding rectangle is conservative for round parts on round beds.
// The slicer must still check brims, supports, excluded areas and purge towers.
export function checkSize(printer: Printer, dimensions: number[]) {
  if (dimensions.length !== 3 || !dimensions.every((n) => Number.isFinite(n) && n > 0))
    return { fits: false, message: 'Build a model to check its size.' }
  const [x, y, z] = dimensions
  const ratios =
    printer.shape === 'circle'
      ? [Math.hypot(x, y) / printer.width, z / printer.height]
      : [x / printer.width, y / printer.depth, z / printer.height]
  const axes = printer.shape === 'circle' ? ['footprint', 'height'] : ['width', 'depth', 'height']
  const largest = Math.max(...ratios)
  if (largest <= 1 + 1e-6)
    return {
      fits: true,
      message: 'Fits the listed build volume. Check space for supports and edges in the slicer.',
    }
  const percent = Math.floor(100 / largest)
  const hint = percent > 0 ? 'Try scaling to ' + percent + '% or less.' : 'Try a smaller size.'
  const axis = axes[ratios.indexOf(largest)]
  return {
    fits: false,
    message:
      (axis === 'footprint'
        ? 'The outline box may extend past the round plate.'
        : 'Too ' +
          ({ width: 'wide', depth: 'deep', height: 'tall' } as Record<string, string>)[axis] +
          ' for this printer.') +
      ' ' +
      hint,
  }
}

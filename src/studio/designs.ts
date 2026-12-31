import type { Design, SculptForm } from '../contracts'
import { starterDesigns } from '../sculpt/starterDesigns'
const blank = (name: string, size: number, forms: SculptForm[]): Design => ({
  name,
  kind: 'custom',
  size,
  detail: 75,
  color: '#279e98',
  accent: '#f6ac40',
  sculpt: { palette: ['#279e98', '#f6ac40', '#fcf2d2', '#273b5a'], forms },
})
export const designs = [
  ...starterDesigns,
  blank('Workshop badge', 80, [
    { shape: 'box', label: 'Badge plate', color: 0, size: [80, 32, 5], center: [0, 0, 2.5], round: 2 },
    { shape: 'cylinder', label: 'String hole', color: 0, cut: true, center: [-32, 0, 3], size: [6, 6, 10] },
    { shape: 'box', label: 'Accent stripe', color: 1, size: [4, 28, 2], center: [31, 0, 4], round: 0.8 },
  ]),
  blank('A simple block', 60, [
    { shape: 'box', label: 'Rounded block', color: 0, center: [0, 0, 12], size: [60, 42, 24], round: 3 },
  ]),
  blank('A round base', 60, [
    { shape: 'cylinder', label: 'Round platform', color: 0, center: [0, 0, 5], size: [60, 60, 10] },
  ]),
]
export const challenges = [
  'Make Biscuit’s mirrored ears longer or move the bend in his tail.',
  'Change the visor, then add a row of buttons to the suit.',
  'Try a new curve for the tail or give Pip bigger wings.',
  'Choose Use model, then Modify a copy to add your name to the flat face.',
  'Add a ball to the block. Leave a little overlap to make a strong joint.',
  'Add one detail near the edge and repeat it in a ring.',
]

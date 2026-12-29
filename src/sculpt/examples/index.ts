// These drawings and synthetic references are intentionally part of the
// offline course. Never import provider logs or a user's photo library.
import type { Design } from '../../contracts'
import type { Project } from '../../storage'
import dinosaur from './dino3.json'
import plane from './plane3.json'
import dinoFace from './dino3-front.jpg?inline'
import dinoProfile from './dino3-right.jpg?inline'
import planeFace from './plane3-front.jpg?inline'
import planeProfile from './plane3-right.jpg?inline'
import ship from './ship.json'
import drawing from './paint.json'
import { checkArt } from '../../picture/types'
import painted from './ship.jpg?inline'
export const practice: Project[] = [
  {
    design: dinosaur as Design,
    reference: dinoFace,
    side: dinoProfile,
    view: 'front',
    brief: 'A sturdy desk dinosaur with a curved tail and big feet.',
    note: 'SubQ made this first draft from two pictures. Look at the neck. Try Match my photos after building to see how a fuller body changes the fit.',
  },
  {
    design: plane as Design,
    reference: planeFace,
    side: planeProfile,
    view: 'front',
    brief: 'A toy biplane with a fixed propeller and two big wings.',
    note: 'SubQ turned the plane and moved its wheels after seeing six views. Compare the wings and landing gear with the pictures. Can you get closer?',
  },
  {
    design: ship as Design,
    reference: painted,
    drawing: checkArt(drawing, false),
    view: 'front',
    brief: 'A purple submarine with a yellow bolt, blue dome and three portholes.',
    note: 'SubQ drew this picture, repainted it and helped join three loose parts. Is the base wide enough? Try Check my model. To change the drawing, use Compare photo and Reopen picture.',
  },
]

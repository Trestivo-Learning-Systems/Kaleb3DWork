import { dialog, shell, type BrowserWindow } from 'electron'
import { videos } from '../docs/tutorial-videos.json'

const approved = {
  tag: videos.tag.url,
  buddy: videos.buddy.url,
  spin: videos.spin.url,
  print: videos.print.url,
  subq: videos.subq.url,
  lab: videos.lab.url,
  remix: videos.remix.url,
  fit: videos.fit.url,
}

export async function watchLesson(win: BrowserWindow, id: string) {
  if (typeof id !== 'string' || !Object.hasOwn(approved, id)) throw Error('Unknown video lesson.')
  const url = approved[id as keyof typeof approved]
  if (!/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view\?usp=drivesdk$/.test(url))
    throw Error('Invalid video lesson link.')
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Open in Drive',
    message: 'Open this lesson on Google Drive?',
    detail: 'This opens your browser and needs internet. You can watch the same lesson offline here.',
    buttons: ['Cancel', 'Open in browser'],
    defaultId: 0,
    cancelId: 0,
  })
  if (response === 1 && !win.isDestroyed()) await shell.openExternal(url)
}

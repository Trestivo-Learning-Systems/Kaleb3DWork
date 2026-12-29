import { contextBridge, ipcRenderer } from 'electron'
import type { Studio } from '../src/contracts'
const bridge: Studio = {
  runtimeReady: () => ipcRenderer.invoke('runtimeReady'),
  openRuntimeHelp: () => ipcRenderer.invoke('openRuntimeHelp'),
  direct: (r) => ipcRenderer.invoke('direct', r),
  renderPhoto: (r) => ipcRenderer.invoke('renderPhoto', r),
  cancelRender: () => ipcRenderer.invoke('cancelRender'),
  onClosing: (callback) => {
    ipcRenderer.removeAllListeners('flush-draft')
    ipcRenderer.on('flush-draft', () => {
      Promise.resolve(callback()).then(
        () => ipcRenderer.send('draft-finished', true),
        () => ipcRenderer.send('draft-finished', false),
      )
    })
  },
  art: (request) => ipcRenderer.invoke('art', request),
  inspectSpin: (request) => ipcRenderer.invoke('inspectSpin', request),
  refine: (request) => ipcRenderer.invoke('refine', request),
  sculpt: (request) => ipcRenderer.invoke('sculpt', request),
  settings: () => ipcRenderer.invoke('settings'),
  update: (change) => ipcRenderer.invoke('update', change),
  ask: (question, reference) => ipcRenderer.invoke('ask', question, reference),
  photo: (brief) => ipcRenderer.invoke('photo', brief),
  review: (image, description) => ipcRenderer.invoke('review', image, description),
  capture: () => ipcRenderer.invoke('capture'),
  guide: (id, question) => ipcRenderer.invoke('guide', id, question),
  pin: (active) => ipcRenderer.invoke('pin', active),
  browse: () => ipcRenderer.invoke('browse'),
  deliver: (name, format, data) => ipcRenderer.invoke('deliver', name, format, data),
  source: (url) => ipcRenderer.invoke('source', url),
}
contextBridge.exposeInMainWorld('studio', bridge)

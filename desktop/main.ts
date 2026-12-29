import { updates } from './updates'
import { inspectSpin } from './ai/spin'
import { reviewSculpt } from './ai/refine'
import { planRemix } from './ai/remix'
import {
  app,
  nativeImage,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
} from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { hasVisualRuntime, pictureThreads, PhotoEngine, PhotoEngineError } from './render'
import { directPicture } from './ai/direct'
import { DrawingError, planArt } from './ai/art'
import { planSculpt, SculptError } from './ai/sculpt'
import { answer, localTool } from './ai'
import { watchLesson } from './lessonLink'
import { models } from './ai/models'
import { Vault } from './vault'
import { detectFlash, browseFlash, launchFlash } from './flash'
import { inspect, makePhoto, validPicture } from './vision'
import { fileStem, sourceURL, verifyExport, validateQuestion } from './boundaries'
import { createModelFileService, writeModelExport } from './modelFiles'
import {
  hasEngineFiles,
  isRetainedVideoName,
  readRetainedVideo,
  readSharedVideo,
  resolveEngineRoot,
} from './retainedAssets'
import type { Studio, Capture } from '../src/contracts'

const origin = 'studio://local/index.html'
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'studio',
    privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: false, codeCache: true },
  },
])
const mimes: Record<string, string> = {
  '.html': 'text/html',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.gz': 'application/gzip',
  '.wasm': 'application/wasm',
}
function installProtocol() {
  protocol.handle('studio', async (request) => {
    const url = new URL(request.url),
      name = url.pathname
    const mime = mimes[path.extname(name)]
    if (
      request.method !== 'GET' ||
      url.host !== 'local' ||
      (!/^\/assets\/[\w.-]+$/.test(name) && name !== '/index.html') ||
      !mime
    )
      return new Response(null, { status: 403 })
    try {
      const contents = await readFile(path.join(__dirname, '../ui', name))
      return new Response(new Uint8Array(contents), {
        headers: { 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff' },
      })
    } catch {
      const basename = name.slice('/assets/'.length)
      if (mime === 'video/webm' && isRetainedVideoName(basename)) {
        try {
          const marker = path.join(process.resourcesPath, 'all-users.flag')
          const contents = existsSync(marker)
            ? await readSharedVideo(process.env.ProgramW6432 || process.env.ProgramFiles, basename)
            : await readRetainedVideo(app.getPath('userData'), basename)
          return new Response(new Uint8Array(contents), {
            headers: { 'Content-Type': mime, 'X-Content-Type-Options': 'nosniff' },
          })
        } catch {
          return new Response(null, { status: 404 })
        }
      }
      return new Response(null, { status: 404 })
    }
  })
}
function setup(win: BrowserWindow, vault: Vault) {
  const preferences = () => ({ ...vault.preferences(), flash: detectFlash(vault.flashPath) })
  let normal: Electron.Rectangle | undefined,
    wasMax = false
  let pending: (Capture & { deadline: number }) | undefined
  const visionModel = () =>
    vault.preferences().provider === 'subq' ? vault.preferences().model : models.subq[0]
  const visionKey = async () => {
    const key = await vault.credential('subq')
    if (!key) throw Error('SubQ key needed.')
    return key
  }
  const modelFiles = createModelFileService(
    { downloads: app.getPath('downloads'), documents: app.getPath('documents') },
    win,
    dialog,
  )
  const devMac = !app.isPackaged && process.platform === 'darwin'
  const bundledEngine = path.join(process.resourcesPath, 'picture-engine')
  const allUsersMarker = existsSync(path.join(process.resourcesPath, 'all-users.flag'))
  const engineRoot = resolveEngineRoot({
    platform: process.platform,
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    userDataPath: app.getPath('userData'),
    programFiles: process.env.ProgramW6432 || process.env.ProgramFiles,
    hasAllUsersMarker: allUsersMarker,
    bundledUsable: hasEngineFiles(bundledEngine),
  })
  const engine = new PhotoEngine(devMac ? path.resolve('.local/native') : engineRoot, devMac)
  win.once('closed', () => engine.cancel())
  let allowClose = false,
    flushing = false
  const updater = updates(win)
  const finishClose = async () => {
    if (win.isDestroyed()) return
    clearTimeout(timeout)
    if (!(await updater.beforeClose())) {
      flushing = false
      return
    }
    allowClose = true
    win.close()
  }
  const unsaved = () => {
    if (win.isDestroyed() || !flushing) return
    flushing = false
    if (
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: 'I couldn’t save your last change.',
        detail: 'Stay in the studio to try Save again, or close without the change.',
        buttons: ['Stay here', 'Close anyway'],
        cancelId: 0,
        defaultId: 0,
      }) === 1
    )
      void finishClose()
    else updater.cancelClose()
  }
  let timeout: NodeJS.Timeout | undefined
  win.on('close', (event) => {
    if (allowClose || win.webContents.isCrashed() || !win.isVisible()) return
    event.preventDefault()
    if (flushing) return
    flushing = true
    win.webContents.send('flush-draft')
    timeout = setTimeout(unsaved, 5000)
  })
  ipcMain.on('draft-finished', (event, saved) => {
    if (
      !flushing ||
      win.isDestroyed() ||
      event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== origin
    )
      return
    clearTimeout(timeout)
    if (saved === true) finishClose()
    else unsaved()
  })
  let drawing: AbortController | undefined
  const stopDrawing = () => {
    drawing?.abort()
    drawing = undefined
  }
  let buddy: AbortController | undefined
  const stopBuddy = () => {
    buddy?.abort()
    buddy = undefined
  }
  win.webContents.once('destroyed', stopBuddy)
  win.webContents.once('destroyed', stopDrawing)
  const handlers: Omit<Studio, 'onClosing'> = {
    appUpdate: updater.request,
    runtimeReady: async () => hasVisualRuntime(),
    pictureThreads: async () => pictureThreads(),
    openRuntimeHelp: async () => {
      await shell.openExternal(
        'https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170',
      )
    },
    direct: async (request) => directPicture(await visionKey(), visionModel(), request),
    remixPlan: async (request) => {
      const key = await visionKey()
      const plan = await planRemix(key, visionModel(), request)
      if (JSON.stringify(plan).includes(key)) throw Error('Unexpected remix plan.')
      return plan
    },
    renderPhoto: async (request) =>
      engine.draw(request, (png) => {
        const img = nativeImage.createFromBuffer(png)
        if (img.isEmpty()) throw Error('No picture')
        return 'data:image/jpeg;base64,' + img.toJPEG(95).toString('base64')
      }),
    cancelRender: async () => engine.cancel(),
    settings: async () => preferences(),
    update: async (change) => {
      await vault.update(change)
      return preferences()
    },
    watchLesson: (id) => watchLesson(win, id),
    cancelBuddy: async () => stopBuddy(),
    ask: async (q, reference) => {
      validateQuestion(q)
      const { provider, model } = vault.preferences()
      if (reference !== undefined && (!validPicture(reference) || provider !== 'subq' || q.mode !== 'design'))
        throw Error('Choose SubQ for image design.')
      if (buddy) throw Error('Already working on an idea.')
      const direct = reference === undefined && localTool(q)
      if (direct) return direct
      const current = new AbortController()
      buddy = current
      try {
        const key = await vault.credential(provider)
        current.signal.throwIfAborted()
        if (reference && !key) throw Error('SubQ key needed.')
        const a = await answer(q, { provider, model, key, reference, signal: current.signal })
        current.signal.throwIfAborted()
        if (key && JSON.stringify(a).includes(key)) throw Error('Unexpected answer.')
        return a
      } finally {
        if (buddy === current) buddy = undefined
      }
    },
    art: async (request) => {
      if (
        !request ||
        typeof request.brief !== 'string' ||
        request.brief.length > 1100 ||
        (request.image !== undefined && !validPicture(request.image)) ||
        (request.drawing !== undefined && JSON.stringify(request.drawing).length > 26000)
      )
        throw new DrawingError('input')
      if (vault.preferences().offline) throw new DrawingError('offline')
      if (drawing) throw new DrawingError('busy')
      const current = new AbortController()
      drawing = current
      try {
        const key = await visionKey().catch(() => {
          throw new DrawingError('key')
        })
        current.signal.throwIfAborted()
        return await planArt(key, visionModel(), request, fetch, current.signal)
      } finally {
        if (drawing === current) drawing = undefined
      }
    },
    cancelArt: async () => stopDrawing(),
    inspectSpin: async (request) => {
      if (vault.preferences().offline) throw Error('Offline')
      return inspectSpin(await visionKey(), visionModel(), request)
    },
    refine: async (request) => {
      if (
        !request?.current?.sculpt ||
        !request.sheet ||
        !Number.isFinite(request.size) ||
        request.size < 40 ||
        request.size > 180 ||
        JSON.stringify(request.current).length > 24000
      )
        throw Error('Invalid check.')
      const key = await visionKey()
      const reply = await reviewSculpt(key, visionModel(), request)
      if (JSON.stringify(reply).includes(key)) throw Error('Unexpected result')
      return reply
    },
    sculpt: async (request) => {
      if (
        !request ||
        !validPicture(request.front) ||
        (request.side !== undefined && !validPicture(request.side)) ||
        (request.sheet !== undefined && !validPicture(request.sheet)) ||
        !['front', 'angle'].includes(request.view) ||
        typeof request.brief !== 'string' ||
        request.brief.length > 2600 ||
        !Number.isFinite(request.size) ||
        request.size < 40 ||
        request.size > 180 ||
        (request.issue !== undefined && (typeof request.issue !== 'string' || request.issue.length > 1400)) ||
        (request.current && (!request.current.sculpt || JSON.stringify(request.current).length > 24000))
      )
        throw Error('Invalid sculpture request.')
      const key = await visionKey()
      const reply = await planSculpt(key, visionModel(), request)
      if (JSON.stringify(reply).includes(key)) throw Error('Unexpected result')
      return reply
    },
    photo: async (brief) => {
      const key = await vault.credential('openai')
      if (!key) throw Error('Photo key needed.')
      return makePhoto(key, brief)
    },
    review: async (image, description) =>
      inspect(await visionKey(), visionModel(), image, description, 'model'),
    capture: async () => {
      pending = undefined
      if (process.platform !== 'win32') throw Error('Windows only.')
      const windows = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: 1280, height: 900 },
        fetchWindowIcons: false,
      })
      const found = windows.find(
        (w) =>
          /(?:^| - | — )(?:Flash ?Studio|Orca-Flashforge)(?:$| [v\d]| - )/i.test(w.name) &&
          !w.thumbnail.isEmpty(),
      )
      if (!found) throw Error('Open Flash Studio first.')
      const image = 'data:image/jpeg;base64,' + found.thumbnail.toJPEG(85).toString('base64'),
        id = randomUUID()
      if (!validPicture(image)) throw Error('Cannot read this window.')
      pending = { image, id, deadline: Date.now() + 120000 }
      setTimeout(() => {
        if (pending?.id === id) pending = undefined
      }, 120100).unref()
      return { image, id }
    },
    guide: async (id, question) => {
      const current = pending
      pending = undefined
      if (!current || current.id !== id || Date.now() > current.deadline) throw Error('Preview expired.')
      return inspect(await visionKey(), visionModel(), current.image, question, 'screen')
    },
    browse: async () => {
      const choice = await browseFlash()
      if (choice.installed && choice.path) vault.flashPath = choice.path
      return detectFlash(vault.flashPath)
    },
    modelFolders: async () => modelFiles.modelFolders(),
    pickModel: async (folderId) => modelFiles.pickModel(folderId),
    pin: async (active) => {
      if (active === true && !normal) {
        wasMax = win.isMaximized()
        normal = win.getNormalBounds()
        if (wasMax) win.unmaximize()
        const area = screen.getDisplayMatching(normal).workArea
        win.setMinimumSize(355, 425)
        win.setBounds({
          x: area.x + area.width - 410,
          y: area.y + 12,
          width: 398,
          height: Math.min(area.height - 24, 730),
        })
        win.setAlwaysOnTop(true)
      } else if (!active && normal) {
        win.setAlwaysOnTop(false)
        win.setMinimumSize(950, 640)
        win.setBounds(normal)
        normal = undefined
        if (wasMax) win.maximize()
      }
    },
    source: async (url) => {
      const target = sourceURL(url)
      const decision = await dialog.showMessageBox(win, {
        type: 'question',
        message: 'Open this Wikipedia article in your browser?',
        detail: target,
        buttons: ['Cancel', 'Open article'],
        defaultId: 0,
        cancelId: 0,
      })
      if (decision.response === 1) await shell.openExternal(target)
    },
    deliver: async (name, format, data, copyOnly = false) => {
      const extension = verifyExport(format, data),
        stem = fileStem(name)
      if (format === 'flash') {
        const flash = detectFlash(vault.flashPath)
        if (!flash.installed || !flash.path) return false
        const folder = path.join(app.getPath('documents'), 'Kaleb3DWork', 'Flash Studio')
        await mkdir(folder, { recursive: true })
        const file = path.join(folder, stem + ' - ' + new Date().toISOString().replace(/[:.]/g, '-') + '.3mf')
        await writeFile(file, data, { flag: 'wx' })
        await launchFlash(flash.path, file)
        return true
      }
      const result = await dialog.showSaveDialog(win, {
        title: 'Save a copy',
        defaultPath: path.join(
          app.getPath('documents'),
          stem + (copyOnly ? ' - Copy' : '') + '.' + extension,
        ),
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
      })
      if (result.canceled || !result.filePath) return false
      if (path.extname(result.filePath).toLowerCase() !== '.' + extension) throw Error('Wrong extension.')
      await writeModelExport(result.filePath, data, copyOnly)
      return true
    },
  }
  const errors: Partial<Record<keyof Studio, string>> = {
    direct: 'I couldn’t get a description from SubQ. You can still draw locally.',
    renderPhoto:
      'The PC couldn’t finish. Close other big apps and try again. Ask an adult to check the full installation if this continues.',
    art: 'I couldn’t draw that picture. Your idea is still here.',
    refine: 'SubQ couldn’t finish the check. Your previous model is safe.',
    sculpt: 'I couldn’t get a usable shape. Check the SubQ key or try a single object on a plain background.',
    update: 'Could not save securely. Check your key and Windows account, then try again.',
    capture: 'Open Flash Studio on Windows and make sure its window is visible.',
    guide: 'Take a fresh preview and check the SubQ key and internet connection.',
    inspectSpin: 'I could not finish the comparison. Your scan is still here.',
    review: 'Check your SubQ key or connection and try the views again.',
    photo: 'The photo could not be made. Check your OpenAI key and image access.',
    deliver: 'Could not save or open the file. Try saving a 3MF copy.',
    modelFolders: 'Could not list the usual model folders. Choose Browse to find a model file.',
    pickModel: 'Could not open the selected model. Choose a local 3MF, STL, OBJ, or ZIP under 64 MiB.',
    remixPlan: 'The selected model could not be analyzed. Try a smaller model or a shorter change request.',
    ask: 'Check your AI settings and try again.',
  }
  const tasks = new Set<string>()
  for (const name of Object.keys(handlers) as (keyof typeof handlers)[]) {
    ipcMain.handle(name, async (event, ...args) => {
      if (
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== origin
      )
        throw Error('Request denied.')
      if (name === 'appUpdate') return updater.request(args[0])
      if (tasks.has(name)) throw Error('Please wait for the last action.')
      // A canceled drawing or chat can finish after the next one starts. Its controller owns that lock.
      if (name !== 'art' && name !== 'ask') tasks.add(name)
      try {
        return await Reflect.apply(handlers[name], null, args)
      } catch (e) {
        if (name === 'deliver' && typeof e === 'object' && e !== null && 'code' in e && e.code === 'EEXIST')
          throw Error(
            'A file with that name already exists. Choose a new filename. Your original file was not changed.',
          )
        if (name === 'art' && e instanceof DrawingError) throw Error(e.message)
        if (name === 'renderPhoto' && e instanceof PhotoEngineError) throw Error(e.message)
        if ((name === 'sculpt' || name === 'refine') && e instanceof SculptError)
          throw Error(
            {
              invalid_request: 'Check your pictures and description. Try a shorter message.',
              invalid_response: 'I couldn’t read that drawing. Try fewer details or a simpler picture.',
              too_long: 'SubQ ran out of drawing space. Try one picture and fewer details.',
              unsafe_plan: 'I couldn’t build those shapes safely. Try larger details with fewer pieces.',
              provider_auth: 'SubQ did not accept the key. Ask an adult to replace it in Settings.',
              rate_limited: 'SubQ needs a break. Ask an adult to check the credit limit.',
              provider_unavailable: 'SubQ did not finish in time. Check your connection or try again later.',
            }[e.code],
          )
        throw Error(errors[name] || 'That action did not finish. Please try again.')
      } finally {
        tasks.delete(name)
      }
    })
  }
}
async function main() {
  await app.whenReady()
  const vault = new Vault(app.getPath('userData'), safeStorage)
  installProtocol()
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
  Menu.setApplicationMenu(null)
  const area = screen.getPrimaryDisplay().workArea
  const win = new BrowserWindow({
    title: app.getName(),
    width: Math.min(area.width, 1440),
    height: Math.min(area.height, 930),
    minWidth: 950,
    minHeight: 640,
    show: false,
    backgroundColor: '#f4f7f9',
    icon: path.join(__dirname, '../icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
  setup(win, vault)
  win.once('ready-to-show', () => win.show())
  await win.loadURL(origin)
}
async function start() {
  // Keep the profile in its original per-account location when the display name changes.
  const profileOverride = app.commandLine.getSwitchValue('user-data-dir')
  if (profileOverride || app.isPackaged) {
    const profile = profileOverride
      ? path.resolve(profileOverride)
      : path.join(app.getPath('appData'), 'Kaleb3DWork')
    mkdirSync(profile, { recursive: true })
    app.setPath('userData', profile)
    app.setPath('sessionData', profile)
  }
  if (process.platform === 'win32') app.setAppUserModelId('family.kaleb3d.work')
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.on('window-all-closed', () => app.quit())
  await main()
}
start().catch(() => {
  dialog.showErrorBox(
    app.getName(),
    'Could not open your studio. Check that your user folder and studio-settings.json are readable. Your saved data has been left in place.',
  )
  app.quit()
})

import { app, dialog, type BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import { rm, readdir } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { latest, newer, download, verifyDownload, type Manifest } from './updateFeed'
import { assetSet, preserveAssets } from './retainedAssets'
import type { UpdateInfo } from '../src/contracts'

// The renderer can only ask for an operation. It never supplies a URL, executable, file path or version.
export function updates(win: BrowserWindow) {
  const version = app.getVersion(),
    supported = app.isPackaged && process.platform === 'win32' && process.arch === 'x64'
  const machine = supported && existsSync(path.join(process.resourcesPath, 'all-users.flag'))
  const root = app.getPath('userData')
  let available: Manifest | undefined, controller: AbortController | undefined
  let confirmed = false
  let pending: { file: string; dir: string; release: Manifest } | undefined
  let state: UpdateInfo = { version, stage: 'idle', machine, supported }
  const info = () => ({ ...state })
  if (supported)
    void readdir(root, { withFileTypes: true })
      .then(async (entries) => {
        for (const e of entries) {
          if (!e.isDirectory() || !/^kaleb-update-[A-Za-z0-9]{6}$/.test(e.name)) continue
          const dir = path.join(root, e.name)
          for (const item of await readdir(dir, { withFileTypes: true })) {
            const match = /^Kaleb3DWork-Update-(\d+\.\d+\.\d+)-x64\.exe$/.exec(item.name)
            if (item.isFile() && match && !newer(match[1], version))
              await rm(path.join(dir, item.name), { force: true })
          }
          if (!(await readdir(dir)).length) await import('node:fs/promises').then((fs) => fs.rmdir(dir))
        }
      })
      .catch(() => {})
  const set = (stage: UpdateInfo['stage'], percent?: number) => {
    state = { version, stage, supported, machine, percent, next: available?.version, bytes: available?.bytes }
    return info()
  }
  async function action(cmd: 'check' | 'download' | 'cancel' | 'status' | 'install'): Promise<UpdateInfo> {
    if (cmd === 'status') return info()
    if (cmd === 'cancel') {
      controller?.abort()
      return info()
    }
    if (controller || pending || state.stage === 'checking' || state.stage === 'installing') return info()
    if (cmd === 'check') {
      available = undefined
      set('checking')
      try {
        const m = await latest()
        if (!newer(m.version, version)) return set('current')
        if (m.assetSet !== assetSet) return set('full')
        available = m
        return set('available')
      } catch {
        return set('checkFailed')
      }
    }
    if (!supported || !available) return info()
    if (cmd === 'download') {
      const release = available
      const ctrl = (controller = new AbortController())
      let staged: Awaited<ReturnType<typeof download>> | undefined
      try {
        set('downloading', 0)
        staged = await download(release, root, ctrl.signal, (n) => set('downloading', n))
        ctrl.signal.throwIfAborted()
        set('preserving')
        await preserveAssets()
        ctrl.signal.throwIfAborted()
        pending = { ...staged, release }
        return set('ready')
      } catch {
        if (staged) await rm(staged.dir, { recursive: true, force: true }).catch(() => {})
        return set(ctrl.signal.aborted ? 'available' : staged ? 'assetsFailed' : 'downloadFailed')
      } finally {
        controller = undefined
      }
    }
    return info()
  }
  async function request(cmd: Parameters<typeof action>[0]) {
    if (cmd !== 'install' || state.stage !== 'ready' || !pending) return action(cmd)
    set('installing')
    const answer = await dialog.showMessageBox(win, {
      type: 'question',
      title: `Update ${app.getName()}`,
      message: `Close ${app.getName()} and open the verified ${pending.release.version} update?`,
      detail:
        'Save any model copies first. ' +
        (machine
          ? 'This updates everyone on this PC. A grown-up may need to approve it.'
          : 'Your projects and settings will stay in your Windows account.'),
      buttons: ['Go back', 'Close and update'],
      cancelId: 0,
      defaultId: 0,
    })
    if (answer.response !== 1 || win.isDestroyed()) return set('ready')
    confirmed = true
    win.close()
    return info()
  }
  async function beforeClose() {
    controller?.abort()
    if (state.stage !== 'installing' || !pending || !confirmed) {
      if (pending) await rm(pending.dir, { recursive: true, force: true }).catch(() => {})
      return true
    }
    confirmed = false
    try {
      await verifyDownload(pending.release, pending.file)
      const { file } = pending
      await new Promise<void>((ok, no) => {
        const child = spawn(file, ['--updated', machine ? '/allusers' : '/currentuser'], {
          shell: false,
          detached: true,
          stdio: 'ignore',
          cwd: path.dirname(file),
        })
        child.once('error', no)
        child.once('spawn', () => {
          child.unref()
          ok()
        })
      })
      return true
    } catch {
      pending = undefined
      set('downloadFailed')
      dialog.showErrorBox(
        'Update stopped',
        'The update could not be verified or opened. The current app is still installed.',
      )
      return false
    }
  }
  return {
    request,
    beforeClose,
    cancelClose: () => {
      confirmed = false
      if (state.stage === 'installing') set('ready')
    },
  }
}

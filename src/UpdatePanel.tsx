import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import type { UpdateInfo } from './contracts'
export function UpdatePanel() {
  const [data, show] = useState<UpdateInfo>()
  useEffect(() => {
    let active = true
    const poll = () =>
      window.studio
        .appUpdate('status')
        .then((s) => {
          if (active) show(s)
        })
        .catch(() => {})
    void poll()
    const t = setInterval(poll, 750)
    return () => {
      active = false
      clearInterval(t)
    }
  }, [])
  if (!data) return null
  const { version, next, stage, bytes, supported, machine, percent } = data
  const go = (cmd: 'check' | 'cancel' | 'download' | 'install') =>
    void window.studio
      .appUpdate(cmd)
      .then(show)
      .catch(() => show({ ...data, stage: 'checkFailed' }))
  const words = {
    idle: 'Check GitHub when you want to. No sign-in needed.',
    checking: 'Checking GitHub…',
    current: 'You’re up to date.',
    available: 'Version ' + next + ' is ready to download (' + Math.ceil((bytes || 0) / 1e6) + ' MB).',
    downloading: 'Downloading the update… ' + percent + '%',
    preserving: 'Keeping your offline lessons and picture maker…',
    ready: 'Update verified. Save your work before you restart.',
    installing: 'Waiting to open the installer…',
    downloadFailed: 'Download stopped. The update did not pass every check. Try again.',
    checkFailed: 'Could not confirm the latest release. Check the connection and try again.',
    assetsFailed: 'I couldn’t keep the offline tools. Check free space or reinstall the full setup.',
    full: 'This release needs the full Windows installer.',
  }[stage]
  const busy = stage === 'downloading' || stage === 'preserving'
  return (
    <section className="updatePanel">
      <strong>Kaleb’s 3D Workbench {version}</strong>
      {supported && (machine ? ' · All users' : ' · Just me')}
      <p role="status" className="hintText">
        {words}
      </p>
      {busy ? (
        <button className="secondary" onClick={() => go('cancel')}>
          Cancel download
        </button>
      ) : stage === 'ready' ? (
        <button className="secondary" onClick={() => go('install')}>
          Restart and install
        </button>
      ) : stage === 'available' && supported ? (
        <button className="secondary" onClick={() => go('download')}>
          <Download />
          Download update
        </button>
      ) : (
        <button
          className="secondary"
          disabled={stage === 'checking' || stage === 'installing'}
          onClick={() => go('check')}
        >
          Check for updates
        </button>
      )}
    </section>
  )
}

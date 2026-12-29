import { createContext, useContext, useState, type ReactNode } from 'react'
import { Check, Copy, Pencil, Plus, Printer as PrinterIcon, Trash2 } from 'lucide-react'
import {
  type Printer,
  type ProfileList,
  checkSize,
  printerSpecs,
  isStock,
  parseProfiles,
  printerKey,
  problem,
  spoolKey,
  stock,
} from './profiles'
import { nozzleAdvice } from './nozzle'
import { NozzleComparison } from './nozzleComparison'
import './printers.css'

function useProfiles() {
  const [list, setList] = useState<ProfileList | null>(() => {
    try {
      return parseProfiles(localStorage.getItem(printerKey))
    } catch {
      return null
    }
  })
  const custom = list?.custom || []
  const printer = custom.find((p) => p.id === list?.current) ?? stock
  function save(next: ProfileList) {
    const raw = JSON.stringify(next)
    const checked = parseProfiles(raw)
    try {
      if (!list) {
        const old = localStorage.getItem(printerKey)
        if (old !== null) localStorage.setItem(printerKey + '.damaged-' + Date.now(), old)
      }
      localStorage.setItem(printerKey, raw)
    } catch {
      throw Error('Could not save your printers. Check free space and try again.')
    }
    setList(checked)
  }
  return { printer, custom, save, damaged: list === null }
}
const Context = createContext<ReturnType<typeof useProfiles> | null>(null)
export function PrinterProvider({ children }: { children: ReactNode }) {
  const state = useProfiles()
  return <Context.Provider value={state}>{children}</Context.Provider>
}
export function usePrinter() {
  const state = useContext(Context)
  if (!state) throw Error('Missing printer list')
  return state
}
export function PrinterFit({ dimensions }: { dimensions: number[] }) {
  const { printer, damaged } = usePrinter()
  const fit = checkSize(printer, dimensions)
  return (
    <div className={'printerFit' + (fit.fits && !damaged ? '' : ' tooBig')} role="status">
      <strong>
        {printer.name} · {printerSpecs(printer)}
      </strong>
      {damaged ? 'Printer profiles need attention. Open Printers before preparing a 3MF.' : fit.message}
    </div>
  )
}

export function Printers() {
  const { printer, custom, save, damaged } = usePrinter()
  const [draft, edit] = useState<Printer>()
  const [remove, confirm] = useState('')
  const [error, fail] = useState('')
  function commit(next: ProfileList) {
    try {
      save(next)
      confirm('')
      edit(undefined)
      fail('')
      return true
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Try again.')
      return false
    }
  }
  function start(source?: Printer, copy = false) {
    confirm('')
    fail('')
    edit(
      source && !copy
        ? source
        : {
            ...(source ?? { ...stock, width: NaN, depth: NaN, height: NaN, slots: 1, slicer: 'other' }),
            id: 'printer-' + crypto.randomUUID(),
            name: source ? source.name.slice(0, 31) + ' copy' : '',
          },
    )
  }
  const updating = draft && custom.some((p) => p.id === draft.id)
  function numberField(key: 'width' | 'depth' | 'height' | 'nozzle' | 'slots', label: string) {
    if (!draft) return null
    return (
      <label>
        {label}
        <input
          type="number"
          step="any"
          inputMode="decimal"
          value={Number.isFinite(draft[key]) ? draft[key] : ''}
          onChange={(e) => edit({ ...draft, [key]: e.target.valueAsNumber })}
        />
      </label>
    )
  }
  if (draft)
    return (
      <form
        className="printers"
        noValidate
        onChange={() => fail('')}
        onSubmit={(e) => {
          e.preventDefault()
          const item = {
            ...draft,
            name: draft.name.trim(),
            depth: draft.shape === 'circle' ? draft.width : draft.depth,
          }
          const issue = problem(
            item,
            custom.filter((p) => p.id !== item.id),
          )
          if (issue) return fail(issue)
          commit({
            current: item.id,
            custom: updating ? custom.map((p) => (p.id === item.id ? item : p)) : [...custom, item],
          })
        }}
      >
        <h2>{updating ? 'Edit printer' : 'Add a printer'}</h2>
        <p>Copy the usable print size from your slicer or printer manual. All sizes are in millimeters.</p>
        <div className="printerFields">
          <label className="wideField">
            Printer name
            <input
              autoFocus
              maxLength={36}
              placeholder="My workshop printer"
              value={draft.name}
              onChange={(e) => edit({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Build plate
            <select
              value={draft.shape}
              onChange={(e) => edit({ ...draft, shape: e.target.value as Printer['shape'] })}
            >
              <option value="rectangle">Rectangle or square</option>
              <option value="circle">Round</option>
            </select>
          </label>
          <label>
            Slicer
            <select
              value={draft.slicer}
              onChange={(e) => edit({ ...draft, slicer: e.target.value as Printer['slicer'] })}
            >
              <option value="other">Other slicer · Save a file</option>
              <option value="flash">Flash Studio</option>
            </select>
          </label>
        </div>
        <div className="printerFields">
          {numberField('width', draft.shape === 'circle' ? 'Diameter (mm)' : 'Width X (mm)')}
          {draft.shape === 'rectangle' && numberField('depth', 'Depth Y (mm)')}
          {numberField('height', 'Height Z (mm)')}
        </div>
        <div className="printerFields">
          {numberField('nozzle', 'Nozzle (mm)')}
          {numberField('slots', 'Spool slots')}
        </div>
        {Number.isFinite(draft.nozzle) && draft.nozzle >= 0.1 && draft.nozzle <= 2 && (
          <p>{nozzleAdvice(draft.nozzle)}</p>
        )}
        <p>
          Custom printers use a portable 3MF. Pick the real machine, nozzle and filament in your slicer.
          Saving selects this printer.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="printerButtons">
          <button
            type="button"
            className="secondary"
            onClick={() => {
              edit(undefined)
              fail('')
            }}
          >
            Cancel
          </button>
          <button className="primary" type="submit">
            <Check /> Save printer
          </button>
        </div>
      </form>
    )
  return (
    <section className="printers">
      <div className="printerHeading">
        <h2>My printers</h2>
        {!damaged && (
          <button className="primary" onClick={() => start()}>
            <Plus /> Add printer
          </button>
        )}
      </div>
      {damaged ? (
        <>
          <p role="alert">
            Your printer list could not be read. Restore the AD5X to start again. We’ll keep a backup of the
            old list.
          </p>
          <button className="secondary" onClick={() => commit({ current: stock.id, custom: [] })}>
            Restore AD5X
          </button>
        </>
      ) : (
        <>
          <p>
            Choose a printer to change the plate, spool notes and print guide. Your design stays the same.
          </p>
          {[stock, ...custom].map((p) => (
            <div className={'printerRow' + (printer.id === p.id ? ' active' : '')} key={p.id}>
              <button
                className="choosePrinter"
                aria-pressed={printer.id === p.id}
                onClick={() => commit({ current: p.id, custom })}
              >
                <PrinterIcon />
                <span>
                  <b>{p.name}</b>
                  <small>{printerSpecs(p)}</small>
                  <small>
                    {isStock(p)
                      ? 'Built in · Flash Studio with IFS'
                      : p.slicer === 'flash'
                        ? 'Flash Studio · Portable 3MF'
                        : 'Other slicer · Portable 3MF'}
                  </small>
                </span>
                {printer.id === p.id && <Check />}
              </button>
              {remove === p.id ? (
                <div className="printerDelete">
                  <span>Remove this printer and its spool notes? Models stay saved.</span>
                  <button onClick={() => confirm('')}>Keep</button>
                  <button
                    onClick={() => {
                      if (
                        commit({
                          current: p.id === printer.id ? stock.id : printer.id,
                          custom: custom.filter((o) => o.id !== p.id),
                        })
                      ) {
                        try {
                          localStorage.removeItem(spoolKey(p))
                        } catch {
                          fail('The old spool notes could not be removed.')
                        }
                      }
                    }}
                  >
                    Remove printer
                  </button>
                </div>
              ) : (
                <div className="printerTools">
                  <button title={'Copy ' + p.name} onClick={() => start(p, true)}>
                    <Copy /> Copy
                  </button>
                  {!isStock(p) && (
                    <>
                      <button title={'Edit ' + p.name} onClick={() => start(p)}>
                        <Pencil /> Edit
                      </button>
                      <button
                        title={'Delete ' + p.name}
                        aria-label={'Delete ' + p.name}
                        onClick={() => confirm(p.id)}
                      >
                        <Trash2 />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
          <NozzleComparison nozzle={printer.nozzle} />
          <p>
            Changed the nozzle on your AD5X? Use <strong>Copy</strong> beside AD5X. Give the copy a name such
            as “AD5X 0.6 mm,” enter the installed size, then save and select the same nozzle in Flash Studio.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

import { useLayoutEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Search, Sparkles } from 'lucide-react'
import type { MeshEdit } from '../remix/types'
import { adjustment, arena, changedFit, preview, samples, type Sample } from './library'
import './samples.css'

export function Samples({
  pick,
  back,
  current,
}: {
  current?: Sample
  pick: (s: Sample) => void
  back: () => void
}) {
  useLayoutEffect(() => {
    if (current)
      document.querySelector('[data-piece="' + current.id + '"]')?.scrollIntoView({ block: 'nearest' })
  }, [current])
  const [field, setField] = useState(current ? arena(current) : false),
    [query, search] = useState(''),
    [group, setGroup] = useState('')
  const candidates = samples.filter((s) => arena(s) === field)
  const order = ['Mythology Rings', 'Character and Mythology', 'Contour Snap V1', 'Modular Burst V1']
  const groups = [...new Set(candidates.map((s) => s.family))].sort(
    (a, b) => (order.indexOf(a) + 1 || 100) - (order.indexOf(b) + 1 || 100),
  )
  const results = candidates.filter(
    (s) =>
      (!group || s.family === group) &&
      [s.name, s.family, s.material, s.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="samplePage">
      <button className="rxBack" onClick={back}>
        <ArrowLeft /> Open a file
      </button>
      <h2>Tops &amp; arena</h2>
      <p>Pick one piece to customize. Save your own copy and keep the original ready for next time.</p>
      <div className="sampleTools">
        {['Spinning tops', 'KJ arena'].map((name, i) => (
          <button
            key={name}
            aria-pressed={field === !!i}
            onClick={() => {
              setField(!!i)
              setGroup('')
              search('')
            }}
          >
            {name}
          </button>
        ))}
        <label>
          <Search size={17} />
          <input
            type="search"
            aria-label="Search samples"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder={field ? 'Find a wall or dock' : 'Find a ring or part'}
          />
        </label>
        <select value={group} aria-label="Design family" onChange={(e) => setGroup(e.target.value)}>
          <option value="">All families</option>
          {groups.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      <details className="howBuild" key={String(field)}>
        <summary>{field ? 'How to build the 12-inch arena' : 'How to build a matching top'}</summary>
        {field ? (
          <ol>
            <li>Make one center bowl. Add six plain floor tiles or build the mech version.</li>
            <li>
              For four mechs, go around the bowl twice in this order — right dock, plain tile, left dock.
              Slide one mech into each dock from outside.
            </li>
            <li>
              Join any six walls. Set each wall joint halfway between two floor joints. Use the same wall
              height throughout.
            </li>
            <li>Use this 204 mm bowl with these tiles. Check the seams by hand before trying a slow spin.</li>
          </ol>
        ) : (
          <ol>
            <li>
              Try Modular Burst V1 first. Choose the hand-spin hub, captive ring, right-hand collar and one V1
              tip.
            </li>
            <li>
              For later generations, check each part’s note. Match the ring, base or core and fittings. Keep
              right-hand and left-hand threads separate.
            </li>
            <li>
              Print one part at a time. Keep the joints at their original size. With an adult, check the fit
              without forcing it and test by hand inside the arena.
            </li>
          </ol>
        )}
        <BuildList field={field} />
      </details>
      <div className="sampleResults" key={field + group + query}>
        {results.length === 0 ? (
          <p>No matches. Try another word or select All families.</p>
        ) : (
          groups.map((g) => {
            const pieces = results.filter((s) => s.family === g)
            return pieces.length ? (
              <section key={g}>
                <h3>{g}</h3>
                <div className="sampleCards">
                  {pieces.map((item) => (
                    <button key={item.id} data-piece={item.id} onClick={() => pick(item)}>
                      <img src={preview(item)} alt="" loading="lazy" />
                      <strong>{item.name}</strong>
                      <small>
                        {item.material} · {Math.max(...item.dimensions)} mm {adjustment(item) && ' · Tune'}
                      </small>
                    </button>
                  ))}
                </div>
              </section>
            ) : null
          })
        )}
      </div>
    </section>
  )
}
export function Tuning({
  item,
  draft,
  original,
  change,
  ask,
}: {
  item: Sample
  draft: MeshEdit
  original: number[]
  change: (delta: Partial<MeshEdit>) => void
  ask: (brief: string) => void
}) {
  const mode = adjustment(item)
  return (
    <div className="tuning">
      <strong>
        {item.family} · {item.material}
      </strong>
      <p>{item.note}</p>
      {mode && (
        <>
          <label>
            {mode.label}{' '}
            <b>
              {(draft.tune || 0) > 0 ? '+' : ''}
              {draft.tune || 0}%
            </b>
            <input
              type="range"
              aria-label={mode.label}
              min={mode.min}
              max={mode.max}
              step="1"
              value={draft.tune || 0}
              onChange={(e) => change({ tune: Number(e.target.value) })}
            />
          </label>
          <p>{mode.hint}</p>
        </>
      )}
      <div className="sampleSwatches">
        {['#1988C8', '#8F58D4', '#E75341', '#EE9B31', '#0C9E85', '#374562'].map((color, i) => (
          <button
            key={color}
            aria-label={'Try ' + ['blue', 'purple', 'red', 'orange', 'teal', 'graphite'][i]}
            style={{ background: color }}
            onClick={() => change({ colors: [color] })}
          />
        ))}
      </div>
      {changedFit(draft, original) && (
        <p className="fitNote">
          This change could affect how the parts fit. Check the joints before printing.
        </p>
      )}
      <button
        className="rxBack"
        onClick={() =>
          ask(
            'Look at my ' +
              item.name +
              ' from six sides. Suggest one improvement for ' +
              (arena(item)
                ? 'the arena. Keep the joints and the playing surface unchanged.'
                : 'a balanced hand spin. Keep the center and the connecting parts unchanged.') +
              ' Explain an easy way to test it.',
          )
        }
      >
        <Sparkles /> Plan an improvement <ArrowRight />
      </button>
    </div>
  )
}

function BuildList({ field }: { field: boolean }) {
  const [mechs, withMechs] = useState(() => {
    try {
      return localStorage.getItem('kaleb3d.checklist.mechs') === 'yes'
    } catch {
      return false
    }
  })
  const parts: [string, number][] = field
    ? [
        ['Bowl', 1],
        ['Plain tiles', mechs ? 2 : 6],
        ['Walls', 6],
        ...(mechs
          ? ([
              ['Left docks', 2],
              ['Right docks', 2],
              ['Mechs', 4],
            ] as [string, number][])
          : []),
      ]
    : [
        ['Hub', 1],
        ['Captive ring', 1],
        ['Right-hand collar', 1],
        ['One tip', 1],
      ]
  const key = 'kaleb3d.checklist.' + (field ? 'arena' : 'burst-v1')
  const [made, setMade] = useState<Record<string, number>>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}')
      return data && typeof data === 'object' ? data : {}
    } catch {
      return {}
    }
  })
  const [warning, warn] = useState(false)
  return (
    <div className="buildList">
      <b>{field ? 'Arena pieces' : 'Modular Burst V1 pieces'}</b>
      {field && (
        <label>
          <input
            type="checkbox"
            checked={mechs}
            onChange={(e) => {
              withMechs(e.target.checked)
              try {
                localStorage.setItem('kaleb3d.checklist.mechs', e.target.checked ? 'yes' : 'no')
              } catch {
                warn(true)
              }
            }}
          />{' '}
          With four mechs
        </label>
      )}
      <div>
        {parts.map(([name, n]) => {
          const count = Number.isInteger(made[name]) ? Math.max(0, Math.min(n, made[name])) : 0
          return (
            <button
              key={name}
              title="Tap to count pieces. Tap a full counter to start over."
              aria-pressed={count === n}
              onClick={() => {
                const next = { ...made, [name]: (count + 1) % (n + 1) }
                setMade(next)
                try {
                  localStorage.setItem(key, JSON.stringify(next))
                  warn(false)
                } catch {
                  warn(true)
                }
              }}
            >
              {name} {count}/{n}
            </button>
          )
        })}
      </div>
      <small>
        {warning
          ? 'Couldn’t save your count on this PC.'
          : 'Tap to count what you’ve made. Tap a full counter to start it over.'}
      </small>
    </div>
  )
}

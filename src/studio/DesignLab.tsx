import { useEffect, useMemo, useState } from 'react'
import { Boxes, ChevronRight, Layers, LoaderCircle, Lightbulb } from 'lucide-react'
import type { Model } from '../geometry'
import { Viewer } from '../Viewer'
import { concept } from '../concept'
import { designs, challenges } from './designs'
import { previewModel } from './build'
import './studio.css'

export function DesignLab({ choose }: { choose: (model: Model, edit: boolean) => void }) {
  const [selected, setSelected] = useState(0)
  const d = designs[selected]
  const [built, setBuilt] = useState<Model>()
  const [error, setError] = useState('')
  const icons = useMemo(
    () =>
      designs.map((design) => {
        try {
          return concept(design, 150)
        } catch {
          return undefined
        }
      }),
    [],
  )
  useEffect(() => {
    const controller = new AbortController()
    previewModel(d, controller.signal)
      .then((model) => {
        if (!controller.signal.aborted) setBuilt(model)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(String(e.message).slice(0, 260))
      })
    return () => controller.abort()
  }, [d])
  return (
    <section className="designLab">
      <h2>
        <Boxes />
        Design lab
      </h2>
      <div className="labLayout">
        <div className="labExamples">
          <h3>Make it your own</h3>
          {designs.map((design, i) => (
            <div key={design.name}>
              {i === 3 && <h3>Start with a shape</h3>}
              <button
                aria-pressed={selected === i}
                aria-label={design.name}
                onClick={() => {
                  if (selected !== i) {
                    setBuilt(undefined)
                    setError('')
                    setSelected(i)
                  }
                }}
              >
                <span className={'exampleIcon icon' + i}>
                  {icons[i] ? <img alt="" src={icons[i]} /> : <Boxes />}
                </span>
                <span>
                  {design.name}
                  <small>
                    {design.sculpt!.forms.length === 1
                      ? 'One shape'
                      : design.sculpt!.forms.length + ' editable shapes'}
                  </small>
                </span>
                <ChevronRight />
              </button>
            </div>
          ))}
        </div>
        <div className="labFocus">
          <div className="labPreview">
            {built ? (
              <Viewer model={built} inspect />
            ) : error ? (
              <div role="alert">{error}</div>
            ) : (
              <div className="busy">
                <LoaderCircle className="spin" /> Building the solid…
              </div>
            )}
            <div className="labPalette">
              {d.sculpt!.palette.map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </div>
          </div>
          <div className="labSummary">
            <div>
              <h3>{d.name}</h3>
              <strong>{d.size} mm</strong>
            </div>
            <p>
              <Lightbulb />
              {challenges[selected]}
            </p>
          </div>
          <div className="labActions">
            <button className="secondary" disabled={!built} onClick={() => built && choose(built, false)}>
              Use model
            </button>
            <button className="primary" disabled={!built} onClick={() => built && choose(built, true)}>
              <Layers />
              Edit parts
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

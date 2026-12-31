import { useEffect, useState } from 'react'
import type { SculptForm } from '../contracts'
import './precision.css'

type Value = string | number
type Props = {
  dirty: (changed: boolean) => void
  form: SculptForm
  joint?: number
  commit: (form: SculptForm) => void
}

export function FormPrecision({ dirty, form, joint, commit }: Props) {
  const [label, setLabel] = useState(form.label)
  const [values, setValues] = useState<Record<string, string>>({})
  useEffect(() => {
    dirty(label !== form.label || Object.keys(values).length > 0)
  }, [label, values, form.label, dirty])
  const fields: { key: string; label: string; value: Value; unit?: string }[] = []
  const add = (key: string, title: string, value: Value, unit = 'mm') =>
    fields.push({ key, label: title, value, unit })
  if (form.shape === 'tube' && joint !== undefined && form.path[joint]) {
    const p = form.path[joint]
    add('x', 'X', p[0])
    add('y', 'Y', p[1])
    add('z', 'Z', p[2])
    add('radius', 'Radius', p[3])
  } else if (form.shape === 'loft' && joint !== undefined && form.sections[joint]) {
    const p = form.sections[joint]
    add('z', 'Height', p[0])
    add('x', 'Center X', p[1])
    add('y', 'Center Y', p[2])
    add('rx', 'Radius X', p[3])
    add('ry', 'Radius Y', p[4])
  } else if ('center' in form) {
    add('x', 'Position X', form.center[0])
    add('y', 'Position Y', form.center[1])
    add('z', 'Position Z', form.center[2])
    add('width', 'Width', form.size[0])
    add('depth', 'Depth', form.size[1])
    add('height', 'Height', form.size[2])
    if (form.shape === 'box') add('radius', 'Corner radius', form.round ?? 0)
    const r = form.rotation ?? [0, 0, 0]
    add('rx', 'Rotate X', r[0], '°')
    add('ry', 'Rotate Y', r[1], '°')
    add('rz', 'Rotate Z', r[2], '°')
  }
  const current = (key: string, value: Value) => values[key] ?? String(value)
  const keep = () => {
    const number = (key: string, fallback: number) =>
      values[key] === undefined ? fallback : values[key].trim() === '' ? NaN : Number(values[key])
    let result: SculptForm = { ...structuredClone(form), label: label.trim() } as SculptForm
    if (form.shape === 'tube' && joint !== undefined) {
      const path = form.path.map((p) => [...p] as [number, number, number, number])
      const p = path[joint]
      path[joint] = [number('x', p[0]), number('y', p[1]), number('z', p[2]), number('radius', p[3])]
      result = { ...form, label: label.trim(), path }
    } else if (form.shape === 'loft' && joint !== undefined) {
      const sections = form.sections.map((p) => [...p] as [number, number, number, number, number])
      const p = sections[joint]
      sections[joint] = [
        number('z', p[0]),
        number('x', p[1]),
        number('y', p[2]),
        number('rx', p[3]),
        number('ry', p[4]),
      ]
      result = { ...form, label: label.trim(), sections }
    } else if ('center' in form) {
      result = {
        ...form,
        label: label.trim(),
        center: [number('x', form.center[0]), number('y', form.center[1]), number('z', form.center[2])],
        size: [number('width', form.size[0]), number('depth', form.size[1]), number('height', form.size[2])],
        ...(form.shape === 'box' ? { round: number('radius', form.round ?? 0) } : {}),
        rotation: [
          number('rx', form.rotation?.[0] ?? 0),
          number('ry', form.rotation?.[1] ?? 0),
          number('rz', form.rotation?.[2] ?? 0),
        ],
      } as SculptForm
    }
    commit(result)
  }
  return (
    <section className="precisionCard" aria-label="Precise part controls">
      <h3>Precise controls</h3>
      <label className="precisionName">
        Part name
        <input maxLength={48} value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      {fields.length > 0 ? (
        <div className="precisionGrid">
          {fields.map((f) => (
            <label key={f.key}>
              {f.label}
              <span className="precisionInput">
                <input
                  aria-label={f.label}
                  inputMode="decimal"
                  value={current(f.key, f.value)}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
                <small>{f.unit}</small>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="hintText">Choose a bend or ring above to edit its exact position and radius.</p>
      )}
      <button className="secondary precisionKeep" onClick={keep}>
        Preview these exact values
      </button>
    </section>
  )
}

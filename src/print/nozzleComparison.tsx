import { nozzleAdvice, nozzleOptions } from './nozzle'

export function NozzleComparison({ nozzle }: { nozzle: number }) {
  return (
    <details className="nozzleComparison">
      <summary>Compare nozzle sizes</summary>
      <p>
        These starting points help you plan. Check the matching slicer preset and preview before printing.
      </p>
      <dl>
        {nozzleOptions.map(({ diameter, use }) => (
          <div key={diameter} className={diameter === nozzle ? 'current' : undefined}>
            <dt>
              <strong>{diameter} mm</strong> · {use}
              {diameter === nozzle && <small>Selected profile</small>}
            </dt>
            <dd>{nozzleAdvice(diameter)}</dd>
          </div>
        ))}
      </dl>
      <p>
        For the AD5X, Flashforge lists 0.25, 0.4, 0.6 and 0.8 mm. Use 0.25 mm for fine AD5X prints. Ask an
        adult to help if you need to swap a nozzle.
      </p>
    </details>
  )
}

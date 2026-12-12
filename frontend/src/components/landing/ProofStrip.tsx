import { towerCounts } from './tower/towerCells'

export function ProofStrip() {
  const counts = towerCounts()
  const figures = [
    ['Units Booked', counts.total],
    ['SPA Signed', counts.signed],
    ['Named Blockers', counts.bank + counts.watch + counts.risk]
  ] as const
  return (
    <section data-proof className="mx-4 rounded-v2-xl bg-v2-card-ink px-4 py-16 text-v2-card-paper shadow-v2-shell">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 text-center sm:grid-cols-3">
        {figures.map(([label, value]) => (
          <div key={label} className="grid gap-2">
            <span
              data-proof-figure={value}
              className="text-[clamp(2.5rem,1rem+5vw,4.5rem)] leading-none tracking-[-0.04em] tabular-nums"
            >
              {value}
            </span>
            <span className="text-sm leading-5 font-medium">{label}</span>
          </div>
        ))}
      </div>
      <p className="sr-only">Illustrative figures for an example tower.</p>
    </section>
  )
}

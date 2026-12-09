import type { ReactNode } from 'react'

export function ChartBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

type Bar = { label: string; value: number; display?: string }

function barLabel(title: string, rows: Bar[]) {
  return `${title}: ${rows.map(({ label, value, display }) => `${label} ${display ?? value.toFixed(1)}`).join(', ')}`
}

export function VerticalBars({ title, rows }: { title: string; rows: Bar[] }) {
  const largest = Math.max(1, ...rows.map((row) => row.value))

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(title, rows)} className="flex gap-2 text-xs tabular-nums">
        {rows.map(({ label, value, display }) => (
          <div key={label} className="min-w-0 flex-1 text-center">
            <div className="flex h-32 flex-col justify-end gap-0.5">
              <span>{display ?? value.toFixed(1)}</span>
              <span
                className="min-h-0.5 rounded-t-sm bg-foreground"
                style={{ height: `${(value / largest) * 112}px` }}
              />
            </div>
            <span className="mt-1 block text-muted-foreground">{label}</span>
          </div>
        ))}
      </div>
    </ChartBlock>
  )
}

export function BarTrack({ share }: { share: number }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className="block h-full rounded-full bg-foreground" style={{ width: `${share * 100}%` }} />
    </span>
  )
}

export function HorizontalBars({ title, rows }: { title: string; rows: Bar[] }) {
  const largest = Math.max(0, ...rows.map((row) => row.value))

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(title, rows)} className="space-y-2.5">
        {rows.map(({ label, value, display }) => (
          <div key={label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-[13px] leading-4">
              <span>{label}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{display ?? value.toFixed(1)}</span>
            </div>
            <BarTrack share={largest ? value / largest : 0} />
          </div>
        ))}
      </div>
    </ChartBlock>
  )
}

export function ValueRows({ title, rows }: { title: string; rows: { label: string; value: string | number }[] }) {
  return (
    <ChartBlock title={title}>
      <dl
        className="space-y-2.5"
        role="img"
        aria-label={`${title}: ${rows.map(({ label, value }) => `${label} ${value}`).join(', ')}`}
      >
        {rows.map(({ label, value }) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold text-foreground tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </ChartBlock>
  )
}

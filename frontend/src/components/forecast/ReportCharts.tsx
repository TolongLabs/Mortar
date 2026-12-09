import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function ChartBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

type Bar = { label: string; value: number; display?: string }

const FILLS = {
  foreground: 'bg-foreground',
  info: 'bg-status-info',
  warning: 'bg-status-warning',
  positive: 'bg-status-positive',
  danger: 'bg-status-danger',
  muted: 'bg-muted-foreground'
} as const

type Fill = keyof typeof FILLS
type Segment = { label: string; fill: Fill }

function barLabel(title: string, rows: Bar[]) {
  return `${title}: ${rows.map(({ label, value, display }) => `${label} ${display ?? value.toFixed(1)}`).join(', ')}`
}

export function VerticalBars({ title, label = title, rows }: { title: string; label?: string; rows: Bar[] }) {
  const largest = Math.max(1, ...rows.map((row) => row.value))

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(label, rows)} className="flex gap-2 text-xs tabular-nums">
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

export function BarTrack({ share, fill = 'foreground' }: { share: number; fill?: Fill }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className={cn('block h-full rounded-full', FILLS[fill])} style={{ width: `${share * 100}%` }} />
    </span>
  )
}

export function HorizontalBars({
  title,
  rows,
  fill,
  scale = Math.max(0, ...rows.map((row) => row.value))
}: {
  title: string
  rows: Bar[]
  fill?: Fill
  scale?: number
}) {
  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(title, rows)} className="space-y-2.5">
        {rows.map(({ label, value, display }) => (
          <div key={label} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-[13px] leading-4">
              <span>{label}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{display ?? value.toFixed(1)}</span>
            </div>
            <BarTrack share={scale ? value / scale : 0} fill={fill} />
          </div>
        ))}
      </div>
    </ChartBlock>
  )
}

function ChartLegend({
  segments,
  inline = false
}: {
  segments: readonly (Segment & { value?: number })[]
  inline?: boolean
}) {
  return (
    <ul
      className={cn(
        'text-[13px] leading-4',
        inline ? 'flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground' : 'space-y-1'
      )}
    >
      {segments.map(({ label, fill, value }) => (
        <li key={label} className="flex items-center gap-2">
          <span className={cn('size-2.5 shrink-0 rounded-sm', FILLS[fill])} />
          {label}
          {value === undefined ? null : (
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">{value}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

export function StackedBar({ title, segments }: { title: string; segments: (Segment & { value: number })[] }) {
  const total = segments.reduce((sum, { value }) => sum + value, 0)

  return (
    <ChartBlock title={title}>
      <div
        role="img"
        aria-label={barLabel(
          title,
          segments.map((segment) => ({ ...segment, display: String(segment.value) }))
        )}
        className="space-y-2.5"
      >
        <div className="flex h-2 overflow-hidden rounded-sm bg-muted">
          {segments
            .filter(({ value }) => value > 0)
            .map(({ label, fill, value }) => (
              <span
                key={label}
                className={cn('border-r border-card last:border-r-0', FILLS[fill])}
                style={{ width: `${(value / total) * 100}%` }}
              />
            ))}
        </div>
        <ChartLegend segments={segments} />
      </div>
    </ChartBlock>
  )
}

export function StackedVerticalBars({
  title,
  segments,
  rows
}: {
  title: string
  segments: readonly [Segment, Segment]
  rows: { label: string; values: [number, number] }[]
}) {
  const largest = Math.max(1, ...rows.map(({ values: [lower, upper] }) => lower + upper))
  const description = rows
    .map(
      ({ label, values: [lower, upper] }) =>
        `${label} ${lower + upper}, ${lower} ${segments[0].label}, ${upper} ${segments[1].label}`
    )
    .join('. ')

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={`${title}: ${description}`} className="space-y-3">
        <div className="flex gap-2 text-xs tabular-nums">
          {rows.map(({ label, values: [lower, upper] }) => (
            <div key={label} className="min-w-0 flex-1 text-center">
              <div className="flex h-32 flex-col justify-end gap-0.5">
                <span>{lower + upper}</span>
                <div className="flex min-h-0.5 flex-col-reverse overflow-hidden rounded-t-sm bg-muted">
                  <span className={FILLS[segments[0].fill]} style={{ height: `${(lower / largest) * 112}px` }} />
                  <span className={FILLS[segments[1].fill]} style={{ height: `${(upper / largest) * 112}px` }} />
                </div>
              </div>
              <span className="mt-1 block text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
        <ChartLegend segments={segments} inline />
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

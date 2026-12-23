import type { ReactNode } from 'react'
import { ChartTip } from '@/components/v2/ChartTip'
import { cn } from '@/lib/utils'

export function ChartBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[12px] font-medium leading-4 text-v2-text-muted uppercase">{title}</h3>
      {children}
    </section>
  )
}

type Bar = { label: string; value: number; display?: string }

const FILLS = {
  foreground: 'bg-v2-data-lavender',
  ours: 'bg-v2-data-coral',
  info: 'bg-v2-data-blue',
  warning: 'bg-v2-warning-fg',
  positive: 'bg-v2-positive-fg',
  danger: 'bg-v2-danger-fg',
  muted: 'bg-v2-text-muted'
} as const

type Fill = keyof typeof FILLS
type Segment = { label: string; fill: Fill }

function barItemLabel({ label, value, display }: Bar) {
  return `${label} ${display ?? value.toFixed(1)}`
}

function barLabel(title: string, rows: Bar[]) {
  return `${title}: ${rows.map(barItemLabel).join(', ')}`
}

export function VerticalBars({
  title,
  label = title,
  rows,
  compact = false
}: {
  title: string
  label?: string
  rows: Bar[]
  compact?: boolean
}) {
  const largest = Math.max(1, ...rows.map((row) => row.value))

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(label, rows)} className="flex gap-2 text-xs tabular-nums *:min-w-0 *:flex-1">
        {rows.map(({ label, value, display }) => (
          <ChartTip key={label} tip={barItemLabel({ label, value, display })}>
            <div className="text-center">
              <div className={cn('flex flex-col justify-end gap-0.5', compact ? 'h-20' : 'h-32')}>
                <span>{display ?? value.toFixed(1)}</span>
                <span
                  className="min-h-0.5 rounded-t-v2-xs bg-v2-data-lavender"
                  style={{ height: `${(value / largest) * (compact ? 64 : 112)}px` }}
                />
              </div>
              <span className="mt-1 block text-v2-text-muted">{label}</span>
            </div>
          </ChartTip>
        ))}
      </div>
    </ChartBlock>
  )
}

export function BarTrack({ share, fill = 'foreground' }: { share: number; fill?: Fill }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-v2-surface-muted">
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
              <span className="shrink-0 text-xs text-v2-text-muted tabular-nums">{display ?? value.toFixed(1)}</span>
            </div>
            <ChartTip tip={barItemLabel({ label, value, display })}>
              <BarTrack share={scale ? value / scale : 0} fill={fill} />
            </ChartTip>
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
        inline ? 'flex flex-wrap gap-x-4 gap-y-1 text-v2-text-muted' : 'space-y-1'
      )}
    >
      {segments.map(({ label, fill, value }) => (
        <li key={label} className="flex items-center gap-2">
          <span className={cn('size-2.5 shrink-0 rounded-v2-xs', FILLS[fill])} />
          {label}
          {value === undefined ? null : (
            <span className="ml-auto text-xs text-v2-text-muted tabular-nums">{value}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

export function StackedBar({ title, segments }: { title: string; segments: (Segment & { value: number })[] }) {
  const total = segments.reduce((sum, { value }) => sum + value, 0)
  const bars = segments.map((segment) => ({ ...segment, display: String(segment.value) }))

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={barLabel(title, bars)} className="space-y-2.5">
        <div className="flex h-2 overflow-hidden rounded-v2-xs bg-v2-surface-muted">
          {bars
            .filter(({ value }) => value > 0)
            .map((bar) => (
              <div
                key={bar.label}
                className="grid border-r border-v2-surface last:border-r-0 *:grid"
                style={{ width: `${(bar.value / total) * 100}%` }}
              >
                <ChartTip tip={barItemLabel(bar)}>
                  <span className={FILLS[bar.fill]} />
                </ChartTip>
              </div>
            ))}
        </div>
        <ChartLegend segments={segments} />
      </div>
    </ChartBlock>
  )
}

function stackedItemLabel(value: number, label: string) {
  return `${value} ${label}`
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
        `${label} ${lower + upper}, ${stackedItemLabel(lower, segments[0].label)}, ${stackedItemLabel(upper, segments[1].label)}`
    )
    .join('. ')

  return (
    <ChartBlock title={title}>
      <div role="img" aria-label={`${title}: ${description}`} className="space-y-3">
        <div className="flex gap-2 text-xs tabular-nums">
          {rows.map(({ label, values }) => (
            <div key={label} className="min-w-0 flex-1 text-center">
              <div className="flex h-32 flex-col justify-end gap-0.5">
                <span>{values[0] + values[1]}</span>
                <div className="flex min-h-0.5 flex-col-reverse overflow-hidden rounded-t-v2-xs bg-v2-surface-muted">
                  {segments.map(({ label, fill }, index) => (
                    <div key={label} className="grid *:grid" style={{ height: `${(values[index] / largest) * 112}px` }}>
                      <ChartTip tip={stackedItemLabel(values[index], label)}>
                        <span className={FILLS[fill]} />
                      </ChartTip>
                    </div>
                  ))}
                </div>
              </div>
              <span className="mt-1 block text-v2-text-muted">{label}</span>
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
            <dt className="text-[13px] text-v2-text-muted">{label}</dt>
            <dd className="text-sm font-normal text-v2-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </ChartBlock>
  )
}

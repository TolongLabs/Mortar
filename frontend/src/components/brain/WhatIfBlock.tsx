/** The past pace carried on beside the same months at another pace, with a slider for the change. */
import { useRef, useState } from 'react'
import {
  changePace,
  monthName,
  projectionCount,
  projectionFigure,
  WHAT_IF_LIMITS,
  type ProjectionMeasure
} from '@mortar/core'
import { ChartBlock } from '@/components/forecast/ReportCharts'
import { TitledFold } from '@/components/settings/parts'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { WhatIfBlock as WhatIfBlockData } from '@/lib/api'
import { BlockFooter, BlockFrame } from './DrawingBlock'

const STEP = 5

const TITLES: Record<ProjectionMeasure, string> = {
  spa_signings: 'SPA Signings A Month',
  new_bookings: 'New Bookings A Month',
  booking_value: 'New Bookings A Month, RM Million'
}

/** What changes, and how it is said to go down and up. */
const SUBJECTS: Record<ProjectionMeasure, [string, string, string]> = {
  spa_signings: ['signings', 'slow down', 'speed up'],
  new_bookings: ['new bookings', 'slow down', 'speed up'],
  booking_value: ['booking value', 'falls', 'rises']
}

/** The headline at one change of pace. */
function sentence({ measure, months, total }: WhatIfBlockData, percent: number): string {
  const changed = changePace({ measure, months }, percent).total.expected
  const first = monthName(months[0]!.month)
  const span = months.length === 1 ? `in ${first}` : `from ${first} to ${monthName(months[months.length - 1]!.month)}`
  const about = `about ${projectionCount(measure, changed)} ${span}`
  if (percent === 0) return `At the past pace, ${about}.`
  const [subject, down, up] = SUBJECTS[measure]
  const gap = Math.abs(changed - total.expected)
  const money = measure === 'booking_value'
  const against =
    gap === 0
      ? 'the same as'
      : `${money ? projectionFigure(measure, gap) : gap} ${changed > total.expected ? 'more' : money ? 'less' : 'fewer'} than`
  return `If ${subject} ${percent < 0 ? down : up} by ${Math.abs(percent)}%, ${about}, ${against} at the past pace.`
}

const shown = (percent: number) =>
  percent === 0 ? 'Past Pace' : `${Math.abs(percent)}% ${percent < 0 ? 'Slower' : 'Faster'}`
const spoken = (percent: number) =>
  percent === 0 ? 'Past pace' : `${Math.abs(percent)} percent ${percent < 0 ? 'slower' : 'faster'}`

export const heardWhatIf = (block: WhatIfBlockData): string => sentence(block, block.change)

export function WhatIfBlock({ block, onNavigate }: { block: WhatIfBlockData; onNavigate?: () => void }) {
  const [change, setChange] = useState(block.change)
  const thumb = useRef<HTMLSpanElement>(null)
  const { measure, months, basis } = block
  const changed = changePace(block, change).months
  const money = measure === 'booking_value'
  /** A phone has no room for `RM` on every figure, so the headings give the unit. */
  const short = (value: number) => (money ? (value / 1_000_000).toFixed(1) : String(value))
  const top = Math.max(1, ...months.map((m) => m.expected), ...changed.map((m) => m.expected))
  /** Clipped, not resized, so a bar keeps its round end while it moves. */
  const bar = (value: number) => ({ clipPath: `inset(0 ${100 - (value / top) * 100}% 0 0 round 9999px)` })
  const BAR = 'block h-1.5 motion-safe:transition-[clip-path] duration-[var(--motion-fast)] ease-[var(--ease-out)]'

  return (
    <BlockFrame kind="what_if" label="What If">
      <p
        aria-live="polite"
        className="text-[15px] leading-[22px] tracking-[-0.01em] text-pretty sm:text-[17px] sm:leading-6"
      >
        {sentence(block, change)}
      </p>
      <div className="space-y-1">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 text-[13px] leading-[18px]">
          <p>
            <span className="text-v2-text-muted">Change In Pace</span>{' '}
            <span className="ml-1 font-medium tabular-nums">{shown(change)}</span>
          </p>
          {change !== block.change && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setChange(block.change)
                // The button goes away, so focus would be lost with it.
                thumb.current?.focus()
              }}
            >
              Reset
            </Button>
          )}
        </div>
        <Slider
          min={WHAT_IF_LIMITS.least}
          max={WHAT_IF_LIMITS.most}
          step={STEP}
          value={[change]}
          onValueChange={([next]) => setChange(next!)}
          // The thumb's edge, not its middle, stops at the end of the track.
          className="px-0.5"
          thumbProps={{ ref: thumb, 'aria-label': 'Change In Pace', 'aria-valuetext': spoken(change) }}
        />
      </div>
      <ChartBlock title={TITLES[measure]}>
        <ul className="space-y-2 tabular-nums">
          {months.map((m, i) => (
            <li key={m.month} className="flex items-center gap-2 text-[12px] leading-4">
              <span className="w-[58px] shrink-0 whitespace-nowrap text-v2-text-muted">{monthName(m.month)}</span>
              <span aria-hidden="true" className="min-w-0 flex-1 space-y-1">
                <span className={`${BAR} bg-v2-data-lavender`} style={bar(m.expected)} />
                <span className={`${BAR} bg-v2-data-coral`} style={bar(changed[i]!.expected)} />
              </span>
              <span className="min-w-8 shrink-0 text-right leading-[14px]">
                <span className="block text-v2-text-muted">
                  <span className="sr-only">Past pace </span>
                  {short(m.expected)}
                </span>
                <span className="block font-medium">
                  <span className="sr-only">, changed pace </span>
                  {short(changed[i]!.expected)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-4 text-v2-text-secondary">
          {[
            ['Past Pace', 'bg-v2-data-lavender'],
            ['Changed Pace', 'bg-v2-data-coral']
          ].map(([label, fill]) => (
            <li key={label} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-2.5 rounded-v2-xs ${fill}`} />
              {label}
            </li>
          ))}
        </ul>
      </ChartBlock>
      <TitledFold title="Month By Month">
        <Table aria-label="Month By Month" className="text-[13px]">
          <TableHeader>
            <TableRow className="in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent">
              {['Month', ...['Past Pace', 'Changed Pace'].map((h) => (money ? `${h}, RM Million` : h))].map(
                (head, i) => (
                  <TableHead
                    key={head}
                    scope="col"
                    className={`px-1.5 leading-4 tracking-normal normal-case whitespace-normal ${i > 0 ? 'text-right' : ''}`}
                  >
                    {head}
                  </TableHead>
                )
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {months.map((m, i) => (
              <TableRow key={m.month}>
                <TableHead scope="row" className="px-1.5 py-1.5 text-[length:inherit] leading-5 text-v2-text">
                  {monthName(m.month)}
                </TableHead>
                <TableCell className="px-1.5 py-1.5 text-right text-[length:inherit] leading-5 tabular-nums">
                  {short(m.expected)}
                </TableCell>
                <TableCell className="px-1.5 py-1.5 text-right text-[length:inherit] leading-5 tabular-nums">
                  {short(changed[i]!.expected)}
                  <span className="block text-[12px] leading-4 text-v2-text-secondary">
                    {`${short(changed[i]!.low)} \u2013 ${short(changed[i]!.high)}`}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TitledFold>
      <p className="text-[13px] leading-[18px] text-v2-text-secondary">An Assumption, Not The Forecast. {basis}</p>
      <BlockFooter drawnAt={block.drawnAt} to="/bookings" linkLabel="Open Bookings" onNavigate={onNavigate} />
    </BlockFrame>
  )
}

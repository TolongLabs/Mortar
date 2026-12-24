/** The past pace carried on: what was recorded as solid bars, what is projected as a mark inside its range. */
import { monthName, projectionFigure, type ProjectionMeasure } from '@mortar/core'
import { ChartBlock } from '@/components/forecast/ReportCharts'
import { TitledFold } from '@/components/settings/parts'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ChartTip } from '@/components/v2/ChartTip'
import type { ProjectionBlock as ProjectionBlockData } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BlockFooter, BlockFrame } from './DrawingBlock'

const TITLES: Record<ProjectionMeasure, string> = {
  spa_signings: 'SPA Signings A Month',
  new_bookings: 'New Bookings A Month',
  booking_value: 'New Bookings A Month, RM Million'
}

const HEADS: Record<ProjectionMeasure, string> = {
  spa_signings: 'Signings',
  new_bookings: 'Bookings',
  booking_value: 'Value'
}

/** More months than this and a phone has no room for a figure over each. */
const ROOMY = 9

export function ProjectionBlock({ block, onNavigate }: { block: ProjectionBlockData; onNavigate?: () => void }) {
  const { measure, past, months, takeaway, basis } = block
  const say = (value: number) => projectionFigure(measure, value)
  /** Over a bar, where the title already gives the unit. */
  const short = (value: number) => (measure === 'booking_value' ? (value / 1_000_000).toFixed(1) : String(value))
  const columns = [
    ...past.map((m) => ({
      month: m.month,
      value: m.value,
      range: null,
      says: `${say(m.value)}${m.soFar ? ' So Far' : ''}`,
      soFar: m.soFar
    })),
    ...months.map((m) => ({
      month: m.month,
      value: m.expected,
      range: m,
      says: `About ${say(m.expected)}, ${say(m.low)} To ${say(m.high)}`,
      soFar: false
    }))
  ]
  const top = Math.max(1, ...columns.map((c) => c.range?.high ?? c.value))
  const at = (value: number) => `${(value / top) * 100}%`
  const crowded = columns.length > ROOMY

  return (
    <BlockFrame kind="projection" label="Projection">
      <p className="text-[15px] leading-[22px] tracking-[-0.01em] text-pretty sm:text-[17px] sm:leading-6">
        {takeaway}
      </p>
      <ChartBlock title={TITLES[measure]}>
        <div className="@container space-y-3">
          <div
            role="img"
            aria-label={`${TITLES[measure]}. Recorded: ${columns
              .filter((c) => !c.range)
              .map((c) => `${monthName(c.month)} ${c.says}`)
              .join(', ')}. Projected: ${columns
              .filter((c) => c.range)
              .map((c) => `${monthName(c.month)} ${c.says}`)
              .join('; ')}.`}
            className="flex text-[12px] leading-4 tabular-nums"
          >
            {columns.map(({ month, value, range, says, soFar }, i) => (
              <div
                key={month}
                className={cn(
                  'min-w-0 flex-1 px-0.5 @md:px-1',
                  range && i === past.length && 'border-l border-dashed border-v2-text-muted'
                )}
              >
                <ChartTip tip={`${monthName(month)}: ${says}`}>
                  <div className="relative mt-5 h-28">
                    {range ? (
                      <>
                        <span
                          className="absolute inset-x-0 rounded-v2-xs bg-v2-data-lavender/35"
                          style={{ bottom: at(range.low), height: at(range.high - range.low) }}
                        />
                        <span
                          className="absolute inset-x-0 h-[3px] translate-y-1/2 rounded-full bg-v2-data-purple"
                          style={{ bottom: at(value) }}
                        />
                      </>
                    ) : (
                      <span
                        className={cn(
                          'absolute inset-x-0 bottom-0 min-h-0.5 rounded-t-v2-xs bg-v2-data-lavender',
                          soFar && 'opacity-60'
                        )}
                        style={{ height: at(value) }}
                      />
                    )}
                    {/* On the mark, not over the range, where it would read as the high end. */}
                    <span
                      className={cn(
                        'absolute inset-x-0 pb-0.5 text-center whitespace-nowrap',
                        crowded && 'hidden @md:block'
                      )}
                      style={{ bottom: at(value) }}
                    >
                      {short(value)}
                    </span>
                  </div>
                </ChartTip>
                <span
                  className={cn(
                    'mt-1 block text-center whitespace-nowrap text-v2-text-muted',
                    crowded && i % 2 === 1 && 'invisible @md:visible'
                  )}
                >
                  {monthName(month).slice(0, 3)}
                </span>
              </div>
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-4 text-v2-text-secondary">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-v2-xs bg-v2-data-lavender" />
              Recorded
            </li>
            {past.some((m) => m.soFar) && (
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 rounded-v2-xs bg-v2-data-lavender opacity-60" />
                {monthName(past[past.length - 1]!.month).slice(0, 3)} So Far
              </li>
            )}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="flex h-3.5 w-2.5 items-center rounded-v2-xs bg-v2-data-lavender/35">
                <span className="h-[3px] w-full rounded-full bg-v2-data-purple" />
              </span>
              Projected, Low To High
            </li>
          </ul>
        </div>
      </ChartBlock>
      <TitledFold title="Month By Month">
        <Table aria-label="Month By Month" className="text-[13px]">
          <TableHeader>
            <TableRow className="in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent">
              {['Month', HEADS[measure], 'Low To High'].map((head, i) => (
                <TableHead
                  key={head}
                  scope="col"
                  className={cn(
                    'px-1.5 leading-4 tracking-normal normal-case whitespace-normal',
                    i > 0 && 'text-right'
                  )}
                >
                  {head}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {columns.map(({ month, value, range, soFar }) => (
              <TableRow key={month}>
                <TableHead scope="row" className="px-1.5 py-1.5 text-[length:inherit] leading-5 text-v2-text">
                  {monthName(month)}
                </TableHead>
                <TableCell className="px-1.5 py-1.5 text-right text-[length:inherit] leading-5 tabular-nums">
                  {say(value)}
                </TableCell>
                <TableCell className="px-1.5 py-1.5 text-right text-[length:inherit] leading-5 text-v2-text-secondary tabular-nums">
                  {range ? `${say(range.low)} \u2013 ${say(range.high)}` : soFar ? 'So Far' : 'Recorded'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TitledFold>
      <p className="text-[13px] leading-[18px] text-v2-text-secondary">{basis}</p>
      <BlockFooter drawnAt={block.drawnAt} to="/bookings" linkLabel="Open Bookings" onNavigate={onNavigate} />
    </BlockFrame>
  )
}

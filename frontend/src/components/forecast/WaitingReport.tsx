import type { InsightBooking } from '@mortar/core'
import { BALL_HOLDER_LABELS, STAGE_LABELS, formatDays, formatRm, formatRmCompact } from '@/components/case'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { ChartBlock, HorizontalBars, ValueRows } from './ReportCharts'
import { FigureStrip, ReportBody, ReportPane, type ReportProps } from './ReportPane'
import { ReportTable, ReportTableTabs, assignedToColumn, unitColumn, valueColumn } from './ReportTable'

const WAITING_SORT = 'Longest In Stage First'
const UNKNOWN_PROGRESS = 'No Recorded Progress Date'

function WaitingTable({ rows }: { rows: InsightBooking[] }) {
  return (
    <ReportTable
      rows={rows}
      columns={[
        unitColumn,
        {
          label: 'Waiting For',
          cell: ({ waitingFor, stage, daysInStage }) => (
            <div className="max-w-[clamp(10rem,19vw,22rem)] text-[13px] leading-4">
              <p className="truncate">{waitingFor || '\u2014'}</p>
              <p className="mt-0.5 text-muted-foreground">
                {STAGE_LABELS[stage]} · {daysInStage === null ? UNKNOWN_PROGRESS : formatDays(daysInStage)}
              </p>
            </div>
          )
        },
        assignedToColumn,
        valueColumn
      ]}
      empty="No open unsigned bookings are waiting."
    />
  )
}

export function WaitingReport({ title, summary, insights, scope }: ReportProps) {
  const {
    open,
    waiting: { groups, rows }
  } = insights
  const shortWindow = useMediaQuery('(max-height: 899px)')
  const byOldest = [...groups].sort((a, b) => (b.oldestDays ?? -1) - (a.oldestDays ?? -1))
  const holders =
    groups.length > 0 ? (
      <HorizontalBars
        title="Who Holds The Next Move"
        fill="info"
        rows={groups.map(({ holder, count, valueRm }) => ({
          label: BALL_HOLDER_LABELS[holder],
          value: count,
          display: `${count} · ${formatRmCompact(valueRm)}`
        }))}
      />
    ) : (
      <ChartBlock title="Who Holds The Next Move">
        <p className="text-[13px] text-muted-foreground">No open bookings are waiting on a recorded holder.</p>
      </ChartBlock>
    )
  const oldest =
    groups.length > 0 ? (
      <ValueRows
        title="Longest In Stage"
        rows={byOldest.map(({ holder, oldestDays }) => ({
          label: BALL_HOLDER_LABELS[holder],
          value: oldestDays === null ? UNKNOWN_PROGRESS : formatDays(oldestDays)
        }))}
      />
    ) : null

  return (
    <ReportPane
      title={title}
      summary={summary}
      method={
        <>
          <p>
            The unsigned pipeline has {open.count} bookings, including {open.olderCount} that{' '}
            {open.olderCount === 1 ? 'is' : 'are'} 30 days or older. A confirmed buyer withdrawal is shown as a release
            review when no closure is recorded. It does not indicate active legal readiness.
          </p>
          <p>
            Ages measure time in the recorded stage, not time with the current bank or person. A later bank submission
            does not reset the clock for the same stage.
          </p>
          {groups.length > 0 ? (
            <ValueRows
              title="Booking Value By Holder"
              rows={groups.map(({ holder, valueRm }) => ({
                label: BALL_HOLDER_LABELS[holder],
                value: formatRm(valueRm)
              }))}
            />
          ) : null}
          {scope}
          {shortWindow ? (oldest ?? holders) : null}
        </>
      }
    >
      <FigureStrip
        figures={[
          { label: 'Unsigned Bookings', value: open.count },
          { label: 'Booking Value', value: formatRmCompact(open.valueRm) },
          { label: '30 Days Or Older', value: open.olderCount },
          { label: 'Longest In One Stage', value: formatDays(byOldest[0]?.oldestDays) }
        ]}
      />
      <ReportBody
        charts={
          <>
            {!shortWindow || oldest ? holders : null}
            {shortWindow ? null : oldest}
          </>
        }
      >
        <ReportTableTabs
          tabs={[
            { id: 'all', label: 'All', count: rows.length, sort: WAITING_SORT, content: <WaitingTable rows={rows} /> },
            ...groups.map(({ holder, count }) => ({
              id: holder,
              label: BALL_HOLDER_LABELS[holder],
              count,
              sort: WAITING_SORT,
              content: <WaitingTable rows={rows.filter((row) => row.holder === holder)} />
            }))
          ]}
        />
      </ReportBody>
    </ReportPane>
  )
}

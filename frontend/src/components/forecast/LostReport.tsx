import type { ForecastInsights } from '@mortar/core'
import { STAGE_LABELS, formatDate, formatDays, formatRm, formatRmCompact } from '@/components/case'
import { StatusPill } from '@/components/ui/status-pill'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { usePersonaSafe } from '@/lib/persona'
import { ChartBlock, HorizontalBars, StackedBar, ValueRows } from './ReportCharts'
import { ASSIGNED_REACH_NOTE, type HistoryReach } from './forecast'
import { FigureStrip, ReportBody, ReportPane, type ReportProps } from './ReportPane'
import { ReportTable, ReportTableTabs, assignedToColumn, unitColumn, valueColumn } from './ReportTable'

const VALUE_SORT = 'Highest Value First'

// At 1280 a date may take two lines, but only before the year.
function YearBreak({ date }: { date: string }) {
  const space = date.lastIndexOf(' ')
  return (
    <>
      <span className="whitespace-nowrap">{date.slice(0, space)}</span>
      {date.slice(space)}
    </>
  )
}

function LostTables({ exits, secondBank }: Pick<ForecastInsights, 'exits' | 'secondBank'>) {
  const reviews = [...secondBank.followUp].sort((a, b) => b.priceRm - a.priceRm)
  const retries = [...secondBank.rows].sort((a, b) => b.priceRm - a.priceRm)

  return (
    <ReportTableTabs
      tabs={[
        {
          id: 'exits',
          label: 'Exits',
          count: exits.count,
          sort: VALUE_SORT,
          content: (
            <ReportTable
              rows={exits.rows}
              columns={[
                unitColumn,
                { label: 'Outcome', cell: ({ outcome }) => STAGE_LABELS[outcome] },
                { label: 'Cause', cell: ({ cause }) => <span className="line-clamp-2">{cause}</span> },
                { label: 'Exit Date', cell: ({ closedOn }) => <YearBreak date={formatDate(closedOn)} /> },
                { label: 'Days', numeric: true, cell: ({ daysToExit }) => daysToExit },
                valueColumn
              ]}
              empty="No recorded cancellations or lapses are in this accessible history."
            />
          )
        },
        {
          id: 'financing-reviews',
          label: 'Financing Reviews',
          count: reviews.length,
          sort: VALUE_SORT,
          content: (
            <ReportTable
              rows={reviews}
              columns={[
                unitColumn,
                { label: 'Stage', cell: ({ stage }) => STAGE_LABELS[stage] },
                {
                  label: 'Waiting For',
                  cell: ({ waitingFor }) => <span className="line-clamp-2">{waitingFor || '\u2014'}</span>
                },
                assignedToColumn,
                valueColumn
              ]}
              empty="No open rejected bookings are waiting for a financing review."
            />
          )
        },
        {
          id: 'second-bank',
          label: 'Second Bank',
          count: retries.length,
          sort: VALUE_SORT,
          content: (
            <ReportTable
              rows={retries}
              columns={[
                unitColumn,
                { label: 'Resubmitted', cell: ({ resubmittedOn }) => formatDate(resubmittedOn) },
                {
                  label: 'Outcome',
                  cell: ({ outcome }) => (
                    <StatusPill tone={outcome === 'signed' ? 'signed' : 'neutral'}>
                      {outcome === 'signed' ? 'Signed' : outcome === 'open' ? 'Still Open' : STAGE_LABELS[outcome]}
                    </StatusPill>
                  )
                },
                valueColumn
              ]}
              empty="No bookings are recorded as going to another bank after a rejection."
            />
          )
        }
      ]}
    />
  )
}

function LostMethod({
  exits,
  secondBank,
  reach
}: Pick<ForecastInsights, 'exits' | 'secondBank'> & { reach: HistoryReach }) {
  const { persona } = usePersonaSafe()
  const { cancelledCount, lapsedCount, valueRm, causes } = exits
  const { attemptedCount, resolvedCount, signedCount, pendingCount } = secondBank
  const completed = `${resolvedCount} completed booking${resolvedCount === 1 ? '' : 's'}`

  return (
    <>
      <p>
        {cancelledCount} cancellation{cancelledCount === 1 ? '' : 's'} and {lapsedCount} lapse
        {lapsedCount === 1 ? '' : 's'}, with {formatRm(valueRm)} in booked value. Booked value describes the recorded
        bookings at exit. This is not recognized revenue lost or permanent stock loss.
      </p>
      <p>
        Causes use confirmed events only. A booking is counted under the first that applies: Loan Rejected, Buyer
        Withdrew, Valuation Shortfall, Buyer Went Hesitant, Documents Never Returned, Approved Then Stalled, No Bank
        Decision.
      </p>
      {causes.length ? (
        <>
          <ValueRows
            title="Booking Value By Cause"
            rows={causes.map(({ cause, valueRm }) => ({ label: cause, value: formatRm(valueRm) }))}
          />
          <ValueRows
            title="Unit-Days By Cause"
            rows={causes.map(({ cause, unitDaysHeld }) => ({ label: cause, value: unitDaysHeld }))}
          />
        </>
      ) : null}
      {reach === 'assigned' ? (
        <p>
          {attemptedCount - signedCount} unsigned bookings that went to another bank after a rejection, {pendingCount}{' '}
          still open. How many signed is not shown here. {ASSIGNED_REACH_NOTE}
        </p>
      ) : (
        <>
          <p>
            {attemptedCount} bookings that went to another bank after a rejection, {completed}, {signedCount} signed,
            and {pendingCount} still open.
          </p>
          <p>
            {resolvedCount > 0
              ? `${signedCount} of ${completed} signed. That may be too few to judge by, and does not guarantee another booking will sign.`
              : 'No completed bookings that went to another bank after a rejection are recorded.'}
          </p>
        </>
      )}
      <p>
        {persona === 'manager'
          ? 'This report only counts recorded outcomes. See What To Change for the second-bank scenario.'
          : 'No recoverable money or units are forecast from these outcomes.'}{' '}
        They do not establish an uplift or cause a future signing.
      </p>
    </>
  )
}

export function LostReport({ title, summary, insights, scope, reach }: ReportProps & { reach: HistoryReach }) {
  const { exits, secondBank } = insights
  const shortWindow = useMediaQuery('(max-height: 899px)')
  const held = <ValueRows title="Held Off The Market" rows={[{ label: 'Unit-Days', value: exits.unitDaysHeld }]} />

  return (
    <ReportPane
      title={title}
      summary={summary}
      method={
        <>
          <LostMethod exits={exits} secondBank={secondBank} reach={reach} />
          {scope}
          {shortWindow ? held : null}
        </>
      }
    >
      <FigureStrip
        figures={[
          { label: 'Cancelled Or Lapsed', value: exits.count },
          { label: 'Booking Value', value: formatRmCompact(exits.valueRm) },
          { label: 'Median Days To Exit', value: formatDays(exits.medianDaysToExit) },
          {
            label: 'Need A Financing Review',
            value: secondBank.followUp.length,
            tone: secondBank.followUp.length > 0 ? 'warning' : undefined
          }
        ]}
      />
      <ReportBody
        charts={
          <>
            {exits.causes.length ? (
              <HorizontalBars
                title="Confirmed Cause"
                fill="danger"
                rows={exits.causes.map(({ cause, count, valueRm }) => ({
                  label: cause,
                  value: count,
                  display: `${count} · ${formatRmCompact(valueRm)}`
                }))}
              />
            ) : (
              <ChartBlock title="Confirmed Cause">
                <p className="text-[13px] text-v2-text-muted">No recorded cancellations or lapses.</p>
              </ChartBlock>
            )}
            <StackedBar
              title={
                reach === 'assigned'
                  ? `Unsigned After A Second Bank, ${secondBank.attemptedCount - secondBank.signedCount}`
                  : `Second Bank Tried, ${secondBank.attemptedCount}`
              }
              segments={[
                // These desks lose a booking as it signs, so a count here would read as none signed.
                ...(reach === 'assigned'
                  ? []
                  : [{ label: 'Signed', value: secondBank.signedCount, fill: 'foreground' as const }]),
                {
                  label: 'Cancelled Or Lapsed',
                  value: secondBank.resolvedCount - secondBank.signedCount,
                  fill: 'danger'
                },
                { label: 'Still Open', value: secondBank.pendingCount, fill: 'muted' }
              ]}
            />
            {shortWindow ? null : held}
          </>
        }
      >
        <LostTables exits={exits} secondBank={secondBank} />
      </ReportBody>
    </ReportPane>
  )
}

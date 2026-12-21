import type { ForecastInsights } from '@mortar/core'
import { formatDate, formatDays, formatRm, formatRmCompact } from '@/components/case'
import { StatusPill } from '@/components/ui/status-pill'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { StackedVerticalBars, ValueRows } from './ReportCharts'
import { FigureStrip, ReportBody, ReportPane, type ReportProps } from './ReportPane'
import { ReportTable, ReportTableTabs, assignedToColumn, unitColumn, valueColumn } from './ReportTable'

type ApprovedRow = ForecastInsights['approved']['rows'][number]

function approvalBuckets(rows: ApprovedRow[]) {
  const buckets: { label: string; values: [number, number] }[] = [
    { label: '0–7 d', values: [0, 0] },
    { label: '8–14 d', values: [0, 0] },
    { label: '15–30 d', values: [0, 0] },
    { label: '31+ d', values: [0, 0] }
  ]
  for (const { daysSinceApproval, appointmentRecorded } of rows) {
    const bucket = daysSinceApproval <= 7 ? 0 : daysSinceApproval <= 14 ? 1 : daysSinceApproval <= 30 ? 2 : 3
    buckets[bucket].values[appointmentRecorded ? 0 : 1] += 1
  }
  return buckets
}

function ApprovedTable({ rows, empty }: { rows: ApprovedRow[]; empty: string }) {
  return (
    <ReportTable
      rows={rows}
      columns={[
        unitColumn,
        { label: 'Waiting', numeric: true, cell: ({ daysSinceApproval }) => formatDays(daysSinceApproval) },
        {
          label: 'Sent For Signing',
          cell: ({ appointmentRecorded, appointmentOn }) => {
            if (!appointmentRecorded) return <StatusPill tone="warning">Not Recorded</StatusPill>
            return appointmentOn ? formatDate(appointmentOn) : 'Recorded, Date Missing'
          }
        },
        assignedToColumn,
        valueColumn
      ]}
      empty={empty}
    />
  )
}

export function ApprovedReport({ title, summary, insights, scope }: ReportProps) {
  const { approved, appointments, asOf } = insights
  const { count, valueRm, withoutAppointmentCount, rows } = approved
  const shortWindow = useMediaQuery('(max-height: 899px)')
  const appointmentTotals = (
    <ValueRows
      title="Sent For Signing"
      rows={[
        {
          label: 'Next 30 Days',
          value: rows.filter(
            ({ appointmentOn }) => appointmentOn && appointmentOn >= asOf && appointmentOn <= appointments.to
          ).length
        },
        {
          label: 'Date Passed, Still Unsigned',
          value: rows.filter(({ appointmentOn }) => appointmentOn && appointmentOn < asOf).length
        }
      ]}
    />
  )

  return (
    <ReportPane
      title={title}
      summary={summary}
      method={
        <>
          <p>Time is counted from the recorded loan approval.</p>
          <p>
            {count} approved booking{count === 1 ? '' : 's'} awaiting an SPA, with {formatRm(valueRm)} in booked value.{' '}
            {withoutAppointmentCount} {withoutAppointmentCount === 1 ? 'has' : 'have'} not been sent for signing. Loan
            approval does not verify legal readiness or an LO signature.
          </p>
          {scope}
          {shortWindow ? appointmentTotals : null}
        </>
      }
    >
      <FigureStrip
        figures={[
          { label: 'Approved, No SPA Yet', value: count },
          { label: 'Booking Value', value: formatRmCompact(valueRm) },
          {
            label: 'Not Sent For Signing',
            value: withoutAppointmentCount,
            tone: withoutAppointmentCount > 0 ? 'warning' : undefined
          },
          {
            label: 'Longest Wait',
            value: formatDays(rows.length ? Math.max(...rows.map((row) => row.daysSinceApproval)) : null)
          }
        ]}
      />
      <ReportBody
        charts={
          <>
            <StackedVerticalBars
              title="Time Since Approval"
              segments={[
                { label: 'Sent For Signing', fill: 'foreground' },
                { label: 'Not Recorded', fill: 'warning' }
              ]}
              rows={approvalBuckets(rows)}
            />
            {shortWindow ? null : appointmentTotals}
          </>
        }
      >
        <ReportTableTabs
          tabs={[
            {
              id: 'all',
              label: 'All',
              count,
              sort: 'Longest Wait First',
              content: <ApprovedTable rows={rows} empty="No qualifying open bookings have a recorded loan approval." />
            },
            {
              id: 'no-appointment',
              label: 'Not Sent For Signing',
              count: withoutAppointmentCount,
              sort: 'Longest Wait First',
              content: (
                <ApprovedTable
                  rows={rows.filter((row) => !row.appointmentRecorded)}
                  empty="No approved bookings are waiting to be sent for signing."
                />
              )
            }
          ]}
        />
      </ReportBody>
    </ReportPane>
  )
}

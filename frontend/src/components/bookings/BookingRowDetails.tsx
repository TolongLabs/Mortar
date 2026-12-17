/** The fold under an expanded Bookings row: a short description, the facts that used to be columns, and the full case. */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { ballInCourt, currentCaseAssignee } from '@mortar/core'
import { RISK_LABELS } from '@/components/case/RiskChip'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { formatDays, formatDaysLong, formatRm } from '@/components/case/format'
import { StuckAlarm, alarmLevel } from '@/components/bookings/StuckAlarm'
import { Button } from '@/components/ui/button'
import { TaskCell } from './TaskCell'
import type { BookingRow } from './BookingsTable'

export function BookingRowDetails({ row, id }: { row: BookingRow; id: string }) {
  const { booking, summary, action } = row
  const { holder } = ballInCourt(summary)
  const waiting = holder ? BALL_HOLDER_LABELS[holder] : null
  const owner = currentCaseAssignee(booking, summary)?.name
  const facts: [string, ReactNode][] = [
    ['Stage', STAGE_LABELS[summary.stage]],
    ['Age', formatDays(summary.bookingAgeDays)],
    ['Alarm', alarmLevel(summary) ? <StuckAlarm key="alarm" summary={summary} /> : 'None'],
    ['Risk', RISK_LABELS[summary.risk.level]],
    ['Value', formatRm(booking.priceRm)],
    ['Waiting on', waiting ? `${waiting}, ${formatDays(summary.daysSinceEvidence)}` : 'Nobody'],
    ['Owner', owner ?? 'Nobody'],
    ['Task', <TaskCell key="task" openTask={row.openTask} otherOpen={row.otherOpen} />]
  ]
  return (
    <div id={id} className="space-y-3 px-1 py-2">
      <p className="text-[14px] text-v2-text">
        {action?.why ? `${action.why}. ` : ''}
        {waiting
          ? `Waiting on ${waiting}, no update for ${formatDaysLong(summary.daysSinceEvidence)}.`
          : 'Nobody is holding this case.'}
      </p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-4 lg:grid-cols-7">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-v2-text-muted">{label}</dt>
            <dd className="font-medium text-v2-text">{value}</dd>
          </div>
        ))}
      </dl>
      <Button asChild variant="secondary" size="sm">
        <Link to={`/bookings/${booking.id}`}>
          Open Full Case
          <ChevronRight aria-hidden="true" />
        </Link>
      </Button>
    </div>
  )
}

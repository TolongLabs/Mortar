/**
 * Manager row: one overdue case in the Manager's Decisions For You, drawn as
 * a Today worklist row: optional selection checkbox, unit and buyer (which
 * open the case panel), the blocker and how far past its expected wait the
 * case is, then the next step and the person it waits on. No percentages and
 * no Mortar AI scores: the blocker says why the case is here.
 *
 * Request Follow-Up runs from the bulk-action island rather than inside the
 * row, raising the next step as a task flagged as the Manager's.
 */

import { useState } from 'react'
import { RiskChip, STAGE_LABELS, formatRm } from '@/components/case'
import { blockerIcon, documentStepLabel } from '@/components/chase/chase'
import { headlineBlocker } from '@/components/chase/today'
import { ClockPill, RowBlocker, RowDetails, RowIdentity, WorklistRow, daysTitle } from '@/components/chase/worklist'
import { DESK_OF_PERSONA, RoleLabel } from '@/components/people/RoleLabel'
import { overdueBy, type OverdueCase } from './managerQueue'

export function ManagerCard({
  item,
  selected,
  onToggleSelected,
  onInspect,
  tourTarget
}: {
  item: OverdueCase
  selected: boolean
  onToggleSelected: () => void
  /** Opens the case's case panel over the worklist. */
  onInspect: () => void
  tourTarget?: string
}) {
  const { booking, summary, wait, recipient, step } = item
  const [expanded, setExpanded] = useState(false)
  const headline = headlineBlocker(summary.stallReasons) ?? { text: wait.reason, generic: false }
  const late = overdueBy(wait)
  const unit =
    wait.unit === 'working days' ? (late === 1 ? 'Working Day' : 'Working Days') : late === 1 ? 'Day' : 'Days'
  const blockers = summary.stallReasons.length > 0 ? summary.stallReasons : [wait.reason]

  return (
    <WorklistRow
      testId={`manager-card-${booking.id}`}
      label={`${booking.unit} · ${booking.buyer.name}`}
      tourTarget={tourTarget}
      selected={selected}
      onToggleSelected={onToggleSelected}
      selectable={Boolean(recipient)}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      identity={<RowIdentity booking={booking} onInspect={onInspect} />}
      blocker={
        <RowBlocker
          icon={blockerIcon(summary.stallReasons, step.document)}
          text={headline.text}
          generic={headline.generic}
          pills={
            <>
              <ClockPill
                tone="danger"
                label={`Overdue ${late} ${unit}`}
                clock={`${late} ${unit.toLowerCase()} beyond this step's expected wait.`}
              />
              {summary.risk.level === 'high' ? <RiskChip risk={summary.risk} /> : null}
            </>
          }
        />
      }
      action={
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium leading-5 text-foreground">
              {documentStepLabel(step.label, step.document)}
            </span>
            {recipient ? <RoleLabel desk={DESK_OF_PERSONA[recipient.persona]} /> : null}
          </span>
          <span className="text-[13px] leading-[18px] text-muted-foreground">
            {recipient ? recipient.name : 'No One On The Team'}
          </span>
        </div>
      }
      details={
        expanded ? (
          <RowDetails
            facts={[
              { label: 'Stage', value: STAGE_LABELS[summary.stage] },
              { label: 'Booking Age', value: daysTitle(summary.bookingAgeDays), numeric: true },
              { label: 'Last Update', value: `${daysTitle(summary.daysSinceEvidence)} Ago`, numeric: true },
              { label: 'Booking Value', value: formatRm(booking.priceRm), numeric: true },
              { label: 'Financing Risk', value: <RiskChip risk={summary.risk} /> }
            ]}
            blockers={blockers}
            step={
              <div className="flex flex-col items-start gap-1.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-foreground">{documentStepLabel(step.label, step.document)}</span>
                  {recipient ? <RoleLabel desk={DESK_OF_PERSONA[recipient.persona]} /> : null}
                </span>
                <span className="text-muted-foreground">
                  {recipient ? `Waiting On ${recipient.name}` : 'No One On The Team'}
                </span>
                <span className="text-muted-foreground">{`${late} ${unit} Beyond The Expected Wait`}</span>
                <button
                  type="button"
                  onClick={onInspect}
                  className="relative rounded-sm font-medium text-foreground underline underline-offset-4 outline-none after:absolute after:-inset-y-[3px] after:inset-x-0 hover:text-link focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Open Case
                </button>
              </div>
            }
          />
        ) : null
      }
    />
  )
}

import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import {
  JEV_REVIEW_THRESHOLD,
  type Booking,
  type BuyerSignals,
  type CaseSummary,
  type LoanApplication,
  type Task
} from '@mortar/core'
import { ApplicationsCard } from '@/components/bookings/ApplicationsCard'
import { RenovationField } from '@/components/bookings/RenovationField'
import { SignalsPanel } from '@/components/bookings/SignalsPanel'
import { TasksPanel } from '@/components/bookings/TasksPanel'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { RISK_LABELS } from '@/components/case/RiskChip'
import { formatPercent, formatRm } from '@/components/case/format'
import { DocumentsList } from '@/components/documents/DocumentsList'
import { Button } from '@/components/ui/button'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

function FactSection({
  title,
  meta,
  initialOpen = false,
  children
}: {
  title: string
  meta: ReactNode
  initialOpen?: boolean
  children: ReactNode
}) {
  const id = useId()
  const [open, setOpen] = useState(initialOpen)
  const [opened, setOpened] = useState(initialOpen)
  return (
    <div className="border-b border-v2-hairline last:border-b-0">
      <button
        type="button"
        id={`${id}-toggle`}
        aria-expanded={open}
        aria-controls={id}
        className="flex min-h-12 w-full items-center gap-3 rounded-v2-xs py-2 text-left text-sm outline-none hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
        onClick={() => {
          setOpen(!open)
          if (!opened) setOpened(true)
        }}
      >
        <span className="flex-1">{title}</span>
        <span className="text-[13px] tabular-nums">{meta}</span>
        <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 text-v2-text-muted', open && 'rotate-180')} />
      </button>
      <div id={id} role="region" aria-labelledby={`${id}-toggle`} hidden={!open} className="pb-3">
        {opened && children}
      </div>
    </div>
  )
}

function DocumentSection({
  bookingId,
  outstanding,
  refreshKey,
  onChanged
}: {
  bookingId: string
  outstanding: CaseSummary['outstandingDocuments']
  refreshKey: string
  onChanged: () => Promise<void>
}) {
  return (
    <FactSection title="Documents" meta={outstanding.length}>
      <div className="space-y-2 text-[13px] text-v2-text-secondary">
        {outstanding.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {outstanding.map((doc) => (
              <li key={doc}>
                <StatusPill tone="warning">{DOCUMENT_LABELS[doc]} Outstanding</StatusPill>
              </li>
            ))}
          </ul>
        )}
        <Button asChild variant="secondary" size="sm">
          <Link to="/documents/upload">Upload A Document</Link>
        </Button>
        <DocumentsList bookingId={bookingId} refreshKey={refreshKey} onChanged={onChanged} />
      </div>
    </FactSection>
  )
}

export function CaseFacts({
  booking,
  summary,
  applications,
  signals,
  hasBuyerMessages,
  signalsLoading,
  tasks,
  referenceDate,
  documentRefreshKey,
  showTasks,
  onChanged
}: {
  booking: Booking
  summary: CaseSummary
  applications: LoanApplication[]
  signals: BuyerSignals | null
  hasBuyerMessages: boolean
  signalsLoading: boolean
  tasks: Task[]
  referenceDate: string
  documentRefreshKey: string
  showTasks: boolean
  onChanged: () => Promise<void>
}) {
  const { risk } = summary
  const needsReview =
    signals &&
    (signals.responsiveness.confidence < JEV_REVIEW_THRESHOLD || signals.hesitation.confidence < JEV_REVIEW_THRESHOLD)
  const responseLabel = needsReview
    ? 'Needs Review'
    : signals
      ? 'Reading Available'
      : hasBuyerMessages && signalsLoading
        ? 'Reading Messages'
        : 'No Reading Yet'
  const embeddedCards =
    '[&_.shadow-card]:border-0 [&_.shadow-card]:bg-transparent [&_.shadow-card]:shadow-none [&_h2]:hidden'
  return (
    <WidgetCard title="Case Facts" data-tour="case-facts" aria-label="Case Facts" index={4} className="self-start">
      <FactSection title="Bank Applications" meta={applications.length}>
        <div className={cn(embeddedCards, '[&_li>div]:flex-wrap [&_.shadow-card>div]:p-0')}>
          <ApplicationsCard applications={applications} summary={summary} />
        </div>
      </FactSection>
      <DocumentSection
        bookingId={booking.id}
        outstanding={summary.outstandingDocuments}
        refreshKey={documentRefreshKey}
        onChanged={onChanged}
      />
      <FactSection
        title="Financing Risk"
        meta={
          <StatusPill tone={risk.level === 'low' ? 'positive' : risk.level === 'medium' ? 'warning' : 'danger'}>
            {RISK_LABELS[risk.level]}
          </StatusPill>
        }
      >
        <dl className="space-y-2 text-[13px] leading-5">
          <div>
            <dt className="text-v2-text-muted">Monthly Repayments Compared With Income</dt>
            <dd>{formatPercent(risk.debtServiceRatio)}</dd>
          </div>
          <div>
            <dt className="text-v2-text-muted">Loan Against The Property Value</dt>
            <dd>{formatPercent(risk.marginOfFinancing)}</dd>
          </div>
          <div>
            <dt className="text-v2-text-muted">Monthly Repayment</dt>
            <dd>{formatRm(risk.instalmentRm)}</dd>
          </div>
        </dl>
        {risk.reasons.length > 0 && (
          <ul className="mt-2 space-y-1 text-[13px]">
            {risk.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </FactSection>
      <FactSection
        title="Buyer Response"
        meta={<StatusPill tone={needsReview ? 'warning' : 'neutral'}>{responseLabel}</StatusPill>}
      >
        <div className={embeddedCards}>
          <SignalsPanel signals={signals} hasBuyerMessages={hasBuyerMessages} loading={signalsLoading} embedded />
        </div>
      </FactSection>
      <FactSection title="Tasks" meta={tasks.length} initialOpen={showTasks}>
        <div className={cn(embeddedCards, '[&_li>div]:flex-wrap [&_.shadow-card>div]:p-0')}>
          <TasksPanel tasks={tasks} referenceDate={referenceDate} onChanged={onChanged} />
        </div>
      </FactSection>
      <RenovationField booking={booking} onChanged={onChanged} />
    </WidgetCard>
  )
}

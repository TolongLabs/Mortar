/**
 * Details: one line for each thing people look up, and nothing said twice. A line opens the shared side panel over the
 * dimmed, blurred page, so the page itself never grows.
 */
import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import {
  JEV_REVIEW_THRESHOLD,
  DEMO_PROFILES,
  type Booking,
  type BuyerSignals,
  type CaseSummary,
  type LoanApplication,
  type Task,
  type UsualPaper
} from '@mortar/core'
import { ApplicationsCard } from '@/components/bookings/ApplicationsCard'
import { RenovationField } from '@/components/bookings/RenovationField'
import { SignalsPanel } from '@/components/bookings/SignalsPanel'
import { TasksPanel } from '@/components/bookings/TasksPanel'
import { doubtChip } from '@/components/case/SignalChips'
import { RISK_LABELS } from '@/components/case/RiskChip'
import { formatPercent, formatRm } from '@/components/case/format'
import { DocumentsList } from '@/components/documents/DocumentsList'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { CARD } from '@/components/v2/Card'
import { useLast } from '@/hooks/useLast'
import { cn } from '@/lib/utils'
import { AssignedTeam, StaffAvatar } from './AssignedTeam'
import { LoanReadinessCard } from './LoanReadinessCard'
import { PapersStatusBar } from './PapersStatusBar'
import { paperItems } from './UsualPapersCard'

export type DetailId = 'papers' | 'banks' | 'risk' | 'buyer' | 'tasks' | 'facts' | 'team'
type Tone = 'warning' | 'danger' | null

/** The panels these rows open were cards; inside the side panel they drop their frame and their second title. */
/** The sections keep no card of their own inside the panel: they line up with its title. */
const BARE =
  '[&_.shadow-v2-card]:rounded-none [&_.shadow-v2-card]:border-0 [&_.shadow-v2-card]:bg-transparent [&_.shadow-v2-card]:p-0 [&_.shadow-v2-card]:shadow-none [&_.shadow-v2-card>div]:p-0'

export function CaseDetails({
  booking,
  summary,
  applications,
  papers,
  signals,
  hasBuyerMessages,
  signalsLoading,
  tasks,
  referenceDate,
  documentRefreshKey,
  open,
  onOpen,
  onAskPapers,
  onChanged,
  className
}: {
  booking: Booking
  summary: CaseSummary
  applications: LoanApplication[]
  papers: UsualPaper[]
  signals: BuyerSignals | null
  hasBuyerMessages: boolean
  signalsLoading: boolean
  tasks: Task[]
  referenceDate: string
  documentRefreshKey: string
  open: DetailId | null
  onOpen: (id: DetailId | null) => void
  onAskPapers?: () => void
  onChanged: () => Promise<void>
  className?: string
}) {
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const { risk } = summary
  const needed = papers.filter((paper) => paper.state === 'needed').length
  const live = summary.applications.filter((a) => a.status === 'submitted' || a.status === 'documents_pending')
  const approved = summary.applications.find((a) => a.status === 'approved')
  const slow = live.find((a) => (a.pendingWorkDays ?? 0) >= 9)
  const openTasks = tasks.filter((task) => task.status === 'open').length
  const doubt = doubtChip(signals)
  const unsure =
    signals !== null &&
    Math.min(signals.responsiveness.confidence, signals.hesitation.confidence) < JEV_REVIEW_THRESHOLD
  const banks = summary.valuationShortfall
    ? 'Valued Too Low'
    : approved
      ? `${approved.bank}, Approved`
      : slow
        ? `${slow.bank}, ${slow.pendingWorkDays} days`
        : live.length === 1
          ? live[0]!.bank
          : live.length > 1
            ? `${live.length} Deciding`
            : summary.applications.length > 0
              ? 'None Deciding'
              : 'None Yet'
  const legal = DEMO_PROFILES.find((person) => person.persona === 'legal-admin')?.name
  const rows: { id: DetailId; label: string; value: ReactNode; tone?: Tone }[] = [
    {
      id: 'papers',
      label: 'Papers',
      value: papers.length ? `${papers.length - needed} of ${papers.length}` : 'None Needed',
      tone: needed ? 'warning' : null
    },
    {
      id: 'banks',
      label: 'Banks',
      value: banks,
      tone: summary.valuationShortfall || (slow && !approved) ? 'warning' : null
    },
    {
      id: 'risk',
      label: 'Financing Risk',
      value: RISK_LABELS[risk.level].replace(/ Risk$/, ''),
      tone: risk.level === 'low' ? null : risk.level === 'medium' ? 'warning' : 'danger'
    },
    {
      id: 'buyer',
      label: 'Buyer',
      value: doubt
        ? doubt.label
        : summary.buyerConcern
          ? 'Raised A Concern'
          : unsure
            ? 'Needs Review'
            : signals
              ? 'No Doubts'
              : 'No Reading Yet',
      tone: doubt ? (doubt.tone === 'danger' ? 'danger' : 'warning') : summary.buyerConcern || unsure ? 'warning' : null
    },
    { id: 'tasks', label: 'Tasks', value: openTasks ? `${openTasks} Open` : 'None' },
    { id: 'facts', label: 'Booking Facts', value: '' },
    {
      id: 'team',
      label: 'Team',
      value: (
        <span className="flex -space-x-1.5">
          <StaffAvatar name={booking.salesOwner} desk="sales" size={24} />
          <StaffAvatar name={booking.loanOwner} desk="loan" size={24} />
          {legal && <StaffAvatar name={legal} desk="legal" size={24} />}
        </span>
      )
    }
  ]
  // The panel keeps what it showed while it slides away.
  const shown = useLast(open) ?? open
  const title = rows.find((row) => row.id === shown)?.label ?? 'Details'

  const body = (id: DetailId): ReactNode => {
    switch (id) {
      case 'papers':
        return (
          <div className="space-y-6">
            <PapersStatusBar
              title="Usual Papers"
              embedded
              className="border-t-0 pt-0"
              papers={paperItems(papers)}
              footer={
                onAskPapers && (
                  <Button type="button" onClick={onAskPapers}>
                    Ask For All Missing
                  </Button>
                )
              }
            />
            <DocumentsList bookingId={booking.id} refreshKey={documentRefreshKey} onChanged={onChanged} />
          </div>
        )
      case 'banks':
        return <ApplicationsCard applications={applications} summary={summary} />
      case 'risk':
        return (
          <div className="space-y-4 text-[14px] leading-5">
            <dl className="space-y-3">
              {[
                ['Monthly Repayments Compared With Income', formatPercent(risk.debtServiceRatio)],
                ['Loan Against The Property Value', formatPercent(risk.marginOfFinancing)],
                ['Monthly Repayment', formatRm(risk.instalmentRm)]
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-v2-text-secondary">{label}</dt>
                  <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {risk.reasons.length > 0 && (
              <ul className="space-y-1">
                {risk.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        )
      case 'buyer':
        return <SignalsPanel signals={signals} hasBuyerMessages={hasBuyerMessages} loading={signalsLoading} embedded />
      case 'tasks':
        return <TasksPanel tasks={tasks} referenceDate={referenceDate} onChanged={onChanged} />
      case 'facts':
        return (
          <div className="space-y-6">
            <LoanReadinessCard booking={booking} />
            <RenovationField booking={booking} onChanged={onChanged} />
          </div>
        )
      case 'team':
        return <AssignedTeam booking={booking} />
    }
  }

  return (
    <section
      aria-label="Details"
      data-tour="case-facts"
      className={cn(CARD, 'flex min-h-0 min-w-0 flex-col px-4 pt-4 pb-2 sm:px-6', className)}
    >
      <h2 className="case-list-title shrink-0 pb-1 text-[17px] leading-6 font-medium tracking-[-0.01em]">Details</h2>
      <ul className="case-rows flex min-h-0 flex-1 flex-col overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id} className="flex max-h-12 min-h-9 flex-1 border-v2-hairline not-last:border-b">
            <button
              type="button"
              aria-haspopup="dialog"
              className="flex w-full items-center gap-2 rounded-v2-xs text-left text-[13px] leading-[18px] outline-none hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-inset"
              onClick={(event) => {
                setOpener(event.currentTarget)
                onOpen(row.id)
              }}
            >
              <span className="shrink-0 text-v2-text-secondary">{row.label}</span>
              <span className="ml-auto flex min-w-0 items-center gap-2 text-[14px] leading-5 font-medium">
                {row.tone && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      row.tone === 'danger' ? 'bg-v2-danger-fg' : 'bg-v2-warning-fg'
                    )}
                  />
                )}
                <span className="min-w-0 truncate">{row.value}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />
            </button>
          </li>
        ))}
      </ul>
      <Sheet open={open !== null} onOpenChange={(next) => !next && onOpen(null)}>
        <SheetContent
          side="right"
          className="gap-6 p-6 outline-none"
          // The first thing inside may be a tip that opens on focus, and would then take the first Escape.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
          }}
          onCloseAutoFocus={(event) => {
            if (!opener?.isConnected) return
            event.preventDefault()
            opener.focus()
          }}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription className="text-[13px] leading-[18px]">
              {booking.buyer.name} · {booking.unit}
            </SheetDescription>
          </SheetHeader>
          {shown && <div className={BARE}>{body(shown)}</div>}
        </SheetContent>
      </Sheet>
    </section>
  )
}

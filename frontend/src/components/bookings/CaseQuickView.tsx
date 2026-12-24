/**
 * Case quick view: a floating panel that rises from the bottom, opened from
 * the ledger's row, its Waiting On cell, a Today card or a Sales Chart unit, so
 * a desk can see where a unit is, who holds it and what to do next without
 * leaving the screen (its filters, sort and page stay put). Record An
 * Update opens in place behind a button, so the answer can be logged without
 * the full case page. The full case is one link away.
 */

import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { ballInCourt, PERSONA_STAFF } from '@mortar/core'
import type { NextActionSuggestion } from '@mortar/core'
import { RiskChip } from '@/components/case/RiskChip'
import { StagePill } from '@/components/case/StagePill'
import { formatDate, formatDaysLong, formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useLast } from '@/hooks/useLast'
import { usePersona } from '@/lib/persona'
import type { BookingRow } from './BookingsTable'
import { ReadingsToReviewLink } from './MessagesPanel'
import { RecordUpdateForm } from './RecordUpdateForm'
import { TaskCell } from './TaskCell'
import { CaseJourney, WaitingOnPanel } from './WaitingOn'

export function CaseQuickView(props: {
  /** The case to show; `null` keeps the sheet closed. */
  row: BookingRow | null
  referenceDate: string
  /** Jev's cached answer for the shown case, when the caller has one. */
  suggestion?: NextActionSuggestion
  /** Mortar AI readings of this case still waiting for review. */
  readingsToReview?: number
  onClose: () => void
  onChanged: () => Promise<void>
}) {
  const open = props.row !== null
  // While it closes, the panel keeps the case it showed.
  const { row, referenceDate, suggestion, readingsToReview, onClose, onChanged } = useLast(open ? props : null) ?? props
  const { persona, profile } = usePersona()
  // The sheet has no trigger of its own (any row can open it), so it puts focus back by hand.
  const opener = useRef<HTMLElement | null>(null)
  const closed = row?.summary.stage === 'cancelled' || row?.summary.stage === 'lapsed'
  const hasTask = row ? Boolean(row.openTask) || (row.otherOpen ?? 0) > 0 : false
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      {row ? (
        <SheetContent
          side="floating"
          inert={!open}
          className="gap-6"
          // Focus the panel itself on open. Left to the default, focus lands on
          // the first control, the risk chip, and pops its tooltip unasked.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
            ;(e.currentTarget as HTMLElement).focus()
          }}
          // One Escape closes the quick view, even while a tooltip inside it is showing (the risk
          // chip's opens on focus). It listens in the bubble phase, so a control that handles Escape
          // itself (the bank and firm suggestion box stops it) closes only its own list; keys from a
          // portalled menu, a select or a date picker sit outside this element.
          onKeyDown={(e) => {
            if (e.key === 'Escape' && e.currentTarget.contains(e.target as Node)) onClose()
          }}
          onCloseAutoFocus={(e) => {
            if (!opener.current?.isConnected) return
            e.preventDefault()
            opener.current.focus()
          }}
        >
          <SheetHeader className="gap-3">
            <div className="flex flex-col gap-1">
              <SheetTitle className="text-[22px] leading-7 tracking-[-0.02em]">
                <span className="font-v2-mono font-medium">{row.booking.unit}</span>
                <span className="text-v2-text-muted"> · </span>
                {row.booking.buyer.name}
              </SheetTitle>
              <SheetDescription className="text-[13px] leading-[18px] text-v2-text-secondary">
                <span className="font-v2-mono">{row.booking.id}</span> · {formatRm(row.booking.priceRm)} · Booked{' '}
                {formatDate(row.booking.bookingDate)} · {formatDaysLong(row.summary.bookingAgeDays)} Ago
              </SheetDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StagePill stage={row.summary.stage} />
              <RiskChip risk={row.summary.risk} />
              <ReadingsToReviewLink bookingId={row.booking.id} count={readingsToReview} />
            </div>
          </SheetHeader>
          <section aria-labelledby="quick-view-journey" className="flex flex-col gap-3">
            <h2 id="quick-view-journey" className="text-[14px] font-medium leading-5 tracking-[-0.005em]">
              Booking Journey
            </h2>
            <CaseJourney
              summary={row.summary}
              confirmedKinds={row.confirmedKinds}
              stalled={ballInCourt(row.summary).stalled}
            />
          </section>
          <WaitingOnPanel
            key={`waiting-${row.booking.id}`}
            booking={row.booking}
            summary={row.summary}
            referenceDate={referenceDate}
            onChanged={onChanged}
            // Jev's cached answer, so the alternative reads the same here as it
            // does on Today and on the case page.
            suggestion={suggestion}
            className="rounded-v2-lg bg-v2-surface-muted p-5"
          />
          {/* A closed case takes no more updates. */}
          {!closed && (
            <RecordUpdateForm
              key={`record-${row.booking.id}`}
              booking={row.booking}
              applications={row.summary.applications}
              summary={row.summary}
              referenceDate={referenceDate}
              reportedBy={profile?.name ?? PERSONA_STAFF[persona].name}
              onRecorded={onChanged}
              collapsible
              className="border-t-0 pt-0"
            />
          )}
          <SheetFooter className="items-center justify-between">
            {hasTask ? (
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-[12px] font-medium leading-4 text-v2-text-muted">Task</span>
                <TaskCell openTask={row.openTask} otherOpen={row.otherOpen} />
              </div>
            ) : (
              <span />
            )}
            <Button variant="secondary" size="sm" asChild>
              <Link to={`/bookings/${row.booking.id}`}>
                Open Full Case
                <ChevronRight aria-hidden="true" />
              </Link>
            </Button>
          </SheetFooter>
        </SheetContent>
      ) : null}
    </Sheet>
  )
}

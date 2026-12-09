/**
 * Legal page: the Legal Admin home desk. Everything sitting between loan
 * approval and a signed SPA: how long it has sat, which panel firm has it, and
 * what it is holding up.
 *
 * This desk exists because the stretch it covers was measured nowhere. The
 * loan side is well instrumented, outstanding documents, undecided banks, but
 * a case that reaches `lo_issued` and stops had no clock on it at all, and the
 * longest-sitting ones were hidden behind the forecast's 30-day horizon.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import {
  Banknote,
  CalendarClock,
  CalendarPlus,
  Download,
  FileSignature,
  Hourglass,
  ScrollText,
  SearchX
} from 'lucide-react'
import { PERSONA_STAFF } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeaderCard } from '@/components/layout/PageHeaderCard'
import { StatCard } from '@/components/StatCard'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { SelectionIsland, useRowSelection } from '@/components/ui/RowSelection'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { notify } from '@/components/ui/toastConfig'
import { formatRm, formatRmCompact } from '@/components/case'
import { exportSelectedBookings } from '@/components/bookings/closedExport'
import { LegalQueueTable } from '@/components/legal/LegalQueueTable'
import {
  LEGAL_UPDATES,
  RecordLegalUpdateDialog,
  type LegalUpdateKind
} from '@/components/legal/RecordLegalUpdateDialog'
import { FirmLoadCard } from '@/components/legal/FirmLoadCard'
import { firmLoad, isLegalStall, legalQueue, missedFirst } from '@/components/legal/legal'

function IslandAction({
  disabledReason,
  disabled,
  children,
  ...props
}: ComponentProps<typeof Button> & { disabledReason?: string }) {
  if (!disabledReason) {
    return (
      <Button size="sm" variant="secondary" disabled={disabled} {...props}>
        {children}
      </Button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Disabled buttons have pointer-events-none, so a focusable span hosts the tooltip. */}
        <span tabIndex={0} className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Button size="sm" variant="secondary" disabled {...props}>
            {children}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>{disabledReason}</TooltipContent>
    </Tooltip>
  )
}

export function LegalPage() {
  const { persona, profile } = usePersona()
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name

  const rows = useMemo(() => legalQueue(snapshot?.bookings ?? [], cases, snapshot?.events ?? []), [snapshot, cases])
  const firms = useMemo(() => firmLoad(rows), [rows])
  const { selectedIds, toggle, toggleAll, clear } = useRowSelection()
  const [exporting, setExporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [recording, setRecording] = useState<{
    kind: LegalUpdateKind
    reschedule: boolean
    bookingIds: string[]
  } | null>(null)
  const reconcileQueueRef = useRef<{ kind: LegalUpdateKind; reschedule: boolean } | null>(null)

  const validIds = useMemo(() => new Set(rows.map((r) => r.booking.id)), [rows])
  useEffect(() => {
    const stale = selectedIds.filter((id) => !validIds.has(id))
    if (stale.length > 0) toggleAll(stale, false)
  }, [selectedIds, validIds, toggleAll])

  const flagged = rows.filter((r) => r.summary.stallReasons.some(isLegalStall)).length
  const longest = rows.reduce((max, r) => Math.max(max, r.summary.daysSinceLoIssued ?? 0), 0)
  const valueHeld = rows.reduce((sum, r) => sum + r.booking.priceRm, 0)
  const referenceDate = snapshot?.meta.referenceDate ?? ''
  const noAppointmentRows = useMemo(() => rows.filter((r) => r.summary.daysSinceSpaSet === null), [rows])
  const appointmentSetRows = useMemo(
    () =>
      missedFirst(
        rows.filter((r) => r.summary.daysSinceSpaSet !== null),
        referenceDate
      ),
    [rows, referenceDate]
  )
  const queueRows = useMemo(
    () => [...noAppointmentRows, ...appointmentSetRows],
    [noAppointmentRows, appointmentSetRows]
  )
  const selectedRows = useMemo(
    () => queueRows.filter((r) => selectedIds.includes(r.booking.id)),
    [queueRows, selectedIds]
  )
  const noAppointmentIds = useMemo(() => new Set(noAppointmentRows.map((r) => r.booking.id)), [noAppointmentRows])
  const appointmentSetIds = useMemo(() => new Set(appointmentSetRows.map((r) => r.booking.id)), [appointmentSetRows])
  const queueIdsFor = useCallback(
    (kind: LegalUpdateKind, reschedule: boolean) =>
      kind === 'spa_appointment_set' && !reschedule ? noAppointmentIds : appointmentSetIds,
    [noAppointmentIds, appointmentSetIds]
  )
  const queueIdsRef = useRef({ noAppointmentIds, appointmentSetIds })
  useEffect(() => {
    queueIdsRef.current = { noAppointmentIds, appointmentSetIds }
  })

  const isTargetInQueue = useCallback(
    (bookingId: string) => {
      if (!recording) return false
      const ids =
        recording.kind === 'spa_appointment_set' && !recording.reschedule
          ? queueIdsRef.current.noAppointmentIds
          : queueIdsRef.current.appointmentSetIds
      return ids.has(bookingId)
    },
    [recording]
  )

  useEffect(() => {
    if (!saving) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saving])

  // A pending action is only good for the rows it was opened on: drop it as
  // soon as one leaves its queue or the selection changes, so it can never
  // reopen on other bookings.
  if (recording && !saving) {
    const allowed = queueIdsFor(recording.kind, recording.reschedule)
    const allInQueue = recording.bookingIds.every((id) => allowed.has(id))
    const sameSelection =
      selectedIds.length === recording.bookingIds.length && recording.bookingIds.every((id) => selectedIds.includes(id))
    if (!allInQueue || !sameSelection) setRecording(null)
  }

  useEffect(() => {
    if (saving || !reconcileQueueRef.current) return
    const { kind, reschedule } = reconcileQueueRef.current
    reconcileQueueRef.current = null
    const allowed = queueIdsFor(kind, reschedule)
    const leftQueue = selectedIds.filter((id) => !allowed.has(id))
    if (leftQueue.length > 0) toggleAll(leftQueue, false)
  }, [saving, queueIdsFor, selectedIds, toggleAll])

  const allNoAppointment = selectedRows.every((r) => r.summary.daysSinceSpaSet === null)
  const allAppointmentSet = selectedRows.every((r) => r.summary.daysSinceSpaSet !== null)

  const exportSelected = async () => {
    if (!snapshot) return
    setExporting(true)
    try {
      await exportSelectedBookings(selectedRows, snapshot.events, snapshot.meta.referenceDate)
    } catch {
      notify.error('Could Not Export The Selected Bookings. Try Again.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <PageContainer>
      <PageHeaderCard tourTarget="legal-header">
        <h1 className="text-[32px] font-semibold leading-[1.16] tracking-[-0.02em] text-foreground">Legal</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What Is Sitting Between An Approved Loan And A Signed SPA, With Whom, And For How Long.
        </p>
      </PageHeaderCard>

      {error && !snapshot ? (
        <div className="mt-4">
          <EmptyState icon={SearchX} title="Could Not Load Your Bookings" description={error} />
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" onClick={() => void refresh()}>
              Try Again
            </Button>
          </div>
        </div>
      ) : loading && !snapshot ? (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : (
        <>
          {/* Recording an update can succeed while the refresh after it fails, or a
              refresh kicked off elsewhere can fail while this page is open; stay on
              screen with a way to retry rather than vanishing behind it. */}
          {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <StatCard
              label="Awaiting SPA"
              icon={ScrollText}
              value={String(rows.length)}
              info="Bookings with an approved loan and no signed SPA."
            />
            <StatCard
              label="Past The Threshold"
              icon={FileSignature}
              value={String(flagged)}
              info="Awaiting bookings that have tripped a legal stall rule."
              tone={flagged > 0 ? 'alert' : 'default'}
            />
            <StatCard
              label="Longest Wait"
              icon={Hourglass}
              value={longest > 0 ? `${longest} d` : '—'}
              info="Days since the loan was approved on the oldest case here."
            />
            <StatCard
              label="Value Held"
              icon={Banknote}
              value={formatRmCompact(valueHeld)}
              info="Sum of the prices of every booking awaiting its SPA."
              exact={formatRm(valueHeld)}
            />
          </div>

          {rows.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={CalendarClock}
                title="Nothing Waiting On The Lawyers"
                description="No Booking Is Sitting Between Loan Approval And A Signed SPA."
              />
            </div>
          ) : (
            <>
              <section data-tour="legal-no-appointment" className="mt-6">
                <h2 className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  No Appointment Yet ({noAppointmentRows.length})
                  <InfoTooltip text="Longest Wait First Until You Sort A Column. Rows Open The Case File." />
                </h2>
                {noAppointmentRows.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No Cases Waiting For An SPA Appointment To Be Scheduled.
                  </p>
                ) : (
                  <div className="mt-3 rounded-md border border-card-border bg-card shadow-card">
                    <LegalQueueTable
                      rows={noAppointmentRows}
                      referenceDate={referenceDate}
                      selectedIds={selectedIds}
                      onToggleSelected={toggle}
                      onToggleAll={toggleAll}
                    />
                  </div>
                )}
              </section>

              <section data-tour="legal-appointment-set" className="mt-8">
                <h2 className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  Appointment Set, Not Signed ({appointmentSetRows.length})
                  <InfoTooltip text="Missed Appointments First, Then Longest Wait, Until You Sort A Column. Rows Open The Case File." />
                </h2>
                {appointmentSetRows.length === 0 ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No Cases With Scheduled Appointments Awaiting Signing.
                  </p>
                ) : (
                  <div className="mt-3 rounded-md border border-card-border bg-card shadow-card">
                    <LegalQueueTable
                      rows={appointmentSetRows}
                      referenceDate={referenceDate}
                      selectedIds={selectedIds}
                      onToggleSelected={toggle}
                      onToggleAll={toggleAll}
                    />
                  </div>
                )}
              </section>

              <section data-tour="legal-panel-load" className="mt-8">
                <FirmLoadCard firms={firms} />
              </section>
            </>
          )}
          <SelectionIsland
            count={selectedRows.length}
            label="Selected bookings actions"
            onClear={() => {
              if (!saving) clear()
            }}
          >
            <TooltipProvider delayDuration={300}>
              <IslandAction
                disabled={exporting || saving}
                disabledReason={allNoAppointment ? undefined : 'Only For Bookings With No Appointment Yet'}
                onClick={() =>
                  setRecording({
                    kind: 'spa_appointment_set',
                    reschedule: false,
                    bookingIds: selectedRows.map((r) => r.booking.id)
                  })
                }
              >
                <CalendarPlus aria-hidden="true" /> {LEGAL_UPDATES.spa_appointment_set.label}
              </IslandAction>
              <IslandAction
                disabled={exporting || saving}
                disabledReason={allAppointmentSet ? undefined : 'Only For Bookings With An Appointment Set'}
                onClick={() =>
                  setRecording({
                    kind: 'spa_signed',
                    reschedule: false,
                    bookingIds: selectedRows.map((r) => r.booking.id)
                  })
                }
              >
                <FileSignature aria-hidden="true" /> {LEGAL_UPDATES.spa_signed.label}
              </IslandAction>
              <IslandAction
                disabled={exporting || saving}
                disabledReason={allAppointmentSet ? undefined : 'Only For Bookings With An Appointment Set'}
                onClick={() =>
                  setRecording({
                    kind: 'spa_appointment_set',
                    reschedule: true,
                    bookingIds: selectedRows.map((r) => r.booking.id)
                  })
                }
              >
                <CalendarClock aria-hidden="true" /> Reschedule
              </IslandAction>
            </TooltipProvider>
            <Button size="sm" variant="secondary" disabled={exporting || saving} onClick={() => void exportSelected()}>
              <Download aria-hidden="true" /> Export To Excel
            </Button>
          </SelectionIsland>
          {recording && selectedRows.length > 0 && (
            <RecordLegalUpdateDialog
              open
              saving={saving}
              onSavingChange={setSaving}
              isTargetEligible={isTargetInQueue}
              onOpenChange={(next) => {
                if (!next && !saving) setRecording(null)
              }}
              bookings={selectedRows.map((r) => r.booking)}
              kind={recording.kind}
              reschedule={recording.reschedule}
              summary={selectedRows[0].summary}
              referenceDate={referenceDate}
              reportedBy={reviewer}
              onRecorded={async () => {
                await refresh()
                clear()
                setRecording(null)
              }}
              onPartialSaved={async (savedIds, detail) => {
                if (savedIds.length > 0) toggleAll(savedIds, false)
                if (detail?.unknown && recording) {
                  reconcileQueueRef.current = { kind: recording.kind, reschedule: recording.reschedule }
                }
                await refresh()
                if (detail?.unknown) setRecording(null)
              }}
            />
          )}
        </>
      )}
    </PageContainer>
  )
}

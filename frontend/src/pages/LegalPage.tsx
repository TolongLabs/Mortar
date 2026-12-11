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
import { CalendarClock } from 'lucide-react'
import { DEFAULT_PROJECT_SETTINGS, PERSONA_STAFF } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { PageContainer } from '@/components/layout/PageContainer'
import { Button } from '@/components/ui/button'
import { SelectionIsland, useRowSelection } from '@/components/ui/RowSelection'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { CARD, SMALL_SECONDARY, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { notify } from '@/components/ui/toastConfig'
import { formatDate, formatRm, formatRmCompact } from '@/components/case'
import { exportSelectedBookings } from '@/components/bookings/closedExport'
import { LegalQueueTable, legalAppointmentDate } from '@/components/legal/LegalQueueTable'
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
  onClick,
  ...props
}: ComponentProps<typeof Button> & { disabledReason?: string }) {
  const button = (
    <Button
      type="button"
      variant="secondary"
      className={cn(SMALL_SECONDARY, 'aria-disabled:cursor-not-allowed aria-disabled:text-v2-text-muted')}
      aria-disabled={disabledReason ? true : undefined}
      disabled={disabled}
      onClick={disabledReason ? undefined : onClick}
      {...props}
    />
  )
  return disabledReason ? (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{disabledReason}</TooltipContent>
    </Tooltip>
  ) : (
    button
  )
}

function SectionHeading({ title, description, id }: { title: string; description: string; id: string }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <h2 id={id} className="text-[34px] leading-10 tracking-[-0.04em]">
        {title}
      </h2>
      <p className="w-full max-w-[420px] text-[15px] leading-[22px] text-v2-text-secondary lg:ml-auto lg:text-right">
        {description}
      </p>
    </header>
  )
}

function LegalError({ initial, onRetry }: { initial: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className={cn(CARD, 'mx-2 flex flex-wrap items-center gap-3 p-4 sm:mx-6')}>
      <StatusPill tone="danger">{initial ? 'Could Not Load Your Bookings' : 'Could Not Refresh Bookings'}</StatusPill>
      <p className="flex-1 text-[15px] text-v2-text-secondary">
        {initial ? 'Try loading your bookings again.' : 'Showing the bookings from the last successful load.'}
      </p>
      <Button type="button" variant="ghost" className={SMALL_SECONDARY} onClick={onRetry}>
        Try Again
      </Button>
    </div>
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
  const noAppointmentSection = useRef<HTMLElement>(null)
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
  const project = snapshot?.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const noAppointmentRows = useMemo(() => rows.filter((r) => r.summary.daysSinceSpaSet === null), [rows])
  const appointmentSetRows = useMemo(
    () =>
      missedFirst(
        rows.filter((r) => r.summary.daysSinceSpaSet !== null),
        referenceDate
      ),
    [rows, referenceDate]
  )
  const missedCount = appointmentSetRows.filter((row) => {
    const appointment = legalAppointmentDate(row)
    return appointment && appointment < referenceDate
  }).length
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

  const bookSigning = () => {
    const section = noAppointmentSection.current
    section?.scrollIntoView({ block: 'start', behavior: 'instant' })
    const firstCheckbox = section?.querySelector<HTMLButtonElement>('[role="checkbox"][data-row-id]')
    const target = firstCheckbox ?? section
    target?.focus({ preventScroll: true })
  }

  const initialError = Boolean(error && !snapshot)
  const initialLoading = loading && !snapshot
  const noAppointmentCount = noAppointmentRows.length
  const appointmentSetCount = appointmentSetRows.length

  return (
    <PageContainer
      variant="full-bleed"
      className="@container gap-8 overflow-visible px-2 pt-2 pb-12 font-v2-sans text-v2-text"
    >
      <div data-tour="legal-header">
        <HeroCard
          image="legal"
          numeral="02"
          title="Legal"
          meta="What Is Sitting Between An Approved Loan And A Signed SPA, With Whom, And For How Long."
          stickyMeta={
            referenceDate && (
              <span className="hidden min-[440px]:inline">
                {project.projectName} · {formatDate(referenceDate)}
              </span>
            )
          }
          stats={[
            { value: initialError || initialLoading ? '·' : rows.length, label: 'awaiting spa' },
            { value: initialError || initialLoading ? '·' : flagged, label: 'past the threshold' }
          ]}
          action={initialError || initialLoading ? undefined : { label: 'Book An SPA Signing', onClick: bookSigning }}
          className="max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-2 max-sm:[&>div:last-child>div]:max-w-full max-sm:[&>div:last-child>div]:flex-wrap"
        />
      </div>

      {initialError ? (
        <LegalError initial onRetry={() => void refresh()} />
      ) : initialLoading ? (
        <div role="status" className={cn(CARD, 'mx-2 space-y-2 p-4 sm:mx-6 sm:p-6')}>
          <span className="sr-only">Loading Legal Bookings</span>
          <Skeleton className="h-10 rounded-v2-sm bg-v2-hover motion-reduce:animate-none" />
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-12 rounded-v2-sm bg-v2-hover motion-reduce:animate-none" />
          ))}
        </div>
      ) : (
        <>
          {error && <LegalError initial={false} onRetry={() => void refresh()} />}
          <section
            ref={noAppointmentSection}
            data-tour="legal-no-appointment"
            aria-labelledby="legal-no-appointment-title"
            tabIndex={-1}
            className="mx-2 scroll-mt-20 space-y-4 rounded-v2-lg focus-visible:ring-2 focus-visible:ring-v2-focus sm:mx-6"
          >
            <SectionHeading
              id="legal-no-appointment-title"
              title="No Appointment Yet"
              description={`${noAppointmentCount} ${noAppointmentCount === 1 ? 'Booking' : 'Bookings'} With An Approved Loan And No Signing Date. Days Count From Loan Approval.`}
            />
            {rows.length === 0 ? (
              <WidgetCard title="Nothing Waiting On The Lawyers">
                <div className="flex items-center gap-3">
                  <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-v2-text-muted" />
                  <p className="font-v2-serif text-[19px] leading-[27px]">
                    No Booking Is Sitting Between Loan Approval And A Signed SPA.
                  </p>
                </div>
              </WidgetCard>
            ) : noAppointmentCount === 0 ? (
              <p className={cn(CARD, 'p-6 text-[15px] text-v2-text-secondary')}>
                No Cases Waiting For An SPA Appointment To Be Scheduled.
              </p>
            ) : (
              <LegalQueueTable
                rows={noAppointmentRows}
                referenceDate={referenceDate}
                selectedIds={selectedIds}
                onToggleSelected={toggle}
                onToggleAll={toggleAll}
              />
            )}
          </section>

          {rows.length > 0 && (
            <>
              <section
                data-tour="legal-appointment-set"
                aria-labelledby="legal-appointment-set-title"
                className="mx-2 space-y-4 sm:mx-6"
              >
                <SectionHeading
                  id="legal-appointment-set-title"
                  title="Appointment Set, Not Signed"
                  description={
                    `${appointmentSetCount} ${appointmentSetCount === 1 ? 'Booking' : 'Bookings'} With A Signing Date. ` +
                    (missedCount === 1 ? '1 Date Has Already Passed.' : `${missedCount} Dates Have Already Passed.`)
                  }
                />
                {appointmentSetCount === 0 ? (
                  <p className={cn(CARD, 'p-6 text-[15px] text-v2-text-secondary')}>
                    No Cases With Scheduled Appointments Awaiting Signing.
                  </p>
                ) : (
                  <LegalQueueTable
                    rows={appointmentSetRows}
                    referenceDate={referenceDate}
                    selectedIds={selectedIds}
                    onToggleSelected={toggle}
                    onToggleAll={toggleAll}
                  />
                )}
              </section>

              <section
                data-tour="legal-panel-load"
                aria-labelledby="legal-panel-load-title"
                className="mx-2 space-y-4 sm:mx-6"
              >
                <SectionHeading
                  id="legal-panel-load-title"
                  title="Panel Load"
                  description="Bookings Awaiting An SPA, Grouped By Panel Law Firm."
                />
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                  <FirmLoadCard firms={firms} />
                  <WidgetCard title="Reading This Table">
                    <p className="font-v2-serif text-[19px] leading-[27px]">Load, not performance.</p>
                    <p className="mt-3 font-v2-serif text-[15px] leading-[22px] text-v2-text-secondary">
                      The figures show how many bookings each firm is handling, how long those bookings have been
                      waiting, and their total value. Firms were assigned to these example bookings at random, so
                      differences in waiting times tell you little about how quickly a firm works.
                    </p>
                    <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 border-t border-v2-hairline pt-4 text-[13px] leading-[18px] tabular-nums">
                      <div>
                        <dt className="text-v2-text-muted">Longest Wait</dt>
                        <dd>{longest} d</dd>
                      </div>
                      <div>
                        <dt className="text-v2-text-muted">Value Held</dt>
                        <dd>
                          {formatRmCompact(valueHeld)} ({formatRm(valueHeld)})
                        </dd>
                      </div>
                    </dl>
                  </WidgetCard>
                </div>
              </section>
            </>
          )}
          <div
            className={cn(
              '[&>div]:bottom-6 lg:[&>div]:bottom-10 [&>div]:left-[calc(100%_-_50cqw_-_8px)] lg:[&>div]:left-[calc(100%_-_50cqw_-_24px)] [&>div]:w-max [&>div]:max-w-[calc(100cqw_-_1rem)] [&>div]:flex-wrap [&>div]:rounded-v2-lg [&>div]:border-v2-glass-edge [&>div]:bg-v2-glass-float [&>div]:shadow-v2-glass',
              '[&>div>span]:text-[13px] [&>div>button:last-child]:rounded-full [&>div>button:last-child]:bg-transparent [&>div>button:last-child]:text-[12px] [&>div>button:last-child]:text-v2-text [&>div>button:last-child:hover]:bg-v2-hover'
            )}
          >
            <SelectionIsland
              count={selectedRows.length}
              label="Selected bookings actions"
              disabled={saving}
              onClear={clear}
            >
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
                {LEGAL_UPDATES.spa_appointment_set.label}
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
                {LEGAL_UPDATES.spa_signed.label}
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
                Reschedule
              </IslandAction>
              <Button
                type="button"
                variant="secondary"
                className={SMALL_SECONDARY}
                disabled={exporting || saving}
                onClick={() => void exportSelected()}
              >
                Export To Excel
              </Button>
            </SelectionIsland>
          </div>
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

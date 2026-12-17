/**
 * Bookings list route: the Loan Admin desk.
 * Every unit booking with its age, stage, who it is waiting on, financing
 * risk, buyer response and value. Stalled bookings sort first until the reader
 * chooses a sort; filters cover stage, who holds the ball, risk, stalled only
 * and the no-recent-update flag. Clicking a row opens a quick view of the case
 * over the table.
 *
 * Active / Closed (issue #23): a closed booking (`disbursed`, `cancelled` or
 * `lapsed`; `spa_signed` stays Active) never leaves the database, per the
 * 7-year retention rule (docs/TRD.md, Data Retention); it only leaves the Active list,
 * behind its own tab with its own filtered, sorted, paginated view. Closed
 * carries an Export To Excel button so a desk can pull that record out of
 * Mortar. Add Booking (issue #24) enters one booking by hand, validated the
 * same way an imported sheet row is.
 *
 * `?waitingOn=<profile id>` (a Team row) narrows the Active list to the open
 * bookings whose next move sits with that person, by the same rule Team and the
 * Manager's follow-ups use; a chip above the table names them and clears it.
 * `?stalled=1` (a Team row) opens the ledger with Stalled Only on, also chipped.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ClipboardList, Search, X } from 'lucide-react'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEMO_PROFILES,
  ballInCourt,
  currentCaseAssignee,
  nextAction,
  pickOffer,
  rankQueue,
  type ActionKind,
  type EventKind,
  type Stage,
  type Task
} from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { coverOfStep } from '@/components/chase/today'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import { nextStepFor } from '@/components/case/nextStep'
import { canPersonaOpen, usePageNumeral, usePersona, type Persona } from '@/lib/persona'
import { DESK_OF_PERSONA, RoleLabel } from '@/components/people/RoleLabel'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { formatDate, formatRm } from '@/components/case/format'
import { CARD, StatusPill } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { cn } from '@/lib/utils'
import { BookingFilters, type BookingFilter } from '@/components/bookings/BookingFilters'
import { BookingPipelineFlow, type PipelineStageId } from '@/components/bookings/BookingPipelineFlow'
import { CLOSED_STAGES, countBookingHolders } from '@/components/bookings/bookingHolders'
import { BookingsTable, type BookingRow, type Sort } from '@/components/bookings/BookingsTable'
import { alarmLevel } from '@/components/bookings/StuckAlarm'
import { BookingKindFilter } from '@/components/bookings/BookingRowAction'
import { buildClosedExportRows, downloadClosedExport, exportSelectedBookings } from '@/components/bookings/closedExport'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import { SelectionIsland, islandActionClassName, useRowSelection } from '@/components/ui/RowSelection'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/DropdownMenu'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/components/ui/toastConfig'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { deleteBooking, fetchTellContext, postTask, type TellContext } from '@/lib/api'
import { waitingOnTask } from '@/components/bookings/WaitingOn'

type View = 'active' | 'closed'

const SORT_OPTIONS = [
  { label: 'Most Important First', sort: null },
  { label: 'Stalled Bookings First', sort: { key: 'stalled', dir: 'desc' } },
  { label: 'Oldest Bookings First', sort: { key: 'age', dir: 'desc' } },
  { label: 'Recent Bookings First', sort: { key: 'age', dir: 'asc' } },
  { label: 'Highest Risk First', sort: { key: 'risk', dir: 'desc' } },
  { label: 'Lowest Risk First', sort: { key: 'risk', dir: 'asc' } },
  { label: 'Highest Value First', sort: { key: 'value', dir: 'desc' } },
  { label: 'Lowest Value First', sort: { key: 'value', dir: 'asc' } }
] satisfies { label: string; sort: Sort }[]

// Scope the shared strip's colours to this page's surfaces and states.
const HOLDER_STRIP =
  'rounded-v2-lg border-v2-hairline bg-v2-surface [--accent:var(--v2-hover)] [--background:var(--v2-surface)] [--border:var(--v2-hairline)] [--card:var(--v2-surface)] [--foreground:var(--v2-text)] [--muted:var(--v2-surface-muted)] [--muted-foreground:var(--v2-text-muted)] [--primary:var(--v2-primary)] [--primary-foreground:var(--v2-on-primary)] [--status-danger:var(--v2-danger-fg)] [--status-danger-bg:var(--v2-danger-bg)] [--status-danger-fg:var(--v2-danger-fg)] [&_button[aria-pressed]]:rounded-v2-sm [&_button[aria-pressed=true]]:bg-v2-tint-lavender motion-reduce:[&_svg]:transition-none'

/** Resolved for the "live" count: every closed stage plus `spa_signed`, which
 * stays on the Active tab but no longer counts as live. Derived from
 * `CLOSED_STAGES` so the two sets cannot drift apart (issue L13). */
const RESOLVED_STAGES = new Set<Stage>(['spa_signed', ...CLOSED_STAGES])

const ALL_STAGES = Object.keys(STAGE_LABELS) as Stage[]

/** The stages each tab can actually show, so the Stage filter never offers one
 * the current tab has zero of (issue M10). */
const STAGES_BY_VIEW: Record<View, Stage[]> = {
  active: ALL_STAGES.filter((s) => !CLOSED_STAGES.has(s)),
  closed: ALL_STAGES.filter((s) => CLOSED_STAGES.has(s))
}

type Row = BookingRow & { stalled: boolean; live: boolean; closed: boolean }

/**
 * Default holder filter in the pipeline strip based on active persona. Sales
 * Admin coordinates every booking to a signed SPA, so their ledger opens on
 * every holder: a search for a unit now with the solicitor must find it. Manager
 * oversees every desk, so the same unfiltered view applies.
 */
function defaultHolderForPersona(persona: Persona): PipelineStageId | null {
  if (persona === 'sales-admin' || persona === 'manager') return null
  if (persona === 'legal-admin') return 'solicitor'
  return 'bank'
}

export function BookingsPage() {
  const numeral = usePageNumeral('/bookings')
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  const [searchParams, setSearchParams] = useSearchParams()
  const waitingOn = DEMO_PROFILES.find((p) => p.id === searchParams.get('waitingOn')) ?? null
  const clearWaitingOn = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('waitingOn')
        return next
      },
      { replace: true }
    )
  // `?stalled=1` (Team's Stalled Booking Value) opens the ledger with Stalled Only on.
  const stalledLink = searchParams.get('stalled') === '1'
  const clearStalledLink = () => {
    setFilter((prev) => ({ ...prev, stalledOnly: false }))
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete('stalled')
        return next
      },
      { replace: true }
    )
  }
  const [filter, setFilter] = useState<BookingFilter>({
    stage: 'all',
    risk: 'all',
    stalledOnly: stalledLink,
    unknownOnly: false
  })
  const [kind, setKind] = useState<ActionKind | 'all'>('all')
  // Offers and bankers sharpen the next action; without them (or if the call fails) the rule wording is used.
  const [tell, setTell] = useState<TellContext | null>(null)
  useEffect(() => {
    let live = true
    fetchTellContext()
      .then((context) => live && setTell(context))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  const [view, setView] = useState<View>('active')
  const [exporting, setExporting] = useState(false)
  const [search, setSearch] = useState('')
  const { selectedIds, toggle, toggleAll, clear } = useRowSelection()
  const [bulkWorking, setBulkWorking] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [stripHolder, setStripHolder] = useState<PipelineStageId | null>(() =>
    waitingOn ? null : defaultHolderForPersona(persona)
  )
  const lastPersonaRef = useRef(persona)

  useEffect(() => {
    if (lastPersonaRef.current !== persona) {
      lastPersonaRef.current = persona
      setStripHolder(defaultHolderForPersona(persona))
    }
  }, [persona])

  const confirmedKinds = useMemo(() => {
    const map = new Map<string, Set<EventKind>>()
    for (const event of snapshot?.events ?? []) {
      if (event.status !== 'confirmed') continue
      const set = map.get(event.bookingId) ?? new Set<EventKind>()
      set.add(event.kind)
      map.set(event.bookingId, set)
    }
    return map
  }, [snapshot])

  const signalsByBooking = useMemo(() => new Map((snapshot?.signals ?? []).map((s) => [s.bookingId, s])), [snapshot])

  /** Each booking's open tasks, for the quick view and bulk task action. */
  const openTasksByBooking = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const task of snapshot?.tasks ?? []) {
      if (task.status === 'open') map.set(task.bookingId, [...(map.get(task.bookingId) ?? []), task])
    }
    return map
  }, [snapshot])

  /** The open offer to chase (`pickOffer`: soonest end date, undated last, ended ones ignored), with the bankers. */
  const factsFor = useCallback(
    (bookingId: string, today: string) => {
      if (!tell) return undefined
      const picked = pickOffer(tell.offers[bookingId] ?? [], today)
      return { offerAcceptBy: picked?.acceptBy ?? null, offerBank: picked?.bank ?? null, bankers: tell.bankers }
    },
    [tell]
  )

  const rows = useMemo<Row[]>(() => {
    if (!snapshot) return []
    const bookingsById = new Map(snapshot.bookings.map((b) => [b.id, b]))
    return cases
      .map((summary): Row | null => {
        const booking = bookingsById.get(summary.bookingId)
        if (!booking) return null
        const stalled = summary.stallReasons.length > 0
        const live = !RESOLVED_STAGES.has(summary.stage) && summary.bookingAgeDays < 30
        const closed = CLOSED_STAGES.has(summary.stage)
        return {
          booking,
          summary,
          signals: signalsByBooking.get(booking.id) ?? null,
          confirmedKinds: confirmedKinds.get(booking.id) ?? new Set<EventKind>(),
          ...coverOfStep(
            openTasksByBooking.get(booking.id) ?? [],
            booking,
            nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
          ),
          action: nextAction(
            summary,
            booking,
            snapshot.meta.referenceDate,
            factsFor(booking.id, snapshot.meta.referenceDate)
          ),
          stalled,
          live,
          closed
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)
  }, [snapshot, cases, confirmedKinds, signalsByBooking, openTasksByBooking, factsFor])

  // The default order: what to do next ranks the list (urgency, then value, then booking id), not days stalled.
  const importanceRank = useMemo(
    () => new Map(rankQueue(rows.flatMap((r) => (r.action ? [r.action] : []))).map((a, i) => [a.bookingId, i])),
    [rows]
  )

  // Active and Closed are two separate ledgers sharing one filter/sort state
  // (issue #23): a closed booking is never deleted, per the 7-year retention
  // rule, it just stops showing on the Active list.
  const { activeRows, closedRows } = useMemo(() => {
    const activeRows: Row[] = []
    const closedRows: Row[] = []
    for (const r of rows) (r.closed ? closedRows : activeRows).push(r)
    return { activeRows, closedRows }
  }, [rows])
  const viewRows = view === 'active' ? activeRows : closedRows

  const pipelineCounts = useMemo(() => countBookingHolders(activeRows.map((r) => r.summary)), [activeRows])

  const [sort, setSort] = useState<Sort>(null)

  const visible = useMemo(
    () =>
      viewRows.filter((r) => {
        if (filter.stage !== 'all' && r.summary.stage !== filter.stage) return false
        if (filter.risk !== 'all' && r.summary.risk.level !== filter.risk) return false
        if (filter.stalledOnly && !r.stalled) return false
        if (filter.unknownOnly && !r.summary.unknown) return false
        if (kind !== 'all' && r.action?.kind !== kind) return false
        if (waitingOn && (view !== 'active' || currentCaseAssignee(r.booking, r.summary)?.id !== waitingOn.id))
          return false

        const needle = search.trim().toLocaleLowerCase()
        if (needle) {
          const text = [
            r.booking.unit,
            r.booking.buyer.name,
            r.booking.id,
            r.booking.legalFirm,
            ...r.summary.applications.map((application) => application.bank)
          ]
            .join(' ')
            .toLocaleLowerCase()
          if (!text.includes(needle)) return false
        }

        if (view === 'active' && stripHolder) {
          if (stripHolder === 'spa') {
            if (!r.summary.spaSigned && r.summary.stage !== 'spa_signed') return false
          } else {
            const bic = ballInCourt(r.summary)
            if (bic.holder !== stripHolder) return false
          }
        }

        return true
      }),
    [viewRows, filter, kind, view, stripHolder, search, waitingOn]
  )

  // Applied after filtering so the sort acts on what the reader can see.
  const sorted = useMemo(() => {
    if (!sort)
      return [...visible].sort(
        (a, b) => (importanceRank.get(a.booking.id) ?? Infinity) - (importanceRank.get(b.booking.id) ?? Infinity)
      )
    if (sort.key === 'stalled')
      return [...visible].sort(
        (a, b) =>
          Number(b.stalled) - Number(a.stalled) ||
          Number(b.live) - Number(a.live) ||
          b.summary.daysSinceEvidence - a.summary.daysSinceEvidence ||
          a.booking.id.localeCompare(b.booking.id)
      )
    const RISK_ORDER = { low: 0, medium: 1, high: 2 } as const
    const value = (r: (typeof visible)[number]) =>
      sort.key === 'age'
        ? r.summary.bookingAgeDays
        : sort.key === 'value'
          ? r.booking.priceRm
          : RISK_ORDER[r.summary.risk.level]
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...visible].sort((a, b) => (value(a) - value(b)) * dir || a.booking.id.localeCompare(b.booking.id))
  }, [visible, sort, importanceRank])

  const stats = useMemo(
    () => ({
      stalled: rows.filter((r) => r.stalled).length,
      unknown: rows.filter((r) => r.summary.unknown).length
    }),
    [rows]
  )

  const alarmSummary = useMemo(() => {
    let stuck = 0
    let slow = 0
    let rmWaiting = 0
    for (const r of activeRows) {
      const level = alarmLevel(r.summary)
      if (level === 'stuck') {
        stuck++
        rmWaiting += r.booking.priceRm
      } else if (level === 'slow') {
        slow++
        rmWaiting += r.booking.priceRm
      }
    }
    return { stuck, slow, unitsHeld: activeRows.length, rmWaiting }
  }, [activeRows])

  const { pageRows, pagination } = usePagination(sorted)

  /** A re-sort returns to page one, for the same reason a filter change does. */
  const changeSort = (next: Sort) => {
    setSort(next)
    pagination.onPageChange(1)
  }

  /** A changed filter always returns the table to page one. */
  const applyFilter = (next: BookingFilter) => {
    setFilter(next)
    clear()
    pagination.onPageChange(1)
  }

  /** Switching Active/Closed always returns the table to page one, same as a
   * filter change; the Stage filter resets too, since a stage from the other
   * tab would just show a confusing "0 Of N" (issue M10). */
  const changeView = (next: View) => {
    setView(next)
    clear()
    setFilter((prev) => (prev.stage === 'all' ? prev : { ...prev, stage: 'all' }))
    pagination.onPageChange(1)
  }

  const changeHolder = (next: PipelineStageId | null) => {
    setStripHolder(next)
    clear()
    pagination.onPageChange(1)
  }

  // Export To Excel (issue #23) takes exactly what Closed is currently
  // showing, filtered and sorted, before pagination, never IC or phone.
  const exportClosed = async () => {
    if (!snapshot) return
    setExporting(true)
    try {
      const exportRows = buildClosedExportRows(
        sorted.map((r) => ({ booking: r.booking, summary: r.summary })),
        snapshot.events
      )
      await downloadClosedExport(exportRows, snapshot.meta.referenceDate)
    } catch {
      notify.error('Could Not Export The Closed Cases. Try Again.')
    } finally {
      setExporting(false)
    }
  }

  const selectedRows = rows.filter((row) => selectedIds.includes(row.booking.id))
  const createSelectedTasks = async () => {
    if (!snapshot) return
    setBulkWorking(true)
    try {
      const tasks = selectedRows.flatMap((row) => {
        const task = waitingOnTask(row.booking, row.summary, snapshot.meta.referenceDate)
        return task && !row.openTask ? [task] : []
      })
      await Promise.all(tasks.map((task) => postTask(task)))
      notify.success(`${tasks.length} Tasks Created`, { href: '/bookings' })
      clear()
      await refresh()
    } catch {
      notify.error('Could Not Create All Tasks. Try Again.')
    } finally {
      setBulkWorking(false)
    }
  }

  const exportSelected = async () => {
    if (!snapshot) return
    setBulkWorking(true)
    try {
      await exportSelectedBookings(selectedRows, snapshot.events, snapshot.meta.referenceDate, downloadClosedExport)
    } catch {
      notify.error('Could Not Export The Selected Bookings. Try Again.')
    } finally {
      setBulkWorking(false)
    }
  }

  const deleteSelected = async () => {
    if (selectedRows.length === 0) return
    setConfirmDelete(false)
    setBulkWorking(true)
    try {
      const outcomes = await Promise.allSettled(selectedRows.map((row) => deleteBooking(row.booking.id, profile.name)))
      const removed = outcomes.filter((outcome) => outcome.status === 'fulfilled').length
      const refused = outcomes.length - removed
      if (removed > 0) notify.success(`${removed} Bookings Deleted`, { href: '/bookings' })
      if (refused > 0)
        notify.error(`${refused} Bookings Could Not Be Deleted Because They Have Transaction Or Progression Data.`)
      clear()
      await refresh()
    } catch {
      notify.error('Could Not Delete The Selected Bookings. Try Again.')
    } finally {
      setBulkWorking(false)
    }
  }

  const project = snapshot?.bookings[0]?.project ?? DEFAULT_PROJECT_SETTINGS.projectName
  const meta = (
    <>
      <span className="mr-3">{project}</span>
      {snapshot && formatDate(snapshot.meta.referenceDate)}
    </>
  )
  const currentSort = SORT_OPTIONS.find((option) => option.sort?.key === sort?.key && option.sort?.dir === sort?.dir)!
  const initialLoading = loading && !snapshot

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-2 pt-2 pb-12 font-v2-sans text-v2-text">
      <HeroCard
        image="bookings"
        numeral={numeral}
        title="Bookings"
        meta={meta}
        stickyMeta={<span className="max-sm:hidden">{meta}</span>}
        stats={
          snapshot
            ? [
                { label: 'stalled', value: stats.stalled },
                { label: 'no update 10+ days', value: stats.unknown }
              ]
            : []
        }
        action={canPersonaOpen(persona, '/import') ? { label: 'New Booking', to: '/import?tab=type' } : undefined}
        className="max-sm:[&_div:has(>h1)]:flex-col max-sm:[&_div:has(>h1)]:items-start max-sm:[&_div:has(>h1)]:gap-2 max-sm:[&_dl]:gap-3"
      />

      <section
        aria-labelledby="all-bookings"
        aria-busy={initialLoading}
        className="flex min-w-0 flex-col gap-4 px-2 sm:px-6"
      >
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <h2 id="all-bookings" className="text-[34px] leading-10 tracking-[-0.04em]">
            All Bookings
          </h2>
          <p className="max-w-[420px] text-[15px] leading-[22px] text-v2-text-secondary sm:ml-auto sm:text-right">
            Every unit booking, from reservation through to SPA signing.
          </p>
        </header>

        {initialLoading ? (
          <div className={cn(CARD, 'space-y-4 p-4')} role="status" aria-label="Loading Bookings">
            <Skeleton className="h-10 rounded-v2-sm bg-v2-surface-muted motion-reduce:animate-none" />
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12 rounded-v2-sm bg-v2-hover motion-reduce:animate-none" />
            ))}
          </div>
        ) : error && !snapshot ? (
          <div className={cn(CARD, 'flex flex-col items-center gap-3 p-8 text-center')} role="alert">
            <h3 className="text-[17px] font-medium">Bookings Could Not Load</h3>
            <p className="text-[15px] text-v2-text-secondary">{error}</p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void refresh()}>
              Try Again
            </Button>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-v2-sm bg-v2-danger-bg px-4 py-2 text-[13px] text-v2-danger-fg"
              >
                <span>Could Not Refresh. Showing The Last Loaded Data.</span>
                <Button type="button" variant="secondary" size="sm" onClick={() => void refresh()}>
                  Try Again
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-[300px] max-w-full">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-v2-text-muted"
                />
                <Input
                  data-tour="bookings-search"
                  aria-label="Search bookings"
                  placeholder="Search"
                  value={search}
                  onChange={(event) => {
                    clear()
                    setSearch(event.target.value)
                    pagination.onPageChange(1)
                  }}
                  className="h-10 rounded-full border-v2-hairline bg-v2-surface pl-9 text-v2-text placeholder:text-v2-text-muted focus:border-v2-focus focus:ring-v2-focus"
                />
              </div>
              <BookingFilters
                filter={filter}
                onChange={applyFilter}
                stages={STAGES_BY_VIEW[view]}
                view={view}
                onViewChange={changeView}
                activeCount={activeRows.length}
                closedCount={closedRows.length}
                onExportClosed={exportClosed}
                exporting={exporting}
                exportDisabled={sorted.length === 0}
                holder={stripHolder}
                onHolderChange={changeHolder}
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="ml-auto">
                    Sort: {currentSort.label}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="motion-reduce:animate-none">
                  <DropdownMenuRadioGroup
                    value={currentSort.label}
                    onValueChange={(label) => changeSort(SORT_OPTIONS.find((option) => option.label === label)!.sort)}
                  >
                    {SORT_OPTIONS.map(({ label }) => (
                      <DropdownMenuRadioItem key={label} value={label} className="rounded-v2-xs focus:bg-v2-hover">
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <BookingKindFilter
              value={kind}
              onChange={(next) => {
                clear()
                setKind(next)
                pagination.onPageChange(1)
              }}
            />

            {view === 'active' && (
              <div data-tour="booking-holder">
                <BookingPipelineFlow
                  className={HOLDER_STRIP}
                  counts={pipelineCounts}
                  selection={{ stageId: stripHolder }}
                  onSelect={({ stageId }) => changeHolder(stageId)}
                  onClear={() => changeHolder(null)}
                />
              </div>
            )}

            {waitingOn && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-v2-text-muted">Follow-Up Owner</span>
                <RoleLabel desk={DESK_OF_PERSONA[waitingOn.persona]} />
                <span className="font-medium">{waitingOn.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={clearWaitingOn}>
                  <X aria-hidden="true" className="size-4" />
                  Clear
                </Button>
              </div>
            )}

            {stalledLink && filter.stalledOnly && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">Stalled Only</span>
                <Button type="button" variant="ghost" size="sm" onClick={clearStalledLink}>
                  <X aria-hidden="true" className="size-4" />
                  Clear
                </Button>
              </div>
            )}

            <div className={cn(CARD, 'min-w-0 p-4')}>
              {view === 'active' && (
                <section
                  aria-label="Booking Alarm Summary"
                  className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-v2-hairline px-1 pb-3 text-[14px] font-medium tabular-nums"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusPill tone="danger">{alarmSummary.stuck} Stuck</StatusPill>
                    <StatusPill tone="warning">{alarmSummary.slow} Slow</StatusPill>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-v2-text-secondary">
                    <span>
                      <span className="text-v2-text-muted">Units Held</span>{' '}
                      <span className="font-medium text-v2-text">{alarmSummary.unitsHeld}</span>
                    </span>
                    <span>
                      <span className="text-v2-text-muted">RM Waiting</span>{' '}
                      <span className="font-medium text-v2-text">{formatRm(alarmSummary.rmWaiting)}</span>
                    </span>
                  </div>
                </section>
              )}
              {visible.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
                  <ClipboardList
                    aria-hidden="true"
                    className="size-10 rounded-v2-sm bg-v2-surface-muted p-2.5 text-v2-text-muted"
                  />
                  <h3 className="text-[17px] font-medium">
                    {view === 'closed' ? 'No Closed Bookings Match' : 'No Bookings Match'}
                  </h3>
                  <p className="max-w-md text-[15px] text-v2-text-secondary">
                    {view === 'closed'
                      ? 'Try Clearing The Stage Or Risk Filters, Or Choose Active.'
                      : 'Try Clearing Your Search Or Changing The Filters.'}
                  </p>
                </div>
              ) : (
                <>
                  <BookingsTable
                    rows={pageRows}
                    sort={sort}
                    selectedIds={selectedIds}
                    onToggleSelected={toggle}
                    onToggleAll={(checked) =>
                      toggleAll(
                        pageRows.map((row) => row.booking.id),
                        checked
                      )
                    }
                  />
                  <Pagination {...pagination} />
                </>
              )}
              <p className="px-4 pt-3 text-right text-[13px] text-v2-text-muted tabular-nums">
                {visible.length === viewRows.length
                  ? `${viewRows.length} Bookings`
                  : `${visible.length} Of ${viewRows.length} Bookings`}
              </p>
            </div>
          </>
        )}
      </section>
      {!initialLoading && (snapshot || !error) && (
        <>
          <SelectionIsland count={selectedIds.length} label="Selected bookings actions" onClear={clear}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={`${islandActionClassName} text-v2-danger-fg hover:text-v2-danger-fg`}
              disabled={bulkWorking}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={islandActionClassName}
              disabled={bulkWorking}
              onClick={() => void createSelectedTasks()}
            >
              Create Tasks
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={islandActionClassName}
              disabled={bulkWorking}
              onClick={() => void exportSelected()}
            >
              Export To Excel
            </Button>
          </SelectionIsland>
          <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete Selected Bookings?</DialogTitle>
                <DialogDescription>
                  Delete {selectedRows.length} selected booking{selectedRows.length === 1 ? '' : 's'}? Any booking with
                  transaction or progression data will be retained and reported.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" disabled={bulkWorking} onClick={() => void deleteSelected()}>
                  Delete Bookings
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  )
}

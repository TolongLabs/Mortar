import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction
} from 'react'
import {
  AlertTriangle,
  Banknote,
  BellRing,
  Plus,
  RefreshCw,
  SearchX,
  Send,
  SlidersHorizontal,
  Users
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { teamSummary } from '@mortar/core'
import type { CaseSummary, EventKind, NextActionSuggestion, OwnerRole, RiskLevel, Task } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { fetchNextAction, postTask, updateTask, type TaskCloseOut } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'
import { PageContainer } from '@/components/layout/PageContainer'
import { Button } from '@/components/ui/button'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import {
  IslandAction,
  SelectionIsland,
  bulkFailureMessage,
  focusNextCheckboxOrHeading,
  runBulk,
  useRowSelection
} from '@/components/ui/RowSelection'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CaseQuickView } from '@/components/bookings/CaseQuickView'
import { readingsByBooking } from '@/components/bookings/MessagesPanel'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { quickViewRow } from '@/components/bookings/quickViewRow'
import { ChaseCard } from '@/components/chase/ChaseCard'
import {
  BusiestDesk,
  FollowUpsSent,
  RecentBookings,
  TasksShortcut,
  TodayOverview,
  ViewHeader,
  YourTasks
} from '@/components/chase/TodayRail'
import { Worklist } from '@/components/chase/worklist'
import {
  assignedTasksFor,
  defaultOwnerFilter,
  coverOfStep,
  dueTodayCount,
  matchesSuggestedTask,
  headlineFor,
  missedAppointment
} from '@/components/chase/today'
import { ManagerCard } from '@/components/manager/ManagerCard'
import { managerQueue } from '@/components/manager/managerQueue'
import { NEXT_ACTION_LABELS, ownerName as resolveOwnerName } from '@/components/chase/chase'
import { formatRm, formatRmCompact } from '@/components/case'
import { nextStepFor, stepToTask, type NextStep } from '@/components/case/nextStep'
import { PERSONA_DESK_ROLE, usePersona } from '@/lib/persona'
import { HeroCard } from '@/components/v2/HeroCard'
import { RoleOverview } from '@/components/overview/RoleOverview'
import { OverviewSuggested } from '@/components/overview/Suggested'
import { decisionItem, personalQueue } from '@/components/overview/queue'

const RISK_OPTIONS: { value: 'all' | RiskLevel; label: string }[] = [
  { value: 'all', label: 'All Risk' },
  { value: 'low', label: 'Low Risk' },
  { value: 'medium', label: 'Medium Risk' },
  { value: 'high', label: 'High Risk' }
]

const OWNER_OPTIONS: { value: 'all' | OwnerRole; label: string }[] = [
  { value: 'all', label: 'All Desks' },
  { value: 'sales', label: 'Sales' },
  { value: 'sales_admin', label: 'Sales Admin' },
  { value: 'loan_admin', label: 'Loan Admin' },
  { value: 'legal', label: 'Legal Admin' }
]

/** The Manager's desks: a follow-up always goes to a person on one of these. */
const MANAGER_DESK_OPTIONS: { value: 'all' | OwnerRole; label: string }[] = [
  { value: 'all', label: 'All Desks' },
  { value: 'sales_admin', label: 'Sales Admin' },
  { value: 'loan_admin', label: 'Loan Admin' },
  { value: 'legal', label: 'Legal Admin' }
]

/** Creation time is optional for old/imported rows. Booking dates are not a substitute. */
function createdWithinLastSevenDays(createdAt: string | null | undefined, referenceDate: string): boolean {
  if (!createdAt || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(createdAt)) return false
  const createdDate = createdAt.slice(0, 10)
  const reference = new Date(`${referenceDate}T00:00:00Z`)
  const created = new Date(`${createdDate}T00:00:00Z`)
  if (Number.isNaN(reference.getTime()) || Number.isNaN(created.getTime())) return false
  const firstDate = new Date(reference)
  firstDate.setUTCDate(firstDate.getUTCDate() - 6)
  return created >= firstDate && created <= reference
}

function AdminToday({ all }: { all: boolean }) {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  // The persona's own desk, as the owner role its staff member works under.
  const deskRole = PERSONA_DESK_ROLE[persona]
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all')
  const [ownerFilter, setOwnerFilter] = useState<'all' | OwnerRole>(() => defaultOwnerFilter(persona))
  const [view, setView] = useState<AdminView>('actions')
  const [mineOnly, setMineOnly] = useState(true)
  const [inspecting, setInspecting] = useState<string | null>(null)
  const [live, setLive] = useState<Record<string, NextActionSuggestion>>({})
  const [creating, setCreating] = useState<ReadonlySet<string>>(new Set())
  const [completing, setCompleting] = useState<ReadonlySet<string>>(new Set())
  const [sendingTasks, setSendingTasks] = useState(false)
  const [suggestingSelected, setSuggestingSelected] = useState(false)
  const bulkBusy = sendingTasks || suggestingSelected
  const actionsSectionRef = useRef<HTMLElement>(null)
  const pendingFocusRef = useRef<{ orderedIds: string[]; removedIds: string[] } | null>(null)

  const bookings = useMemo(() => new Map((snapshot?.bookings ?? []).map((b) => [b.id, b])), [snapshot])
  const caseMap = useMemo(() => new Map(cases.map((c) => [c.bookingId, c])), [cases])
  const suggestions = useMemo(() => {
    const map = new Map((snapshot?.nextActions ?? []).map((s) => [s.bookingId, s]))
    for (const [id, s] of Object.entries(live)) map.set(id, s)
    return map
  }, [snapshot, live])

  const steps = useMemo(() => {
    const map = new Map<string, ReturnType<typeof nextStepFor>>()
    for (const summary of cases) {
      const booking = bookings.get(summary.bookingId)
      if (!booking) continue
      map.set(summary.bookingId, nextStepFor(booking, summary, NEXT_ACTION_LABELS, suggestions.get(summary.bookingId)))
    }
    return map
  }, [cases, bookings, suggestions])

  /** Bookings with evidence waiting for a person to confirm it. One
   * confirmation can clear a stall outright, so they lead the queue. */
  const awaitingReview = useMemo(
    () => new Set((snapshot?.events ?? []).filter((e) => e.status === 'provisional').map((e) => e.bookingId)),
    [snapshot]
  )

  /** The queue ranks by what clears a stall soonest: a missed SPA appointment
   * first, since its slot is already lost, then evidence awaiting review, then
   * how long each case has sat still, then by booking price, then by age.
   * Jev's urgency score is not in it: asking Jev must never move a card, or
   * the queue reshuffles under the person reading it. */
  const stalled = useMemo(() => {
    // The owner filter's match for a case is the desk that makes its next step.
    const ownerFor = (c: CaseSummary): OwnerRole | undefined => steps.get(c.bookingId)?.defaultStep.ownerRole
    return cases
      .filter((c) => c.stallReasons.length > 0)
      .filter((c) => riskFilter === 'all' || c.risk.level === riskFilter)
      .filter((c) => ownerFilter === 'all' || ownerFor(c) === ownerFilter)
      .sort(
        (a, b) =>
          Number(missedAppointment(b.stallReasons)) - Number(missedAppointment(a.stallReasons)) ||
          Number(awaitingReview.has(b.bookingId)) - Number(awaitingReview.has(a.bookingId)) ||
          b.daysSinceEvidence - a.daysSinceEvidence ||
          (bookings.get(b.bookingId)?.priceRm ?? 0) - (bookings.get(a.bookingId)?.priceRm ?? 0) ||
          b.bookingAgeDays - a.bookingAgeDays
      )
  }, [cases, riskFilter, ownerFilter, steps, bookings, awaitingReview])

  const readings = useMemo(() => readingsByBooking(snapshot), [snapshot])
  /** Live cases with a reading to review but no stall rule yet: listed after the stalled ones, never counted as stalled. */
  const reviewOnly = useMemo(
    () =>
      cases
        .filter(
          (c) =>
            c.stallReasons.length === 0 &&
            readings.has(c.bookingId) &&
            !['spa_signed', 'disbursed', 'cancelled', 'lapsed'].includes(c.stage) &&
            (riskFilter === 'all' || c.risk.level === riskFilter) &&
            (ownerFilter === 'all' || steps.get(c.bookingId)?.defaultStep.ownerRole === ownerFilter)
        )
        .sort((a, b) => a.bookingId.localeCompare(b.bookingId)),
    [cases, readings, riskFilter, ownerFilter, steps]
  )
  const allStalled = useMemo(() => cases.filter((c) => c.stallReasons.length > 0), [cases])
  const openTasks = useMemo(() => (snapshot?.tasks ?? []).filter((t) => t.status === 'open'), [snapshot])
  const assignedTasks = useMemo(() => assignedTasksFor(openTasks, profile), [openTasks, profile])

  const headline = headlineFor(ownerFilter, deskRole, stalled.length)
  const dueToday = snapshot ? dueTodayCount(assignedTasks, snapshot.meta.referenceDate) : 0

  /** Each booking's open tasks. */
  const openTasksByBooking = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const task of openTasks) map.set(task.bookingId, [...(map.get(task.bookingId) ?? []), task])
    return map
  }, [openTasks])

  /** A recommendation is useful only if the same action is not already open. */
  const recommended = useMemo(
    () =>
      stalled.filter((c) => {
        const proposed = steps.get(c.bookingId)?.defaultStep
        const booking = bookings.get(c.bookingId)
        return proposed && booking && !openTasks.some((task) => matchesSuggestedTask(task, booking, proposed))
      }),
    [stalled, steps, openTasks, bookings]
  )

  const actionRows = useMemo(() => [...recommended, ...reviewOnly], [recommended, reviewOnly])
  const { pageRows: actionPageRows, pagination: actionPagination } = usePagination(actionRows)
  const { selectedIds: rawSelectedIds, toggle, toggleAll, clear } = useRowSelection()

  const coverMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof coverOfStep>>()
    for (const summary of actionRows) {
      const booking = bookings.get(summary.bookingId)
      const next = steps.get(summary.bookingId)
      if (!booking || !next) continue
      map.set(
        summary.bookingId,
        coverOfStep(openTasksByBooking.get(summary.bookingId) ?? [], booking, next.defaultStep)
      )
    }
    return map
  }, [actionRows, bookings, steps, openTasksByBooking])

  const selectableIds = useMemo(() => new Set(actionRows.map((c) => c.bookingId)), [actionRows])
  const selectedIds = useMemo(
    () => rawSelectedIds.filter((id) => selectableIds.has(id)),
    [rawSelectedIds, selectableIds]
  )
  const selectedActions = useMemo(
    () => actionRows.filter((c) => selectedIds.includes(c.bookingId)),
    [actionRows, selectedIds]
  )
  const anySelectedCovered = useMemo(
    () => selectedActions.some((c) => coverMap.get(c.bookingId)?.openTask !== null),
    [selectedActions, coverMap]
  )
  const pageSelectableIds = useMemo(() => actionPageRows.map((c) => c.bookingId), [actionPageRows])
  const allPageSelected = pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedIds.includes(id))
  const somePageSelected = !allPageSelected && pageSelectableIds.some((id) => selectedIds.includes(id))
  const firstSelectableId = pageSelectableIds[0] ?? null

  const latestActionsRef = useRef({ snapshot, bookings, steps, coverMap, selectableIds, suggestions })
  useEffect(() => {
    latestActionsRef.current = { snapshot, bookings, steps, coverMap, selectableIds, suggestions }
  })

  useEffect(() => {
    if (view !== 'actions' || bulkBusy || !pendingFocusRef.current) return
    const { orderedIds, removedIds } = pendingFocusRef.current
    pendingFocusRef.current = null
    focusNextCheckboxOrHeading(actionsSectionRef.current, orderedIds, removedIds, 'today-queue-heading')
  }, [view, bulkBusy])

  const applyFilters = (risk: 'all' | RiskLevel, owner: 'all' | OwnerRole) => {
    pendingFocusRef.current = null
    setRiskFilter(risk)
    setOwnerFilter(owner)
    actionPagination.onPageChange(1)
    clear()
  }

  const switchView = (next: AdminView) => {
    pendingFocusRef.current = null
    setView(next)
    clear()
  }

  const recentBookings = useMemo(() => {
    if (!snapshot) return []
    return snapshot.bookings
      .filter((b) => createdWithinLastSevenDays(b.createdAt, snapshot.meta.referenceDate))
      .sort((a, b) => {
        const dateA = a.createdAt ?? ''
        const dateB = b.createdAt ?? ''
        return dateB.localeCompare(dateA) || a.id.localeCompare(b.id)
      })
  }, [snapshot])

  const valueAtRisk = allStalled.reduce((sum, c) => sum + (bookings.get(c.bookingId)?.priceRm ?? 0), 0)

  /** The confirmed evidence kinds per booking, for the case panel's journey. */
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

  /** The row the case panel shows, built the way `/bookings` builds it. */
  const quickViewCase = useMemo((): BookingRow | null => {
    if (!inspecting) return null
    const booking = bookings.get(inspecting)
    const summary = cases.find((c) => c.bookingId === inspecting)
    if (!booking || !summary) return null
    return {
      booking,
      summary,
      signals: null,
      confirmedKinds: confirmedKinds.get(booking.id) ?? new Set<EventKind>(),
      ...coverOfStep(
        openTasksByBooking.get(booking.id) ?? [],
        booking,
        nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
      )
    }
  }, [inspecting, bookings, cases, confirmedKinds, openTasksByBooking])

  const setFlag = (set: Dispatch<SetStateAction<ReadonlySet<string>>>, id: string, on: boolean) =>
    set((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  /** Raises whichever step the person picked from the expanded alternative action. */
  const createTask = async (bookingId: string, step: NextStep) => {
    const booking = bookings.get(bookingId)
    if (!booking || !snapshot) return
    if (openTasks.some((task) => matchesSuggestedTask(task, booking, step))) return
    const pageIdsBefore = [...pageSelectableIds]
    setFlag(setCreating, bookingId, true)
    try {
      await postTask(
        stepToTask(step, booking, snapshot.meta.referenceDate, {
          daysUntilDue: 0,
          origin: suggestions.get(bookingId)?.action.value === step.action ? 'jev' : 'staff'
        })
      )
      notify.success(`Task created for ${bookingId}: ${step.label}`)
      await refresh()
      focusNextCheckboxOrHeading(actionsSectionRef.current, pageIdsBefore, [bookingId], 'today-queue-heading')
    } catch (e) {
      notify.error(e instanceof Error ? e.message : 'Could Not Create The Task. Try Again.')
    } finally {
      setFlag(setCreating, bookingId, false)
    }
  }

  const createSelected = async () => {
    if (bulkBusy || anySelectedCovered || selectedActions.length === 0 || !snapshot) return
    const batch = selectedActions
      .map((summary) => {
        const booking = bookings.get(summary.bookingId)
        const step = steps.get(summary.bookingId)?.defaultStep
        if (!booking || !step) return null
        return {
          bookingId: summary.bookingId,
          booking,
          step,
          recipient: resolveOwnerName(step.ownerRole, booking)
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
    if (batch.length === 0) return
    const pageIdsBefore = [...pageSelectableIds]
    setSendingTasks(true)
    let failure: unknown = null
    try {
      const { done, failed, unknown } = await runBulk(
        batch,
        async (item) => {
          const latest = latestActionsRef.current
          const latestBooking = latest.bookings.get(item.bookingId)
          const latestStep = latest.steps.get(item.bookingId)?.defaultStep
          const latestCover = latest.coverMap.get(item.bookingId)
          const latestSnapshot = latest.snapshot
          if (
            !latestSnapshot ||
            !latest.selectableIds.has(item.bookingId) ||
            !latestBooking ||
            !latestStep ||
            latestCover?.openTask !== null ||
            latestStep.action !== item.step.action ||
            latestStep.ownerRole !== item.step.ownerRole ||
            latestStep.document !== item.step.document ||
            latestStep.label !== item.step.label ||
            resolveOwnerName(latestStep.ownerRole, latestBooking) !== item.recipient
          ) {
            throw new Error('This case changed while saving. Check its current step before trying again.')
          }
          await postTask(
            stepToTask(item.step, item.booking, latestSnapshot.meta.referenceDate, {
              daysUntilDue: 0,
              origin: latest.suggestions.get(item.bookingId)?.action.value === item.step.action ? 'jev' : 'staff'
            })
          )
        },
        (error) => {
          failure = error
        }
      )
      const doneIds = done.map((item) => item.bookingId)
      if (doneIds.length > 0) toggleAll(doneIds, false)
      if (doneIds.length > 0 || unknown) await refresh()
      if (!failed) {
        notify.success(`Created ${doneIds.length} ${doneIds.length === 1 ? 'task' : 'tasks'}.`)
        pendingFocusRef.current = { orderedIds: pageIdsBefore, removedIds: doneIds }
      } else {
        const reason = failure instanceof Error ? failure.message : 'Could Not Create The Task. Try Again.'
        notify.error(
          bulkFailureMessage({
            verb: 'Created',
            singular: 'task',
            plural: 'tasks',
            doneCount: doneIds.length,
            total: batch.length,
            unknown,
            reason: unknown ? undefined : reason
          })
        )
      }
    } finally {
      setSendingTasks(false)
    }
  }

  const suggestSelected = async () => {
    if (bulkBusy || selectedActions.length === 0) return
    const batch = [...selectedActions]
    setSuggestingSelected(true)
    let failure: unknown = null
    try {
      const { done, failed, unknown } = await runBulk(
        batch,
        async (summary) => {
          const suggestion = await fetchNextAction(summary.bookingId)
          if (suggestion.meta.source === 'unavailable') {
            throw new Error('Mortar AI could not check. The usual next step is shown.')
          }
          setLive((prev) => ({ ...prev, [summary.bookingId]: suggestion }))
        },
        (error) => {
          failure = error
        }
      )
      const doneIds = done.map((item) => item.bookingId)
      if (failed && doneIds.length > 0) toggleAll(doneIds, false)
      if (doneIds.length > 0 || unknown) await refresh()
      if (failed) {
        const reason = failure instanceof Error ? failure.message : 'Could not reach Mortar AI. Try again.'
        notify.error(
          bulkFailureMessage({
            verb: 'Checked',
            singular: 'case',
            plural: 'cases',
            doneCount: doneIds.length,
            total: batch.length,
            unknown,
            reason: unknown ? undefined : reason
          })
        )
      }
    } finally {
      setSuggestingSelected(false)
    }
  }

  /** Closes one task; throws on error so `YourTasks` handles batch retry and ambiguous writes. */
  const completeTask = async (task: Task, closeOut: TaskCloseOut): Promise<boolean> => {
    setFlag(setCompleting, task.id, true)
    try {
      await updateTask(task.id, 'done', closeOut)
      return true
    } finally {
      setFlag(setCompleting, task.id, false)
    }
  }

  const queueCount = recommended.length
  const covered = stalled.length - queueCount
  const queueDetail = `${queueCount} ${queueCount === 1 ? 'Action' : 'Actions'} To Assign${
    covered > 0 ? ` · ${covered} Already Covered By ${covered === 1 ? 'An Open Task' : 'Open Tasks'}` : ''
  }`

  const quickView = (
    <CaseQuickView
      row={quickViewCase}
      referenceDate={snapshot?.meta.referenceDate ?? ''}
      suggestion={inspecting ? suggestions.get(inspecting) : undefined}
      readingsToReview={inspecting ? readings.get(inspecting) : undefined}
      onClose={() => setInspecting(null)}
      onChanged={refresh}
    />
  )
  if (!all) {
    const items = personalQueue({
      actions: actionRows.filter((summary) => !coverMap.get(summary.bookingId)?.openTask),
      assignedTasks,
      bookings,
      cases: caseMap,
      steps,
      readings,
      profile,
      referenceDate: snapshot?.meta.referenceDate ?? ''
    })
    return (
      <>
        <RoleOverview
          snapshot={snapshot}
          cases={cases}
          profile={profile}
          items={items}
          stalled={allStalled}
          stalledValueRm={valueAtRisk}
          deskCount={headline.count}
          due={dueToday}
          actions={queueCount}
          onInspect={setInspecting}
          loading={!snapshot && (loading || !error)}
          failed={!!error && !snapshot}
          refreshFailed={!!error && !!snapshot}
          onRetry={() => void refresh()}
          suggested={
            <OverviewSuggested
              snapshot={snapshot}
              cases={cases}
              steps={steps}
              readings={readings}
              suggestions={suggestions}
              profile={profile}
              onChanged={refresh}
              onCreate={async (booking, step) => {
                if (!snapshot || openTasks.some((task) => matchesSuggestedTask(task, booking, step))) return
                await postTask(
                  stepToTask(step, booking, snapshot.meta.referenceDate, { daysUntilDue: 0, origin: 'jev' })
                )
                notify.success(`Task created for ${booking.id}: ${step.label}`)
                await refresh()
              }}
            />
          }
        />
        {quickView}
      </>
    )
  }

  return (
    <TodayLayout
      lead="Move Bookings Towards A Signed SPA"
      loading={loading && !snapshot}
      failed={error && !snapshot ? error : null}
      refreshFailed={!!error && !!snapshot}
      onRetry={() => void refresh()}
      overview={
        <TodayOverview
          figures={[
            {
              label: headline.label,
              icon: AlertTriangle,
              value: String(headline.count),
              caption: 'Matching These Filters',
              info: headline.info,
              action: `${headline.count} ${headline.label}. Show all desks and risk levels.`,
              onClick: () => {
                applyFilters('all', 'all')
                switchView('actions')
              }
            },
            {
              label: 'Stalled Booking Value',
              icon: Banknote,
              value: formatRmCompact(valueAtRisk),
              exact: formatRm(valueAtRisk),
              caption: 'All Accessible Bookings',
              info: `${formatRm(valueAtRisk)}. Full booking prices of stalled bookings, not a loss estimate or collected revenue.`
            }
          ]}
          third={<TasksShortcut count={dueToday} onOpen={() => switchView('tasks')} />}
        />
      }
    >
      <TodayViews
        value={view}
        onValueChange={switchView}
        views={[
          { id: 'actions', label: 'Actions', count: String(queueCount) },
          { id: 'tasks', label: 'Your Tasks', count: String(assignedTasks.length), tourTarget: 'open-tasks' },
          { id: 'recent', label: 'Recent Bookings', count: String(recentBookings.length) }
        ]}
        panels={{
          actions: (
            <section ref={actionsSectionRef} aria-label="Work queue" className="flex flex-col gap-3">
              <ViewHeader
                title="Recommended Actions"
                headingId="today-queue-heading"
                detail={queueDetail}
                info="Missed SPA appointments first, then updates awaiting review, then longest without an update, booking value and age."
              >
                <Filters>
                  <FilterSelect
                    label="Risk"
                    ariaLabel="Filter by risk"
                    icon={SlidersHorizontal}
                    value={riskFilter}
                    options={RISK_OPTIONS}
                    onChange={(v) => applyFilters(v as 'all' | RiskLevel, ownerFilter)}
                  />
                  <FilterSelect
                    label="Desk"
                    ariaLabel="Filter by desk"
                    icon={Users}
                    value={ownerFilter}
                    options={OWNER_OPTIONS}
                    onChange={(v) => applyFilters(riskFilter, v as 'all' | OwnerRole)}
                  />
                </Filters>
              </ViewHeader>
              {queueCount + reviewOnly.length === 0 ? (
                allStalled.length === 0 ? (
                  <QueueEmpty
                    title="Nothing To Chase"
                    description="No Accessible Booking Is Stalled"
                    action="Your Tasks"
                    onAction={() => switchView('tasks')}
                  />
                ) : stalled.length === 0 ? (
                  <QueueEmpty
                    title="No Bookings Match These Filters"
                    description="Try Another Risk Level Or Desk"
                    action="Clear Filters"
                    onAction={() => applyFilters('all', 'all')}
                  />
                ) : (
                  <QueueEmpty
                    title="All Recommended Actions Have Tasks"
                    description="Your Open Tasks Are In Your Tasks"
                    action="Your Tasks"
                    onAction={() => switchView('tasks')}
                  />
                )
              ) : (
                <Worklist
                  label="Recommended actions"
                  selection={{
                    allSelected: allPageSelected,
                    someSelected: somePageSelected,
                    disabled: bulkBusy || pageSelectableIds.length === 0,
                    onToggleAll: (checked) => {
                      if (!bulkBusy) toggleAll(pageSelectableIds, checked)
                    }
                  }}
                  footer={<Pagination {...actionPagination} />}
                >
                  {actionPageRows.map((summary, i) => {
                    const booking = bookings.get(summary.bookingId)
                    const next = steps.get(summary.bookingId)
                    const cover = coverMap.get(summary.bookingId)
                    if (!booking || !next || !cover) return null
                    return (
                      <ChaseCard
                        key={summary.bookingId}
                        tourTarget={i === 0 ? 'today-card' : undefined}
                        actionsTarget={summary.bookingId === firstSelectableId ? 'today-actions' : undefined}
                        quickViewTarget={i === 0 ? 'today-quick-view' : undefined}
                        selected={selectedIds.includes(summary.bookingId)}
                        onToggleSelected={() => {
                          if (!bulkBusy) toggle(summary.bookingId)
                        }}
                        booking={booking}
                        summary={summary}
                        step={next.defaultStep}
                        alternativeStep={next.alternativeStep}
                        {...cover}
                        creating={creating.has(summary.bookingId)}
                        readingsToReview={readings.get(summary.bookingId)}
                        onInspect={() => setInspecting(summary.bookingId)}
                        onCreateTask={(step) => void createTask(summary.bookingId, step)}
                      />
                    )
                  })}
                </Worklist>
              )}
              {view === 'actions' ? (
                <SelectionIsland
                  count={selectedActions.length}
                  label="Selected cases actions"
                  disabled={bulkBusy}
                  onClear={() => {
                    if (!bulkBusy) clear()
                  }}
                >
                  <IslandAction
                    type="button"
                    disabled={bulkBusy}
                    disabledReason={anySelectedCovered ? 'Only For Cases With No Open Task For This Step' : undefined}
                    onClick={() => void createSelected()}
                  >
                    <Plus aria-hidden="true" />
                    {sendingTasks ? 'Creating…' : 'Create Tasks'}
                  </IslandAction>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={bulkBusy}
                    onClick={() => void suggestSelected()}
                  >
                    <RefreshCw aria-hidden="true" />
                    {suggestingSelected ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
                  </Button>
                </SelectionIsland>
              ) : null}
            </section>
          ),
          tasks: (
            <YourTasks
              mine={assignedTasks}
              everyone={openTasks}
              mineOnly={mineOnly}
              onMineOnly={setMineOnly}
              profile={profile}
              referenceDate={snapshot?.meta.referenceDate ?? ''}
              completing={completing}
              onComplete={completeTask}
              onRefresh={refresh}
              bookings={bookings}
              cases={caseMap}
              active={view === 'tasks'}
            />
          ),
          recent: (
            <RecentBookings
              bookings={recentBookings}
              cases={caseMap}
              steps={steps}
              canOpen={(id) => cases.some((c) => c.bookingId === id)}
              onOpen={setInspecting}
            />
          )
        }}
      />

      {quickView}
    </TodayLayout>
  )
}

/**
 * The Manager's Today: the same page, with Decisions For You as its worklist
 * (the overdue cases no follow-up covers yet) and Follow-Ups as its second
 * view, under a strip of the overdue count, stalled booking value across every desk
 * and the busiest desk.
 */
function ManagerToday({ all }: { all: boolean }) {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const { profile } = usePersona()
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all')
  const [deskFilter, setDeskFilter] = useState<'all' | OwnerRole>('all')
  const [view, setView] = useState<ManagerView>('decisions')
  const [inspecting, setInspecting] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const decisionsSectionRef = useRef<HTMLElement>(null)
  const pendingFocusRef = useRef<{ orderedIds: string[]; removedIds: string[] } | null>(null)

  const queue = useMemo(
    () => (snapshot ? managerQueue(snapshot, cases) : { decisions: [], sent: [] }),
    [snapshot, cases]
  )
  const team = useMemo(() => (snapshot ? teamSummary(snapshot, cases) : null), [snapshot, cases])
  const readings = useMemo(() => readingsByBooking(snapshot), [snapshot])
  const suggestions = useMemo(() => new Map(snapshot?.nextActions.map((item) => [item.bookingId, item])), [snapshot])
  const steps = useMemo(() => {
    const summaries = new Map(cases.map((summary) => [summary.bookingId, summary]))
    const result = new Map<string, ReturnType<typeof nextStepFor>>()
    for (const booking of snapshot?.bookings ?? []) {
      const summary = summaries.get(booking.id)
      if (summary)
        result.set(booking.id, nextStepFor(booking, summary, NEXT_ACTION_LABELS, suggestions.get(booking.id)))
    }
    return result
  }, [snapshot, cases, suggestions])
  const inspected = useMemo(
    () => (snapshot && inspecting ? quickViewRow(snapshot, cases, inspecting) : null),
    [snapshot, cases, inspecting]
  )

  const decisions = useMemo(
    () =>
      queue.decisions
        .filter((c) => riskFilter === 'all' || c.summary.risk.level === riskFilter)
        .filter((c) => deskFilter === 'all' || c.ownerRole === deskFilter),
    [queue.decisions, riskFilter, deskFilter]
  )
  const { pageRows: decisionPageRows, pagination: decisionPagination } = usePagination(decisions)
  const { selectedIds: rawSelectedIds, toggle, toggleAll, clear } = useRowSelection()

  const selectableIds = useMemo(
    () => new Set(decisions.filter((c) => c.recipient).map((c) => c.booking.id)),
    [decisions]
  )
  const selectedIds = useMemo(
    () => rawSelectedIds.filter((id) => selectableIds.has(id)),
    [rawSelectedIds, selectableIds]
  )
  const selectedDecisions = useMemo(
    () => decisions.filter((c) => selectedIds.includes(c.booking.id)),
    [decisions, selectedIds]
  )
  const pageSelectableIds = useMemo(
    () => decisionPageRows.filter((c) => c.recipient).map((c) => c.booking.id),
    [decisionPageRows]
  )
  const allPageSelected = pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedIds.includes(id))
  const somePageSelected = !allPageSelected && pageSelectableIds.some((id) => selectedIds.includes(id))

  useEffect(() => {
    if (view !== 'decisions' || sending || !pendingFocusRef.current) return
    const { orderedIds, removedIds } = pendingFocusRef.current
    pendingFocusRef.current = null
    focusNextCheckboxOrHeading(decisionsSectionRef.current, orderedIds, removedIds, 'today-queue-heading')
  }, [view, sending])

  const applyFilters = (risk: 'all' | RiskLevel, desk: 'all' | OwnerRole) => {
    pendingFocusRef.current = null
    setRiskFilter(risk)
    setDeskFilter(desk)
    decisionPagination.onPageChange(1)
    clear()
  }

  const switchView = (next: ManagerView) => {
    pendingFocusRef.current = null
    setView(next)
    clear()
  }

  const sendFollowUp = async (item: (typeof decisions)[number], referenceDate: string) => {
    if (!item.recipient) return
    await postTask({
      ...stepToTask(item.step, item.booking, referenceDate, { daysUntilDue: 0 }),
      ownerRole: item.ownerRole,
      ownerName: item.recipient.name,
      managerFlaggedBy: profile.name
    })
  }

  const sendSelected = async (items = selectedDecisions) => {
    if (sending || items.length === 0 || !snapshot) return []
    const batch = items.filter((item) => Boolean(item.recipient))
    if (batch.length === 0) return []
    const pageIdsBefore = [...pageSelectableIds]
    const referenceDate = snapshot.meta.referenceDate
    setSending(true)
    let failure: unknown = null
    try {
      const { done, failed, unknown } = await runBulk(
        batch,
        (item) => sendFollowUp(item, referenceDate),
        (error) => {
          failure = error
        }
      )
      const doneIds = done.map((item) => item.booking.id)
      if (doneIds.length > 0) toggleAll(doneIds, false)
      if (doneIds.length > 0 || unknown) await refresh()
      if (!failed) {
        const count = doneIds.length
        notify.success(`Follow-up sent for ${count} ${count === 1 ? 'case' : 'cases'}.`)
        pendingFocusRef.current = { orderedIds: pageIdsBefore, removedIds: doneIds }
      } else {
        const reason = failure instanceof Error ? failure.message : 'Could not send the follow-up. Try again.'
        notify.error(
          bulkFailureMessage({
            verb: 'Sent',
            singular: 'follow-up',
            plural: 'follow-ups',
            doneCount: doneIds.length,
            total: batch.length,
            unknown,
            reason: unknown ? undefined : reason
          })
        )
      }
      return doneIds
    } finally {
      setSending(false)
    }
  }

  const overdue = queue.decisions.length + queue.sent.filter((c) => c.wait).length
  const awaiting = queue.sent.filter((c) => c.followUp?.status === 'open').length
  const noUpdate = queue.sent.length - awaiting
  const busiest = team?.rows.find((r) => r.overdue > 0 || r.stalled > 0)

  const quickView = (
    <CaseQuickView
      row={inspected}
      referenceDate={snapshot?.meta.referenceDate ?? ''}
      suggestion={inspecting ? suggestions.get(inspecting) : undefined}
      readingsToReview={inspecting ? readings.get(inspecting) : undefined}
      onClose={() => setInspecting(null)}
      onChanged={refresh}
    />
  )
  if (!all) {
    const followUps = new Map(queue.decisions.filter((item) => item.recipient).map((item) => [item.booking.id, item]))
    return (
      <>
        <RoleOverview
          snapshot={snapshot}
          cases={cases}
          profile={profile}
          items={queue.decisions.map(decisionItem)}
          stalled={[]}
          stalledValueRm={team?.valueAtRisk ?? 0}
          deskCount={0}
          due={0}
          actions={0}
          team={team}
          awaiting={awaiting}
          overdue={overdue}
          onInspect={setInspecting}
          onFollowUp={(ids) => sendSelected(queue.decisions.filter((item) => ids.includes(item.booking.id)))}
          busy={sending}
          loading={!snapshot && (loading || !error)}
          failed={!!error && !snapshot}
          refreshFailed={!!error && !!snapshot}
          onRetry={() => void refresh()}
          suggested={
            <OverviewSuggested
              snapshot={snapshot}
              cases={cases}
              steps={steps}
              readings={readings}
              suggestions={suggestions}
              profile={profile}
              onChanged={refresh}
              onInspect={setInspecting}
              managerFollowUp={(booking, step) => followUps.get(booking.id)?.step.action === step.action}
              onCreate={async (booking) => {
                const item = followUps.get(booking.id)
                if (!item || !snapshot || sending) return
                setSending(true)
                try {
                  await sendFollowUp(item, snapshot.meta.referenceDate)
                  notify.success('Follow-up sent.')
                  await refresh()
                } finally {
                  setSending(false)
                }
              }}
            />
          }
        />
        {quickView}
      </>
    )
  }

  return (
    <TodayLayout
      lead="Unblock The Cases Waiting On Your Team"
      loading={loading && !snapshot}
      failed={error && !snapshot ? error : null}
      refreshFailed={!!error && !!snapshot}
      onRetry={() => void refresh()}
      overview={
        <TodayOverview
          figures={[
            {
              label: 'Overdue Cases',
              icon: AlertTriangle,
              value: String(overdue),
              caption: 'Across All Desks',
              tone: overdue > 0 ? 'alert' : 'default',
              info: 'Open cases waiting at least half as long again as the step should take, across every desk.',
              action: `${overdue} Overdue Cases. Show all desks and risk levels.`,
              onClick: () => {
                applyFilters('all', 'all')
                switchView('decisions')
              }
            },
            {
              label: 'Stalled Booking Value',
              icon: Banknote,
              value: formatRmCompact(team?.valueAtRisk ?? 0),
              exact: formatRm(team?.valueAtRisk ?? 0),
              caption: 'Across All Desks',
              info: `${formatRm(team?.valueAtRisk ?? 0)}. Full booking prices of stalled bookings, not a loss estimate or collected revenue.`,
              to: '/team'
            }
          ]}
          third={<BusiestDesk row={busiest} />}
        />
      }
    >
      <TodayViews
        value={view}
        onValueChange={switchView}
        views={[
          { id: 'decisions', label: 'Decisions', count: String(decisions.length) },
          { id: 'followups', label: 'Follow-Ups', count: `${awaiting} Open · ${noUpdate} No Update Yet` }
        ]}
        panels={{
          decisions: (
            <section ref={decisionsSectionRef} aria-label="Work queue" className="flex flex-col gap-3">
              <ViewHeader
                title="Decisions For You"
                headingId="today-queue-heading"
                detail={`${decisions.length} ${decisions.length === 1 ? 'Case Needs' : 'Cases Need'} A Follow-Up`}
                info="Cases beyond their expected wait, in the existing priority order."
              >
                <Filters>
                  <FilterSelect
                    label="Risk"
                    ariaLabel="Filter by risk"
                    icon={SlidersHorizontal}
                    value={riskFilter}
                    options={RISK_OPTIONS}
                    onChange={(v) => applyFilters(v as 'all' | RiskLevel, deskFilter)}
                  />
                  <FilterSelect
                    label="Desk"
                    ariaLabel="Filter by desk"
                    icon={Users}
                    value={deskFilter}
                    options={MANAGER_DESK_OPTIONS}
                    onChange={(v) => applyFilters(riskFilter, v as 'all' | OwnerRole)}
                  />
                </Filters>
              </ViewHeader>
              {decisions.length === 0 ? (
                queue.decisions.length === 0 ? (
                  queue.sent.length > 0 ? (
                    <QueueEmpty
                      title="No Decisions Waiting"
                      description="Every Overdue Case Already Has A Follow-Up."
                      action="Follow-Ups"
                      onAction={() => switchView('followups')}
                    />
                  ) : (
                    <QueueEmpty
                      title="No Decisions Waiting"
                      description="No Case Has Reached The Follow-Up Threshold"
                    />
                  )
                ) : (
                  <QueueEmpty
                    title="No Decisions Waiting"
                    description="No Overdue Case Matches These Filters."
                    action="Clear Filters"
                    onAction={() => applyFilters('all', 'all')}
                  />
                )
              ) : (
                <Worklist
                  label="Decisions for you"
                  selection={{
                    allSelected: allPageSelected,
                    someSelected: somePageSelected,
                    disabled: sending || pageSelectableIds.length === 0,
                    onToggleAll: (checked) => {
                      if (!sending) toggleAll(pageSelectableIds, checked)
                    }
                  }}
                  footer={<Pagination {...decisionPagination} />}
                >
                  {decisionPageRows.map((item, i) => (
                    <ManagerCard
                      key={item.booking.id}
                      tourTarget={i === 0 ? 'today-card' : undefined}
                      item={item}
                      selected={selectedIds.includes(item.booking.id)}
                      onToggleSelected={() => {
                        if (!sending) toggle(item.booking.id)
                      }}
                      onInspect={() => setInspecting(item.booking.id)}
                    />
                  ))}
                </Worklist>
              )}
              {view === 'decisions' ? (
                <SelectionIsland
                  count={selectedDecisions.length}
                  label="Selected cases actions"
                  disabled={sending}
                  onClear={() => {
                    if (!sending) clear()
                  }}
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={sending}
                    onClick={() => void sendSelected()}
                  >
                    <Send aria-hidden="true" />
                    {sending ? 'Sending…' : 'Request Follow-Up'}
                  </Button>
                </SelectionIsland>
              ) : null}
            </section>
          ),
          followups: (
            <FollowUpsSent
              cases={queue.sent}
              onOpen={setInspecting}
              referenceDate={snapshot?.meta.referenceDate ?? ''}
              managerName={profile.name}
              onSent={refresh}
              active={view === 'followups'}
            />
          )
        }}
      />

      {quickView}
    </TodayLayout>
  )
}

type AdminView = 'actions' | 'tasks' | 'recent'
type ManagerView = 'decisions' | 'followups'

/**
 * Today's named views. Every panel stays mounted and is only hidden when
 * inactive, so filters, the Mine/Everyone switch and in-flight saves survive
 * a switch.
 */
function TodayViews<V extends string>({
  value,
  onValueChange,
  views,
  panels
}: {
  value: V
  onValueChange: (view: V) => void
  views: { id: V; label: string; count: string; tourTarget?: string }[]
  panels: Record<V, ReactNode>
}) {
  return (
    <Tabs value={value} onValueChange={(v) => onValueChange(v as V)} className="gap-0">
      <div className="rounded-md border border-card-border bg-card px-4 shadow-card">
        <TabsList
          variant="line"
          aria-label="Action List Views"
          className="h-12 w-full justify-start gap-5 overflow-x-auto md:gap-7"
        >
          {views.map((v) => (
            <TabsTrigger
              key={v.id}
              value={v.id}
              data-tour={v.tourTarget}
              className="h-full flex-none px-0 text-[13px] focus-visible:outline-offset-[-2px] md:text-sm"
            >
              {v.label}
              <span className="text-xs tabular-nums text-muted-foreground">{v.count}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {views.map((v) => (
        <TabsContent key={v.id} value={v.id} forceMount className="mt-5 data-[state=inactive]:hidden">
          {panels[v.id]}
        </TabsContent>
      ))}
    </Tabs>
  )
}

/** Title, lead line, the figures strip, then the views. */
function TodayLayout({
  lead,
  loading,
  failed,
  refreshFailed,
  onRetry,
  overview,
  children
}: {
  lead: string
  loading: boolean
  /** The first load failed: there is nothing to show. */
  failed: string | null
  /** A refresh after a save failed: the page stays, with a way to retry. */
  refreshFailed: boolean
  onRetry: () => void
  overview: ReactNode
  children: ReactNode
}) {
  return (
    <PageContainer>
      <div data-tour="today-header">
        <HeroCard
          image="overview"
          numeral="01"
          title="All Actions"
          meta={lead}
          action={{ label: 'Back To Overview', to: '/chase' }}
        />
      </div>

      {failed ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          <QueueEmpty icon={SearchX} title="Could Not Load Your Bookings" description={failed} />
          <Button variant="secondary" onClick={onRetry}>
            Try Again
          </Button>
        </div>
      ) : loading ? (
        <div className="mt-5 flex flex-col gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-12" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : (
        <div className="mt-5 flex flex-col gap-4">
          {refreshFailed ? <RefreshErrorBanner onRetry={onRetry} /> : null}
          {overview}
          <div className="min-w-0">{children}</div>
        </div>
      )}
    </PageContainer>
  )
}

/** The Risk and Desk selects, side by side, a row of their own on phones. */
function Filters({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 max-sm:w-full sm:flex">{children}</div>
}

function FilterSelect({
  label,
  ariaLabel,
  icon: Icon,
  value,
  options,
  onChange
}: {
  label: string
  ariaLabel: string
  icon: typeof Users
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span aria-hidden="true" className="text-xs leading-4 text-muted-foreground">
        {label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={ariaLabel} className="w-full bg-card sm:w-44">
          <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate text-left">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** An empty view: what is true, and the one move that helps. */
function QueueEmpty({
  icon: Icon = BellRing,
  title,
  description,
  action,
  onAction
}: {
  icon?: typeof BellRing
  title: string
  description: string
  action?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-md border border-card-border bg-card px-4 py-12 text-center shadow-card">
      <div className="flex size-10 items-center justify-center rounded-md bg-muted">
        <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
      </div>
      <p className="text-base font-semibold text-foreground">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      {action && onAction ? (
        <Button type="button" variant="outline" size="sm" className="mt-1" onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </div>
  )
}

export function ChasePage() {
  const { persona } = usePersona()
  const [params] = useSearchParams()
  const all = params.get('view') === 'all'
  useLayoutEffect(() => {
    document.querySelector('[data-content-shell]')?.scrollTo?.({ top: 0, behavior: 'instant' })
  }, [all])

  const key = all ? 'all' : 'overview'
  return persona === 'manager' ? <ManagerToday key={key} all={all} /> : <AdminToday key={key} all={all} />
}

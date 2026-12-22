import {
  ballInCourt,
  currentCaseAssignee,
  inQueue,
  nextAction,
  rankQueue,
  type Booking,
  type CaseSummary,
  type NextActionSuggestion,
  type OwnerRole,
  type RiskLevel,
  type Snapshot,
  type StaffProfile,
  type Task
} from '@mortar/core'
import { readingsByBooking } from '@/components/bookings/MessagesPanel'
import { tellFacts } from '@/lib/tellFacts'
import type { TellContext } from '@/lib/api'
import { nextStepFor, type CaseNextStep } from '@/components/case/nextStep'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import {
  assignedTasksFor,
  coverOfStep,
  defaultOwnerFilter,
  headlineBlocker,
  matchesSuggestedTask,
  missedAppointment
} from '@/components/chase/today'
import { daysTitle } from '@/components/chase/worklist'
import type { V2Tone } from '@/components/v2/Card'
import { overdueBy, type OverdueCase } from '@/components/manager/managerQueue'

function specificBlocker(reasons: readonly string[]): string | undefined {
  const headline = headlineBlocker(reasons)
  return headline && !headline.generic ? headline.text : undefined
}

/** Why a case needs a move, in a few words. The generic "No Update For N Days" gives way to who holds the case. */
export const shortReason = (summary: CaseSummary) =>
  specificBlocker(summary.stallReasons) ?? (summary.passedTo ? 'Passed To You' : ballInCourt(summary).waitingFor)

export type QueueItem = {
  id: string
  booking: Booking
  blocker: string
  status: string
  tone: V2Tone
  owner: StaffProfile | null
  overdue: number
  since: number
  release?: boolean
}

const DAY_MS = 86_400_000
/** Days without new evidence before a case reads as overdue, on Overview and in the full list. */
export const OVERDUE_DAYS = 10

export function personalQueue({
  actions,
  assignedTasks,
  bookings,
  cases,
  steps,
  readings,
  profile,
  referenceDate
}: {
  actions: readonly CaseSummary[]
  assignedTasks: readonly Task[]
  bookings: ReadonlyMap<string, Booking>
  cases: ReadonlyMap<string, CaseSummary>
  steps: ReadonlyMap<string, CaseNextStep>
  readings: ReadonlyMap<string, number>
  profile: StaffProfile
  referenceDate: string
}): QueueItem[] {
  const rows: QueueItem[] = []
  for (const summary of actions) {
    const booking = bookings.get(summary.bookingId)
    const next = steps.get(summary.bookingId)
    if (!booking || !next || next.waitingOnNobody || currentCaseAssignee(booking, summary)?.id !== profile.id) continue
    const overdue = summary.daysSinceEvidence >= OVERDUE_DAYS ? summary.daysSinceEvidence : 0
    const readingCount = readings.get(booking.id) ?? 0
    rows.push({
      id: booking.id,
      booking,
      // The status pill beside it already counts the days without an update.
      blocker: shortReason(summary),
      // Ten days with no update, not a missed due date: "Overdue" is kept for tasks past their due
      // date and the Manager's decisions, which is what Overview's due or overdue figure counts.
      status: overdue
        ? `No Update ${daysTitle(overdue)}`
        : readingCount
          ? `${readingCount} ${readingCount === 1 ? 'Reading' : 'Readings'} To Review`
          : 'Needs A Move',
      tone: overdue ? 'danger' : readingCount ? 'info' : 'neutral',
      owner: profile,
      overdue,
      since: summary.daysSinceEvidence,
      release: next.defaultStep.action === 'review_release'
    })
  }
  for (const task of assignedTasks) {
    const booking = bookings.get(task.bookingId)
    const summary = cases.get(task.bookingId)
    if (!booking || !summary) continue
    const overdue = Math.max(0, (Date.parse(referenceDate) - Date.parse(task.dueOn)) / DAY_MS)
    rows.push({
      id: task.id,
      booking,
      blocker: task.title,
      status: overdue ? `Overdue ${daysTitle(overdue)}` : task.dueOn === referenceDate ? 'Due Today' : 'Open Task',
      tone: overdue ? 'danger' : 'neutral',
      owner: profile,
      overdue,
      since: summary.daysSinceEvidence
    })
  }
  return rows.sort((a, b) => b.overdue - a.overdue || b.since - a.since)
}

export function decisionItem(item: OverdueCase): QueueItem {
  const overdue = overdueBy(item.wait)
  const unit =
    item.wait.unit === 'working days'
      ? overdue === 1
        ? 'Working Day'
        : 'Working Days'
      : overdue === 1
        ? 'Day'
        : 'Days'
  return {
    id: item.booking.id,
    booking: item.booking,
    blocker: headlineBlocker(item.summary.stallReasons)?.text ?? item.wait.reason,
    status: `Overdue ${overdue} ${unit}`,
    tone: 'warning',
    owner: item.recipient,
    overdue,
    since: item.summary.daysSinceEvidence
  }
}

const CLOSED_STAGES = ['spa_signed', 'disbursed', 'cancelled', 'lapsed']

/**
 * The desk queue's rows, as Overview and View All both read them. Stalled
 * cases rank by what clears a stall soonest: a missed SPA appointment first,
 * since its slot is already lost, then evidence awaiting review, then how long
 * each case has sat still, then by booking price, then by age. Jev's urgency
 * score is not in it: asking Jev must never move a card, or the queue
 * reshuffles under the person reading it. Live cases with a reading to review
 * but no stall rule follow the stalled ones, never counted as stalled. A case
 * with a standing pass follows those, so the receiving desk sees it at once.
 */
export function queueRows({
  snapshot,
  cases,
  suggestions,
  riskFilter,
  ownerFilter
}: {
  snapshot: Snapshot | null
  cases: readonly CaseSummary[]
  suggestions: ReadonlyMap<string, NextActionSuggestion>
  riskFilter: 'all' | RiskLevel
  ownerFilter: 'all' | OwnerRole
}) {
  const bookings = new Map((snapshot?.bookings ?? []).map((b) => [b.id, b]))
  const caseMap = new Map(cases.map((c) => [c.bookingId, c]))
  const steps = new Map<string, CaseNextStep>()
  for (const summary of cases) {
    const booking = bookings.get(summary.bookingId)
    if (!booking) continue
    steps.set(summary.bookingId, nextStepFor(booking, summary, NEXT_ACTION_LABELS, suggestions.get(summary.bookingId)))
  }
  const awaitingReview = new Set(
    (snapshot?.events ?? []).filter((e) => e.status === 'provisional').map((e) => e.bookingId)
  )
  // The owner filter's match for a case is the desk that makes its next step;
  // a case with a standing pass belongs to the desk it was passed to instead.
  const ownerMatches = (c: CaseSummary) =>
    ownerFilter === 'all' ||
    (c.passedTo ? c.passedTo === ownerFilter : steps.get(c.bookingId)?.defaultStep.ownerRole === ownerFilter)
  const riskMatches = (c: CaseSummary) => riskFilter === 'all' || c.risk.level === riskFilter
  const stalled = cases
    .filter((c) => c.stallReasons.length > 0 && riskMatches(c) && ownerMatches(c))
    .sort(
      (a, b) =>
        Number(missedAppointment(b.stallReasons)) - Number(missedAppointment(a.stallReasons)) ||
        Number(awaitingReview.has(b.bookingId)) - Number(awaitingReview.has(a.bookingId)) ||
        b.daysSinceEvidence - a.daysSinceEvidence ||
        (bookings.get(b.bookingId)?.priceRm ?? 0) - (bookings.get(a.bookingId)?.priceRm ?? 0) ||
        b.bookingAgeDays - a.bookingAgeDays
    )
  const readings = readingsByBooking(snapshot)
  const reviewOnly = cases
    .filter(
      (c) =>
        c.stallReasons.length === 0 &&
        readings.has(c.bookingId) &&
        !CLOSED_STAGES.includes(c.stage) &&
        riskMatches(c) &&
        ownerMatches(c)
    )
    .sort((a, b) => a.bookingId.localeCompare(b.bookingId))
  // A fresh, healthy case with a standing pass has no stall and no reading, so
  // neither list above holds it; the receiving desk still needs to see it.
  const passed = cases
    .filter(
      (c) =>
        c.passedTo &&
        c.stallReasons.length === 0 &&
        !readings.has(c.bookingId) &&
        !CLOSED_STAGES.includes(c.stage) &&
        riskMatches(c) &&
        ownerMatches(c)
    )
    .sort((a, b) => a.bookingId.localeCompare(b.bookingId))
  const openTasks = (snapshot?.tasks ?? []).filter((t) => t.status === 'open')
  const openTasksByBooking = new Map<string, Task[]>()
  for (const task of openTasks)
    openTasksByBooking.set(task.bookingId, [...(openTasksByBooking.get(task.bookingId) ?? []), task])
  // A recommendation is useful only if the same action is not already open.
  const recommended = stalled.filter((c) => {
    const proposed = steps.get(c.bookingId)?.defaultStep
    const booking = bookings.get(c.bookingId)
    return proposed && booking && !openTasks.some((task) => matchesSuggestedTask(task, booking, proposed))
  })
  const actionRows = [...recommended, ...reviewOnly, ...passed]
  const coverMap = new Map<string, ReturnType<typeof coverOfStep>>()
  for (const summary of actionRows) {
    const booking = bookings.get(summary.bookingId)
    const next = steps.get(summary.bookingId)
    if (!booking || !next) continue
    coverMap.set(
      summary.bookingId,
      coverOfStep(openTasksByBooking.get(summary.bookingId) ?? [], booking, next.defaultStep)
    )
  }
  return {
    bookings,
    caseMap,
    steps,
    stalled,
    readings,
    openTasks,
    openTasksByBooking,
    recommended,
    reviewOnly,
    passed,
    actionRows,
    coverMap
  }
}

/** My Queue on Overview: the desk's rows at the default filters, less the ones an open task already covers, plus the person's own tasks. */
export function myQueueItems({
  snapshot,
  cases,
  profile,
  suggestions
}: {
  snapshot: Snapshot | null
  cases: readonly CaseSummary[]
  profile: StaffProfile
  suggestions: ReadonlyMap<string, NextActionSuggestion>
}): QueueItem[] {
  const rows = queueRows({
    snapshot,
    cases,
    suggestions,
    riskFilter: 'all',
    ownerFilter: defaultOwnerFilter(profile.persona)
  })
  return personalQueue({
    actions: rows.actionRows.filter((summary) => !rows.coverMap.get(summary.bookingId)?.openTask),
    assignedTasks: assignedTasksFor(rows.openTasks, profile),
    bookings: rows.bookings,
    cases: rows.caseMap,
    steps: rows.steps,
    readings: rows.readings,
    profile,
    referenceDate: snapshot?.meta.referenceDate ?? ''
  })
}

/** Today's rules actions for a desk, in `rankQueue` order: the stalled cases still in the queue. */
export function todayActions(
  {
    stalled,
    bookings,
    openTasksByBooking
  }: Pick<ReturnType<typeof queueRows>, 'stalled' | 'bookings' | 'openTasksByBooking'>,
  today: string,
  tell: TellContext | null
) {
  return rankQueue(
    stalled.flatMap((summary) => {
      const booking = bookings.get(summary.bookingId)
      if (!booking || !inQueue(summary, openTasksByBooking.get(summary.bookingId) ?? [], today)) return []
      const action = nextAction(summary, booking, today, tellFacts(tell, summary.bookingId, today))
      // "none" means nothing to do now: it is not a row.
      return action.kind === 'none' ? [] : [action]
    })
  )
}

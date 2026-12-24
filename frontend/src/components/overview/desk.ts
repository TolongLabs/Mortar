/**
 * What each desk's Overview draws, read from the records with the functions the other pages use, so a figure never
 * differs between two pages: buyers for Sales Admin, banks and papers for Loan Admin, signing dates for Legal Admin.
 */
import {
  DEFAULT_ASSUMPTIONS,
  USUAL_PAPERS,
  ballInCourt,
  callName,
  usualPapers,
  type bankQueues,
  type Booking,
  type CaseEvent,
  type CaseSummary,
  type NextAction,
  type TellAction
} from '@mortar/core'
import { addDays } from '@/components/chase/chase'
import { appointmentDate, missedFirst, type LegalRow } from '@/components/legal/legal'
import { OVERDUE_DAYS } from './queue'

type Bookings = ReadonlyMap<string, Booking>

/** The next six days and today. */
const WEEK = [0, 1, 2, 3, 4, 5, 6]

/** The working days a bank usually needs at most: the stall rule's own limit. */
export const BANK_LIMIT_DAYS = DEFAULT_ASSUMPTIONS.find(({ key }) => key === 'undecidedStallWorkDays')!.value

/** Open bookings with no update for ten days or more, longest first. */
export function quietBuyers(cases: readonly CaseSummary[], bookings: Bookings) {
  return cases
    .flatMap((summary) => {
      const booking = bookings.get(summary.bookingId)
      const quiet = ballInCourt(summary).holder !== null && summary.daysSinceEvidence >= OVERDUE_DAYS
      return booking && quiet ? [{ booking, days: summary.daysSinceEvidence, doubting: summary.buyerConcern }] : []
    })
    .sort((a, b) => b.days - a.days || Number(b.doubting) - Number(a.doubting) || b.booking.priceRm - a.booking.priceRm)
}

/** For each usual paper, the bookings still missing it and the ones where a bank waits for us to send it. */
export function papersToChase(cases: readonly CaseSummary[], bookings: Bookings, events: readonly CaseEvent[]) {
  const eventsOf = new Map<string, CaseEvent[]>()
  for (const event of events) eventsOf.set(event.bookingId, [...(eventsOf.get(event.bookingId) ?? []), event])
  const counts = new Map(USUAL_PAPERS.map((document) => [document, { document, missing: 0, toSend: 0 }]))
  for (const summary of cases) {
    const booking = bookings.get(summary.bookingId)
    if (!booking) continue
    for (const { document, state } of usualPapers(booking, summary, eventsOf.get(booking.id) ?? [])) {
      const count = counts.get(document)!
      if (state === 'needed') count.missing++
      else if (state === 'to_send') count.toSend++
    }
  }
  return [...counts.values()].sort((a, b) => b.missing + b.toSend - (a.missing + a.toSend))
}

/** Loans every bank rejected, or valued below the price: the ones whose next step is a financing review. */
export function financingReviews(cases: readonly CaseSummary[], bookings: Bookings, events: readonly CaseEvent[]) {
  return cases
    .flatMap((summary) => {
      const booking = bookings.get(summary.bookingId)
      if (!booking || ballInCourt(summary).nextMove !== 'review_financing') return []
      const low = summary.valuationShortfall
      const kind = low ? 'valuation_shortfall' : 'loan_rejected'
      // The last bank to answer is the one the review is about.
      const answer = events
        .filter((e) => e.bookingId === booking.id && e.kind === kind && e.status === 'confirmed')
        .reduce<CaseEvent | null>((last, e) => (last && last.occurredAt > e.occurredAt ? last : e), null)
      return [
        {
          booking,
          low,
          bank: summary.applications.find(({ id }) => id === answer?.applicationId)?.bank ?? null,
          reason: answer?.note ?? null,
          days: summary.daysSinceEvidence
        }
      ]
    })
    .sort((a, b) => b.days - a.days || b.booking.priceRm - a.booking.priceRm)
}

/** Every booking awaiting its SPA, placed by its signing day: missed, one of the next seven days, later, or no date yet. */
export function signingBoard(rows: LegalRow[], today: string) {
  const dated = missedFirst(
    rows.filter(({ summary }) => summary.daysSinceSpaSet !== null),
    today
  ).map((row) => ({ ...row, on: appointmentDate(row) }))
  const last = addDays(today, 6)
  return {
    missed: dated.filter(({ on }) => on && on < today),
    days: WEEK.map((ahead) => addDays(today, ahead)).map((date) => ({
      date,
      rows: dated.filter(({ on }) => on === date)
    })),
    // A date the note does not name sorts with the later ones: it is set, but nobody can say it is this week.
    later: dated.filter(({ on }) => !on || on > last).sort((a, b) => (a.on || '9').localeCompare(b.on || '9')),
    noDate: rows.filter(({ summary }) => summary.daysSinceSpaSet === null)
  }
}

/** The last column of the dots; every longer wait stands in it. */
const LAST_WAIT = BANK_LIMIT_DAYS + 4

/** Every loan a bank is deciding, in one column for each working day waited, and how many are at or past the limit. */
export function loansByWait(banks: ReturnType<typeof bankQueues>) {
  const loans = banks.flatMap(({ bank, loans }) =>
    loans.map(({ booking, workDays }) => ({ booking, bank, days: workDays ?? 0 }))
  )
  const over = loans.some(({ days }) => days > LAST_WAIT)
  return {
    total: loans.length,
    late: loans.filter(({ days }) => days >= BANK_LIMIT_DAYS).length,
    columns: Array.from({ length: LAST_WAIT + 1 }, (_, day) => ({
      day,
      label: day === LAST_WAIT && over ? `${day}+` : String(day),
      loans: loans.filter(({ days }) => Math.min(days, LAST_WAIT) === day)
    }))
  }
}

const countOf = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`

/** The move a desk makes itself, in a few words; the rule's own reason says only what the unit is worth. */
const OWN_MOVES: Partial<Record<NextAction, string>> = {
  review_financing: 'Financing to review',
  review_release: 'Unit to release',
  send_documents: 'Papers to send'
}

/**
 * A case in the few words Overview has room for. `who` and `where` head Do This Now, `line` is its one reason, `short`
 * and `wait` are its row in Next Up. The rule's full sentence stays on the case.
 */
export function caseWords({
  booking,
  summary,
  action
}: {
  booking: Booking
  summary: CaseSummary
  action: TellAction
}): { who: string; where: string | null; line: string; short: string; bank: string | null; wait: string | null } {
  const quiet = summary.daysSinceEvidence
  const words = {
    who: booking.buyer.name.trim() || booking.unit,
    where: booking.buyer.name.trim() ? booking.unit : null,
    line: `${action.why}. ${quiet > 0 ? `No update for ${countOf(quiet, 'day')}.` : 'Updated today.'}`,
    short: action.why,
    bank: null,
    wait: quiet > 0 ? countOf(quiet, 'day') : 'today'
  }
  switch (action.whyKind) {
    case 'offer_expiring':
      return { ...words, line: `${action.why}.`, wait: null }
    case 'bank_silent': {
      // The bank the rule names: the one that has kept the loan longest.
      const slowest = summary.applications
        .filter(({ status }) => status === 'submitted')
        .sort((a, b) => (b.pendingWorkDays ?? 0) - (a.pendingWorkDays ?? 0))[0]
      if (!slowest) return words
      const wait = countOf(slowest.pendingWorkDays ?? 0, 'working day')
      return {
        who: action.who,
        where: action.who === slowest.bank ? null : slowest.bank,
        line: `No answer on ${callName(booking.buyer.name) || booking.unit} for ${wait}.`,
        short: action.why,
        bank: slowest.bank,
        wait
      }
    }
    case 'signing_not_set': {
      const approved = summary.daysSinceLoIssued
      if (approved === null) return { ...words, line: 'No signing date yet.', wait: null }
      const wait = countOf(approved, 'day')
      return { ...words, line: `Loan approved ${approved ? `${wait} ago` : 'today'}. No signing date yet.`, wait }
    }
    case 'value':
    case 'other': {
      const { nextMove } = ballInCourt(summary)
      const move = nextMove && OWN_MOVES[nextMove]
      return move ? { ...words, line: action.sentence, short: move } : words
    }
    default:
      return words
  }
}

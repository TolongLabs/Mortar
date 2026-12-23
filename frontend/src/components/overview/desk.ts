/**
 * What each desk's Overview draws, read from the records with the functions the other pages use, so a figure never
 * differs between two pages: buyers for Sales Admin, banks and papers for Loan Admin, signing dates for Legal Admin.
 */
import {
  DEFAULT_ASSUMPTIONS,
  USUAL_PAPERS,
  ballInCourt,
  usualPapers,
  type Booking,
  type CaseEvent,
  type CaseSummary,
  type Snapshot
} from '@mortar/core'
import { addDays } from '@/components/chase/chase'
import { recentBookings } from '@/components/chase/today'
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

/** The bookings added on each of the last seven days, today last. */
export function newBookingDays(snapshot: Snapshot) {
  const recent = recentBookings(snapshot)
  return WEEK.map((back) => addDays(snapshot.meta.referenceDate, back - 6)).map((date) => ({
    date,
    bookings: recent.filter((booking) => booking.createdAt?.startsWith(date))
  }))
}

/** The loans each bank has yet to decide, on the bookings a bank holds. The bank that has kept one longest comes first. */
export function bankQueues(cases: readonly CaseSummary[], bookings: Bookings) {
  const banks = new Map<string, { booking: Booking; workDays: number | null }[]>()
  for (const summary of cases) {
    const booking = bookings.get(summary.bookingId)
    if (!booking || ballInCourt(summary).holder !== 'bank') continue
    for (const { bank, status, pendingWorkDays = null } of summary.applications) {
      if (status !== 'submitted') continue
      banks.set(bank, [...(banks.get(bank) ?? []), { booking, workDays: pendingWorkDays }])
    }
  }
  return [...banks]
    .map(([bank, loans]) => ({ bank, loans, longest: Math.max(...loans.map(({ workDays }) => workDays ?? 0)) }))
    .sort((a, b) => b.longest - a.longest || b.loans.length - a.loans.length || a.bank.localeCompare(b.bank))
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

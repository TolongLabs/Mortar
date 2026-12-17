import type { Booking, CaseEvent, IsoDate, LoanApplication } from '../types'
import { USUAL_PAPERS } from '../usualPapers'
import { DEFAULT_ASSUMPTIONS } from './assumptions'
import { summarizeCases } from './cases'
import { addDays, dateOf, stamp } from './dates'

/** The first stalled bookings the Jev cache holds a next-action answer for (see `precomputeSteps`). */
const CACHED_STALLED = 25

/** A small stable number from a booking id, so the demo papers never move between resets. */
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1_000_003, 7)

/**
 * Papers the buyer handed over, for the demo: every generated booking that has gone to a bank gets all of the
 * six papers on file, dated on its submission day, and on some a bank asking again for a paper
 * already on file. It draws nothing from the simulation's random stream and adds no event after
 * `referenceDate`. A booking a saved Jev answer covers is left alone, so those answers keep their hash.
 */
export function demoPaperEvents(
  data: { bookings: Booking[]; applications: LoanApplication[]; events: CaseEvent[] },
  referenceDate: IsoDate
): CaseEvent[] {
  const summaries = summarizeCases({ ...data, tasks: [] }, referenceDate, DEFAULT_ASSUMPTIONS)
  const cached = new Set(
    summaries
      .filter((s) => s.bookingId < 'BK-9000' && s.stallReasons.length > 0)
      .slice(0, CACHED_STALLED)
      .map((s) => s.bookingId)
  )
  const out: CaseEvent[] = []
  for (const summary of summaries) {
    const id = summary.bookingId
    if (id >= 'BK-9000' || cached.has(id)) continue
    const events = data.events.filter((e) => e.bookingId === id)
    const submitted = events
      .filter((e) => e.kind === 'loan_submitted')
      .map((e) => dateOf(e.occurredAt))
      .sort()[0]
    if (!submitted) continue
    // Every booking that reached a bank has all six usual papers on file from its submission day (08:00,
    // before any bank asks for one): a bank is never left deciding while the case's own papers are missing.
    const seed = seedOf(id)
    const pattern = seed % 5
    const given = USUAL_PAPERS
    const base = { bookingId: id, track: 'loan', status: 'confirmed', source: 'generator', messageId: null } as const
    given.forEach((document, i) =>
      out.push({
        ...base,
        id: `EV-P${id.slice(3)}-${i + 1}`,
        applicationId: null,
        kind: 'documents_received',
        occurredAt: stamp(submitted, 8, i),
        recordedAt: stamp(submitted, 8, i),
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        document,
        note: null
      })
    )
    // A bank still deciding asks again for a paper the buyer already gave, the day after it got the loan.
    const deciding = data.applications.find(
      (a) => a.bookingId === id && summary.applications.some((x) => x.id === a.id && x.status === 'submitted')
    )
    const sentToIt = events.find((e) => e.kind === 'loan_submitted' && e.applicationId === deciding?.id)
    const askDay = sentToIt ? addDays(dateOf(sentToIt.occurredAt), 1) : ''
    if (pattern % 2 === 0 && pattern > 0 && given[0] && deciding && askDay && askDay <= referenceDate) {
      out.push({
        ...base,
        id: `EV-P${id.slice(3)}-ask`,
        applicationId: deciding.id,
        kind: 'documents_requested',
        occurredAt: stamp(askDay, 10, 0),
        recordedAt: stamp(askDay, 10, 0),
        reportedBy: deciding.banker,
        verifiedBy: 'Tan Mei Ling',
        document: given[0],
        note: null
      })
    }
  }
  return out
}

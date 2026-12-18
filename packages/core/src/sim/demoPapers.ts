import { isClosed } from '../caseRules'
import type { Booking, CaseEvent, IsoDate, IsoDateTime, LoanApplication } from '../types'
import { USUAL_PAPERS } from '../usualPapers'
import { DEFAULT_ASSUMPTIONS } from './assumptions'
import { summarizeCases } from './cases'
import { addDays, dateOf, stamp } from './dates'

/** The first stalled bookings the Jev cache holds a next-action answer for (see `precomputeSteps`). */
const CACHED_STALLED = 25

/** A small stable number from a booking id, so the demo papers never move between resets. */
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1_000_003, 7)

/** `minutes` before an +08:00 timestamp, as an +08:00 timestamp. */
const minutesBefore = (at: IsoDateTime, minutes: number): IsoDateTime => {
  const shifted = new Date(Date.parse(at) - minutes * 60_000 + 8 * 3_600_000)
  return `${shifted.toISOString().slice(0, 19)}+08:00`
}

/**
 * Papers the buyer handed over, for the demo: every booking that has gone to a bank (the stories and
 * the bookings a saved Jev answer covers included) gets all six papers on file, dated before its first
 * submission, and on some generated ones a bank asks again for a paper already on file. It draws nothing from the
 * simulation's random stream and adds no event after `referenceDate`. Papers change a booking's case
 * summary, so the saved Jev answers for the bookings listed by `demoPaperEvents` no longer match.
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
    // A cancelled or lapsed booking is left as it is; every other booking that reached a bank gets its papers.
    if (isClosed(summary)) continue
    const events = data.events.filter((e) => e.bookingId === id)
    const firstSubmitted = events
      .filter((e) => e.kind === 'loan_submitted' && e.status === 'confirmed')
      .map((e) => e.occurredAt)
      .sort()[0]
    if (!firstSubmitted) continue
    const submitted = dateOf(firstSubmitted)
    // Every booking that reached a bank has all six usual papers on file before its first submission
    // (08:00 on that day, or minutes before an earlier submission): a bank is never left deciding
    // while the case's own papers are missing.
    const seed = seedOf(id)
    const pattern = seed % 5
    // A paper already on file (a confirmed receipt not tied to one bank, or read from a document) is not given twice.
    const onFile = new Set(
      events
        .filter(
          (e) =>
            e.kind === 'documents_received' &&
            e.status === 'confirmed' &&
            (e.applicationId === null || e.source === 'document')
        )
        .map((e) => e.document)
    )
    const base = { bookingId: id, track: 'loan', status: 'confirmed', source: 'generator', messageId: null } as const
    USUAL_PAPERS.forEach((document, i) => {
      if (onFile.has(document)) return
      const atEight = stamp(submitted, 8, i)
      const when = atEight < firstSubmitted ? atEight : minutesBefore(firstSubmitted, USUAL_PAPERS.length - i)
      out.push({
        ...base,
        id: `EV-P${id.slice(3)}-${i + 1}`,
        applicationId: null,
        kind: 'documents_received',
        occurredAt: when,
        recordedAt: when,
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        document,
        note: null
      })
    })
    // A bank still deciding asks again for a paper the buyer already gave, the day after it got the loan.
    const deciding = data.applications.find(
      (a) => a.bookingId === id && summary.applications.some((x) => x.id === a.id && x.status === 'submitted')
    )
    const sentToIt = events.find((e) => e.kind === 'loan_submitted' && e.applicationId === deciding?.id)
    const askDay = sentToIt ? addDays(dateOf(sentToIt.occurredAt), 1) : ''
    // Only generated bookings no saved Jev answer covers get this extra story; the stories keep their own.
    const mayAsk = id < 'BK-9000' && !cached.has(id)
    if (mayAsk && pattern % 2 === 0 && pattern > 0 && deciding && askDay && askDay <= referenceDate) {
      out.push({
        ...base,
        id: `EV-P${id.slice(3)}-ask`,
        applicationId: deciding.id,
        kind: 'documents_requested',
        occurredAt: stamp(askDay, 10, 0),
        recordedAt: stamp(askDay, 10, 0),
        reportedBy: deciding.banker,
        verifiedBy: 'Tan Mei Ling',
        document: USUAL_PAPERS[0],
        note: null
      })
    }
  }
  return out
}

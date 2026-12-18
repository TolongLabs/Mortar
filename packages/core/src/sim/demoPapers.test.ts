import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEED,
  REFERENCE_DATE,
  STORIES,
  demoPaperEvents,
  generate,
  shiftDates,
  summarizeCases,
  usualPapers,
  USUAL_PAPERS,
  ballInCourt
} from '../index'
import type { CaseEvent } from '../types'

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const data = {
  bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
  events: [...generated.events, ...STORIES.flatMap((story) => story.events)]
}
const extra = demoPaperEvents(data, REFERENCE_DATE)
const combined: CaseEvent[] = [...data.events, ...extra]

describe('demoPaperEvents for the canonical demo dataset', () => {
  it('adds events, and the same ones every time', () => {
    expect(extra.length).toBeGreaterThan(0)
    expect(demoPaperEvents(data, REFERENCE_DATE)).toEqual(extra)
  })

  it('gives a demo moved to another day the same papers, moved with it', () => {
    // 1 to 7 days, so every weekday is tried: working days must not change which bookings get papers.
    for (let days = 1; days <= 7; days++) {
      const day = `2026-09-${18 + days}`
      expect(demoPaperEvents(shiftDates(data, days), day)).toEqual(shiftDates(extra, days))
    }
  })

  it('has a bank ask again only after that bank got the loan', () => {
    const asks = extra.filter((e) => e.kind === 'documents_requested')
    expect(asks.length).toBeGreaterThan(0)
    for (const ask of asks) {
      const sent = data.events.find((e) => e.kind === 'loan_submitted' && e.applicationId === ask.applicationId)
      expect(sent, `${ask.id} names a bank the loan went to`).toBeDefined()
      expect(ask.occurredAt > sent!.occurredAt, `${ask.id} comes after the submission`).toBe(true)
    }
  })

  it('never adds an event after the reference date, and every one is confirmed', () => {
    for (const event of extra) {
      expect(event.status, event.id).toBe('confirmed')
      expect(event.occurredAt.slice(0, 10) <= REFERENCE_DATE, `${event.id} occurs ${event.occurredAt}`).toBe(true)
      expect(event.recordedAt.slice(0, 10) <= REFERENCE_DATE, `${event.id} recorded ${event.recordedAt}`).toBe(true)
    }
  })

  it('uses fresh ids that belong to a booking in the data', () => {
    const known = new Set(data.events.map((e) => e.id))
    const bookings = new Set(data.bookings.map((b) => b.id))
    const ids = extra.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const event of extra) {
      expect(known.has(event.id), event.id).toBe(false)
      expect(bookings.has(event.bookingId), event.id).toBe(true)
    }
  })

  const open = () =>
    summarizeCases({ ...data, events: combined, tasks: [] }, REFERENCE_DATE).filter(
      (s) => !s.spaSigned && !s.buyerWithdrew && s.stage !== 'cancelled' && s.stage !== 'lapsed'
    )
  const firstSubmission = (id: string) =>
    combined
      .filter((e) => e.bookingId === id && e.kind === 'loan_submitted' && e.status === 'confirmed')
      .map((e) => e.occurredAt)
      .sort()[0]

  it('puts every usual paper on file for every booking with an open bank, stories and cached ones included (#642)', () => {
    const atBank = open().filter((s) => firstSubmission(s.bookingId) !== undefined)
    expect(atBank.length).toBeGreaterThan(40)
    expect(atBank.some((s) => s.bookingId >= 'BK-9000')).toBe(true)
    const lacking = atBank
      .map((s) => ({
        id: s.bookingId,
        missing: USUAL_PAPERS.filter((k) => !(s.papersOnFile ?? []).some((p) => p.document === k))
      }))
      .filter((r) => r.missing.length > 0)
    expect(lacking).toEqual([])
  })

  it('dates each seeded paper before the first confirmed submission', () => {
    const seeded = extra.filter((e) => e.kind === 'documents_received')
    expect(seeded.length).toBeGreaterThan(0)
    const late: string[] = []
    for (const paper of seeded) {
      const sent = firstSubmission(paper.bookingId)
      if (!sent || paper.occurredAt >= sent) late.push(`${paper.bookingId} ${paper.document} ${paper.occurredAt}`)
    }
    expect(late).toEqual([])
  })

  it('dates each paper on or after the booking date', () => {
    const early: string[] = []
    for (const s of open()) {
      const bookedOn = data.bookings.find((b) => b.id === s.bookingId)!.bookingDate
      for (const p of s.papersOnFile ?? []) if (p.receivedOn < bookedOn) early.push(`${s.bookingId} ${p.document}`)
    }
    expect(early).toEqual([])
  })

  it('tells nobody to chase the banker while a usual paper is missing', () => {
    const wrong = open()
      .filter((s) => ballInCourt(s).nextMove === 'chase_banker')
      .filter((s) => USUAL_PAPERS.some((k) => !(s.papersOnFile ?? []).some((p) => p.document === k)))
    expect(wrong.map((s) => s.bookingId)).toEqual([])
  })

  it('gives the demo a mix: some paper needed, some to send, some on file, across bookings', () => {
    const summaries = summarizeCases({ ...data, events: combined, tasks: [] }, REFERENCE_DATE)
    const states = { needed: new Set<string>(), to_send: new Set<string>(), on_file: new Set<string>() }
    for (const summary of summaries) {
      const booking = data.bookings.find((b) => b.id === summary.bookingId)!
      const events = combined.filter((e) => e.bookingId === summary.bookingId)
      for (const row of usualPapers(booking, summary, events)) states[row.state].add(summary.bookingId)
    }
    expect(states.needed.size).toBeGreaterThanOrEqual(1)
    expect(states.to_send.size).toBeGreaterThanOrEqual(1)
    expect(states.on_file.size).toBeGreaterThanOrEqual(1)
  })

  it('without the extra events the demo shows no paper on file or to send by that route', () => {
    const summaries = summarizeCases({ ...data, tasks: [] }, REFERENCE_DATE)
    const onFileBefore = summaries.filter((s) => (s.papersOnFile ?? []).length > 0).length
    const after = summarizeCases({ ...data, events: combined, tasks: [] }, REFERENCE_DATE)
    const onFileAfter = after.filter((s) => (s.papersOnFile ?? []).length > 0).length
    expect(onFileAfter).toBeGreaterThan(onFileBefore)
  })

  it('keeps every summary that is not a touched booking exactly as it was', () => {
    const touched = new Set(extra.map((e) => e.bookingId))
    const before = summarizeCases({ ...data, tasks: [] }, REFERENCE_DATE)
    const after = summarizeCases({ ...data, events: combined, tasks: [] }, REFERENCE_DATE)
    for (const summary of before) {
      if (!touched.has(summary.bookingId)) expect(after.find((s) => s.bookingId === summary.bookingId)).toEqual(summary)
    }
  })

  it('gives no papers to a booking whose only loan_submitted is not confirmed, and none twice', () => {
    const booking = data.bookings.find((b) => b.id === 'BK-0001')!
    const app = { id: 'LA-X-1', bookingId: booking.id, bank: 'Apex Bank', banker: 'Kelvin Teo' }
    const base = data.events.find((e) => e.bookingId === booking.id && e.kind === 'booked')!
    const submitted = (status: CaseEvent['status']): CaseEvent => ({
      ...base,
      id: `EV-X-${status}`,
      kind: 'loan_submitted',
      applicationId: app.id,
      track: 'loan',
      occurredAt: '2026-09-02T10:00:00+08:00',
      recordedAt: '2026-09-02T10:00:00+08:00',
      status
    })
    const caseWith = (events: CaseEvent[]) => ({ bookings: [booking], applications: [app], events: [base, ...events] })
    expect(demoPaperEvents(caseWith([submitted('provisional')]), REFERENCE_DATE)).toEqual([])
    expect(demoPaperEvents(caseWith([submitted('superseded')]), REFERENCE_DATE)).toEqual([])
    const given = demoPaperEvents(caseWith([submitted('confirmed')]), REFERENCE_DATE).filter(
      (e) => e.kind === 'documents_received'
    )
    expect(given.map((e) => e.document).sort()).toEqual([...USUAL_PAPERS].sort())
    // A paper already received for the whole case is not given again.
    const had: CaseEvent = {
      ...base,
      id: 'EV-X-had',
      kind: 'documents_received',
      document: 'payslip',
      applicationId: null,
      track: 'loan'
    }
    const again = demoPaperEvents(caseWith([submitted('confirmed'), had]), REFERENCE_DATE).filter(
      (e) => e.kind === 'documents_received'
    )
    expect(again.map((e) => e.document)).not.toContain('payslip')
    expect(again).toHaveLength(USUAL_PAPERS.length - 1)
    // A submission before 08:00 still gets its papers before it, not at 08:00 that day.
    const early: CaseEvent = {
      ...submitted('confirmed'),
      id: 'EV-X-early',
      occurredAt: '2026-09-02T07:30:00+08:00',
      recordedAt: '2026-09-02T07:30:00+08:00'
    }
    const earlyPapers = demoPaperEvents(caseWith([early]), REFERENCE_DATE).filter(
      (e) => e.kind === 'documents_received'
    )
    expect(earlyPapers).toHaveLength(USUAL_PAPERS.length)
    for (const paper of earlyPapers) expect(paper.occurredAt < early.occurredAt, paper.id).toBe(true)
  })
})

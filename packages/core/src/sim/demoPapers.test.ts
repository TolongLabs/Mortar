import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEED,
  REFERENCE_DATE,
  STORIES,
  demoPaperEvents,
  generate,
  shiftDates,
  summarizeCases,
  usualPapers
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

  it('leaves every story booking alone', () => {
    expect(extra.filter((e) => e.bookingId >= 'BK-9000')).toEqual([])
  })

  it('leaves the stalled bookings (up to 25) the Jev cache covers alone, so their saved answers keep their hash', () => {
    const summaries = summarizeCases({ ...data, tasks: [] }, REFERENCE_DATE)
    const cached = summaries
      .filter((s) => s.bookingId < 'BK-9000' && s.stallReasons.length > 0)
      .slice(0, 25)
      .map((s) => s.bookingId)
    expect(cached.length).toBeGreaterThan(0)
    const touched = new Set(extra.map((e) => e.bookingId))
    expect(cached.filter((id) => touched.has(id))).toEqual([])
    const after = summarizeCases({ ...data, events: combined, tasks: [] }, REFERENCE_DATE)
    for (const id of cached) {
      expect(after.find((s) => s.bookingId === id)).toEqual(summaries.find((s) => s.bookingId === id))
    }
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
})

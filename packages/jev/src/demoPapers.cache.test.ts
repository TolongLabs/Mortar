import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEED,
  REFERENCE_DATE,
  STORIES,
  USUAL_PAPERS,
  demoPaperEvents,
  generate,
  summarizeCases
} from '@mortar/core'
import type { JevService } from '@mortar/core'
import { precomputeSteps } from './precomputePlan'

// #642: every booking with an open bank holds its usual papers in the demo, the ones a saved Jev answer covers
// and the story bookings too. Those saved answers miss until the cache is regenerated (accepted, #642);
// precomputePlan.test.ts still proves the plan names every step.
describe('demo papers and the Jev cache', () => {
  const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
  const data = {
    bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
    applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
    events: [...generated.events, ...STORIES.flatMap((story) => story.events)]
  }
  const extra = demoPaperEvents(data, REFERENCE_DATE)
  const summaries = summarizeCases({ ...data, events: [...data.events, ...extra], tasks: [] }, REFERENCE_DATE)
  // The guided tour tells Lim's story (BK-9004) with his papers still to collect, so the seed leaves him without them.
  const TOUR_STORY = new Set(['BK-9004'])
  const atOpenBank = (ids: Set<string>) =>
    summaries.filter(
      (s) =>
        ids.has(s.bookingId) &&
        !TOUR_STORY.has(s.bookingId) &&
        !s.spaSigned &&
        !s.buyerWithdrew &&
        s.stage !== 'cancelled' &&
        s.stage !== 'lapsed' &&
        s.applications.length > 0
    )
  const lacking = (ids: Set<string>) =>
    atOpenBank(ids)
      .filter((s) => USUAL_PAPERS.some((k) => !(s.papersOnFile ?? []).some((p) => p.document === k)))
      .map((s) => s.bookingId)

  it('gives every booking a precompute step names, and has a bank, all six usual papers', () => {
    const subjects = new Set(precomputeSteps({} as JevService).map((step) => step.subjectId))
    const bookingSubjects = new Set([...subjects].filter((id) => id.startsWith('BK-')))
    expect(bookingSubjects.size).toBeGreaterThan(25)
    expect(atOpenBank(bookingSubjects).length).toBeGreaterThan(5)
    expect(lacking(bookingSubjects)).toEqual([])
  })

  it('gives every story booking at a bank all six usual papers', () => {
    const stories = new Set(STORIES.map((story) => story.booking.id))
    expect(atOpenBank(stories).length).toBeGreaterThan(3)
    expect(lacking(stories)).toEqual([])
  })

  it('dates each of those papers on or before the first submission', () => {
    const late: string[] = []
    for (const s of summaries) {
      const sent = data.events
        .filter((e) => e.bookingId === s.bookingId && e.kind === 'loan_submitted')
        .map((e) => e.occurredAt.slice(0, 10))
        .sort()[0]
      if (!sent) continue
      for (const p of s.papersOnFile ?? []) if (p.receivedOn > sent) late.push(`${s.bookingId} ${p.document}`)
    }
    expect(late).toEqual([])
  })
})

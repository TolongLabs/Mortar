import { describe, expect, it } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, demoPaperEvents, generate } from '@mortar/core'
import type { JevService } from '@mortar/core'
import { precomputeSteps } from './precomputePlan'

// The saved Jev answers (`server/fixtures/jev-cache.json`) are keyed by what each booking's case looks like.
// Demo papers must not touch a booking a saved answer covers; precomputePlan.test.ts proves the cache still
// answers every step, and this proves the demo data leaves those bookings alone.
describe('demo papers and the Jev cache', () => {
  const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
  const extra = demoPaperEvents(
    {
      bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
      applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
      events: [...generated.events, ...STORIES.flatMap((story) => story.events)]
    },
    REFERENCE_DATE
  )

  it('adds no event to any booking a precompute step names', () => {
    const subjects = new Set(precomputeSteps({} as JevService).map((step) => step.subjectId))
    const bookingSubjects = [...subjects].filter((id) => id.startsWith('BK-'))
    expect(bookingSubjects.length).toBeGreaterThan(25)
    expect(extra.filter((event) => subjects.has(event.bookingId))).toEqual([])
  })

  it('adds no event to a story booking, whose messages the cache holds', () => {
    const stories = new Set(STORIES.map((story) => story.booking.id))
    expect(extra.filter((event) => stories.has(event.bookingId))).toEqual([])
  })
})

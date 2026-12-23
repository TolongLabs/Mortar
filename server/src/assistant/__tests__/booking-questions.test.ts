/** A new booking thread's cards ask in words the masker leaves alone, or the model would read `[NAME_1]` instead. */
import { expect, test } from 'bun:test'
import { bookingOpening, buildAskContext, DEFAULT_SEED, generate, REFERENCE_DATE } from '@mortar/core'
import { createTurnMask } from '../mask-turn'

test("a booking card's question reaches the model as written", () => {
  const { bookings, applications, events } = generate({
    seed: DEFAULT_SEED,
    referenceDate: REFERENCE_DATE,
    bookings: 140
  })
  const context = buildAskContext({
    bookings,
    applications,
    events,
    messages: [],
    playbooks: [],
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: [],
    meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
  })
  const asked = new Set(bookings.flatMap((b) => bookingOpening(context, b.id).questions.map((q) => q.question)))
  expect(asked.size).toBeGreaterThan(5)
  for (const question of asked) expect(createTurnMask().mask(question)).toBe(question)
})

import { beforeAll, describe, expect, it } from 'vitest'
import { learn, runWhatWorks } from './whatWorks'
import type { NextStepTried, PastBooking, TrialBooking, WhatWorksResult } from './whatWorks'

const RUNS = 1_000
const COMPARE: NextStepTried = 'compare_nearby'

/** Every pass mark here was written before the engine. None may be lowered. */
describe('pass marks over runs 1 to 1,000', () => {
  let first: WhatWorksResult[]
  let second: WhatWorksResult[]
  const count = (results: WhatWorksResult[], test: (r: WhatWorksResult) => boolean) => results.filter(test).length
  const kept = (r: WhatWorksResult) => r.outcome === 'kept'

  beforeAll(() => {
    const runs = Array.from({ length: RUNS }, (_, i) => i + 1)
    first = runs.map((run) => runWhatWorks(1, run))
    second = runs.map((run) => runWhatWorks(2, run))
  }, 60_000)

  it('Sample 1 keeps anything in at most 50', () => {
    expect(count(first, kept)).toBeLessThanOrEqual(50)
  })

  it("Sample 1's past records favour the comparison in at least 900", () => {
    expect(count(first, (r) => r.step === COMPARE)).toBeGreaterThanOrEqual(900)
  })

  it('Sample 2 keeps the comparison in at least 900', () => {
    expect(count(second, (r) => kept(r) && r.step === COMPARE)).toBeGreaterThanOrEqual(900)
  })

  it('no other step is kept in more than 20, in either sample', () => {
    for (const results of [first, second]) {
      for (const step of ['call_in_2_days', 'chase_documents_in_3_days', 'second_viewing'] as const) {
        expect(count(results, (r) => kept(r) && r.step === step)).toBeLessThanOrEqual(20)
      }
    }
  })
})

describe('runWhatWorks', () => {
  it('drops the comparison in run 1 of Sample 1 and keeps it in run 1 of Sample 2', () => {
    expect(runWhatWorks(1, 1)).toMatchObject({ outcome: 'dropped', step: COMPARE })
    expect(runWhatWorks(2, 1)).toMatchObject({ outcome: 'kept', step: COMPARE })
  })

  it('gives the same result for the same inputs and a new one for the next run', () => {
    expect(runWhatWorks(1, 7)).toEqual(runWhatWorks(1, 7))
    expect(runWhatWorks(1, 8).past).not.toEqual(runWhatWorks(1, 7).past)
  })

  it('is not changed by a caller that edits a result', () => {
    const before = runWhatWorks(1, 1)
    runWhatWorks(1, 1).hidden.signs.keen = 0
    expect(runWhatWorks(1, 1)).toEqual(before)
  })

  it('puts about half the new bookings in each group, and staff follow about 4 in 5', () => {
    const trials = Array.from({ length: 100 }, (_, i) => runWhatWorks(2, i + 1).trial).filter((t) => t !== null)
    const sum = (read: (t: (typeof trials)[number]) => number) => trials.reduce((n, t) => n + read(t), 0)
    const asked = sum((t) => t.asked.total)
    expect(asked / (trials.length * 1_000)).toBeCloseTo(0.5, 1)
    expect(sum((t) => t.followed) / asked).toBeCloseTo(0.8, 1)
  })

  it('accounts for all 2,000 past bookings and all 1,000 new ones', () => {
    const { past, trial } = runWhatWorks(2, 1)
    expect(past).toHaveLength(4)
    for (const row of past) expect(row.with.total + row.without.total).toBe(2_000)
    expect(trial!.asked.total + trial!.usual.total).toBe(1_000)
    expect(trial!.followed).toBeLessThan(trial!.asked.total)
  })
})

describe('learn', () => {
  const NO_STEPS = {
    compare_nearby: false,
    call_in_2_days: false,
    chase_documents_in_3_days: false,
    second_viewing: false
  }

  /** 2,000 past bookings: half got the comparison, with the share signed set for each half. */
  function past(shareWith: (i: number) => number, shareWithout: number): PastBooking[] {
    return Array.from({ length: 2_000 }, (_, i) => {
      const compared = i % 2 === 0
      const share = compared ? shareWith(i) : shareWithout
      return {
        recordedKeen: i % 4 < 2,
        steps: { ...NO_STEPS, compare_nearby: compared },
        signed: Math.floor(i / 4) % 10 < share * 10
      }
    })
  }

  /** 1,000 new bookings, 500 in each group. `followed` is the share of the first group that got the step. */
  function trial(shareAsked: number, shareUsual: number, followed = 0.8): TrialBooking[] {
    return Array.from({ length: 1_000 }, (_, i) => {
      const asked = i % 2 === 0
      const place = Math.floor(i / 2) % 10
      return { asked, followed: asked && place < followed * 10, signed: place < (asked ? shareAsked : shareUsual) * 10 }
    })
  }

  const favoured = past(() => 0.7, 0.4)

  it('keeps a step that signs clearly more', () => {
    expect(learn(favoured, () => trial(0.6, 0.4))).toMatchObject({
      outcome: 'kept',
      step: COMPARE,
      trial: { finding: 'better', asked: { signed: 300, total: 500 }, usual: { signed: 200, total: 500 } }
    })
  })

  it('drops a step that does worse in the test', () => {
    expect(learn(favoured, () => trial(0.4, 0.6))).toMatchObject({
      outcome: 'dropped',
      step: COMPARE,
      trial: { finding: 'worse' }
    })
  })

  it('drops a step that makes no clear difference', () => {
    expect(learn(favoured, () => trial(0.5, 0.5))).toMatchObject({
      outcome: 'dropped',
      trial: { finding: 'no_clear_difference' }
    })
  })

  it('counts each booking in the group it was put in, followed or not', () => {
    const nobodyFollowed = learn(favoured, () => trial(0.6, 0.4, 0))
    expect(nobodyFollowed.trial).toMatchObject({ followed: 0, asked: { signed: 300, total: 500 } })
    expect(nobodyFollowed.outcome).toBe('kept')
  })

  it('returns Nothing Stood Out, and tries nothing, when no step passes the study', () => {
    let tried = 0
    const result = learn(
      past(() => 0.5, 0.5),
      () => {
        tried += 1
        return trial(0.9, 0.1)
      }
    )
    expect(result).toMatchObject({ outcome: 'nothing_stood_out', step: null, trial: null })
    expect(tried).toBe(0)
  })

  it('needs the newer 800 to agree with the older 1,200', () => {
    const olderOnly = past((i) => (i < 1_200 ? 0.7 : 0.4), 0.4)
    expect(learn(olderOnly, () => trial(0.9, 0.1)).outcome).toBe('nothing_stood_out')
  })

  it('needs the older 1,200 to agree with the newer 800', () => {
    const newerOnly = past((i) => (i < 1_200 ? 0.4 : 0.7), 0.4)
    expect(learn(newerOnly, () => trial(0.9, 0.1)).outcome).toBe('nothing_stood_out')
  })

  it('ranks by the older bookings when more than one step passes', () => {
    // The second viewing is stronger in the older bookings, and the comparison in the newer ones.
    const both = past((i) => (i < 1_200 ? 0.6 : 1), 0.4).map((b, i) => ({
      ...b,
      steps: { ...b.steps, second_viewing: i < 1_200 || i % 4 < 2 ? b.signed : !b.signed && i % 8 < 4 }
    }))
    const tried: NextStepTried[] = []
    const result = learn(both, (step) => {
      tried.push(step)
      return trial(0.6, 0.4)
    })
    expect(result.past.filter((p) => p.stoodOut)).toHaveLength(2)
    expect(tried).toEqual(['second_viewing'])
  })

  it('holds each pass line: 2.5 on the older bookings, 1.645 on the newer, above 2 in the test', () => {
    // Half of each period got the comparison and half of each signed, so one booking more or less crosses the line.
    const period = (total: number, signedWith: number) =>
      Array.from({ length: total }, (_, i): PastBooking => {
        const compared = i < total / 2
        const place = compared ? i : i - total / 2
        return {
          recordedKeen: true,
          steps: { ...NO_STEPS, compare_nearby: compared },
          signed: place < (compared ? signedWith : total / 2 - signedWith)
        }
      })
    const outcome = (olderSigned: number, newerSigned: number) =>
      learn([...period(1_200, olderSigned), ...period(800, newerSigned)], () => trial(0.6, 0.4)).outcome
    expect(outcome(322, 212)).toBe('kept') // 2.54 and 1.70
    expect(outcome(321, 212)).toBe('nothing_stood_out') // 2.42
    expect(outcome(322, 211)).toBe('nothing_stood_out') // 1.55

    // 6 of 8 against 2 of 8 scores exactly 2, which is not above it.
    const exactlyTwo = Array.from({ length: 16 }, (_, i): TrialBooking => {
      const asked = i < 8
      return { asked, followed: asked, signed: i % 8 < (asked ? 6 : 2) }
    })
    expect(learn(favoured, () => exactlyTwo).trial!.finding).toBe('no_clear_difference')
  })

  it('compares keen buyers with keen and unsure with unsure', () => {
    // Keen buyers sign 80% and unsure 20% whatever is done, and keen buyers were compared far more often.
    const mixed = Array.from({ length: 2_000 }, (_, i): PastBooking => {
      const keen = i % 2 === 0
      const compared = Math.floor(i / 2) % 10 < (keen ? 8 : 2)
      return {
        recordedKeen: keen,
        steps: { ...NO_STEPS, compare_nearby: compared },
        signed: Math.floor(i / 20) % 10 < (keen ? 8 : 2)
      }
    })
    const result = learn(mixed, () => trial(0.9, 0.1))
    const row = result.past.find((p) => p.step === COMPARE)!
    expect(row.with.signed / row.with.total).toBeGreaterThan(row.without.signed / row.without.total + 0.3)
    expect(result.outcome).toBe('nothing_stood_out')
  })
})

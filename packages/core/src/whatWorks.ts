import { createRng } from './sim/random'
import type { Rng } from './sim/random'

/**
 * What Works: finds a next step that seems to get more SPAs signed, tests it
 * fairly, then keeps or drops it. Plain arithmetic on made-up bookings.
 *
 * `learn` decides, and sees only what a developer could record: past bookings,
 * and a way to try one step on new ones. The rule hidden in a sample stays in
 * `makeSample`, which `learn` never receives.
 */

const NEXT_STEPS_TRIED = ['compare_nearby', 'call_in_2_days', 'chase_documents_in_3_days', 'second_viewing'] as const
export type NextStepTried = (typeof NEXT_STEPS_TRIED)[number]

export type WhatWorksSample = 1 | 2

/** A finished booking as staff recorded it. `recordedKeen` can be wrong. */
export interface PastBooking {
  recordedKeen: boolean
  steps: Record<NextStepTried, boolean>
  signed: boolean
}

/** A new booking in the test. `asked` is the group it was put in, whatever staff then did. */
export interface TrialBooking {
  asked: boolean
  followed: boolean
  signed: boolean
}

export interface SignedCount {
  signed: number
  total: number
}

export interface PastResult {
  step: NextStepTried
  /** Plain counts over every past booking, before keen and unsure buyers are told apart. */
  with: SignedCount
  without: SignedCount
  /** Stood out in the older bookings and again in the newer ones. */
  stoodOut: boolean
}

export interface TrialResult {
  asked: SignedCount
  /** Of `asked`, the bookings where staff took the step. */
  followed: number
  usual: SignedCount
  finding: 'better' | 'worse' | 'no_clear_difference'
}

export interface Learned {
  outcome: 'kept' | 'dropped' | 'nothing_stood_out'
  /** The step tested, or null when nothing stood out. */
  step: NextStepTried | null
  past: PastResult[]
  trial: TrialResult | null
}

/** What was planted in a sample. For the screen to reveal after a run, never for `learn`. */
export interface HiddenRule {
  /** The chance a keen or an unsure buyer signs with no comparison. */
  signs: { keen: number; unsure: number }
  /** The chance a keen or an unsure past buyer was given a comparison. */
  compared: { keen: number; unsure: number }
  /** Added to the chance of signing by a comparison. */
  comparisonAdds: number
}

export interface WhatWorksResult extends Learned {
  sample: WhatWorksSample
  run: number
  hidden: HiddenRule
}

const PAST_BOOKINGS = 2_000
const OLDER_BOOKINGS = 1_200
const NEW_BOOKINGS = 1_000

const OLDER_PASS = 2.5
const NEWER_PASS = 1.645
const TRIAL_PASS = 2

const HIDDEN: Record<WhatWorksSample, HiddenRule> = {
  1: { signs: { keen: 0.7, unsure: 0.3 }, compared: { keen: 0.75, unsure: 0.15 }, comparisonAdds: 0 },
  2: { signs: { keen: 0.6, unsure: 0.3 }, compared: { keen: 0.4, unsure: 0.4 }, comparisonAdds: 0.15 }
}

const KEEN_SHARE = 0.5
const RECORD_WRONG = 0.2
const FOLLOWED_SHARE = 0.8
const OTHER_STEPS = { call_in_2_days: 0.5, chase_documents_in_3_days: 0.35, second_viewing: 0.3 }

/** Run 1 is the first run. The same sample and run always give the same result. */
export function runWhatWorks(sample: WhatWorksSample, run: number): WhatWorksResult {
  const hidden = HIDDEN[sample]
  const { past, tryStep } = makeSample(hidden, createRng(run))
  return { sample, run, ...learn(past, tryStep), hidden: structuredClone(hidden) }
}

/** Studies the past, tries the step that stood out most on new bookings, then keeps or drops it. */
export function learn(past: PastBooking[], tryStep: (step: NextStepTried) => TrialBooking[]): Learned {
  const older = past.slice(0, OLDER_BOOKINGS)
  const newer = past.slice(OLDER_BOOKINGS)
  const studied = NEXT_STEPS_TRIED.map((step) => {
    const score = likeWithLikeScore(older, step)
    return { step, score, stoodOut: score > OLDER_PASS && likeWithLikeScore(newer, step) > NEWER_PASS }
  })
  const results = studied.map(({ step, stoodOut }) => ({
    step,
    with: countSigned(past.filter((b) => b.steps[step])),
    without: countSigned(past.filter((b) => !b.steps[step])),
    stoodOut
  }))

  const [best] = studied.filter((s) => s.stoodOut).sort((a, b) => b.score - a.score)
  if (!best) return { outcome: 'nothing_stood_out', step: null, past: results, trial: null }

  const trial = readTrial(tryStep(best.step))
  return { outcome: trial.finding === 'better' ? 'kept' : 'dropped', step: best.step, past: results, trial }
}

/** Counts each booking in the group it was put in, followed or not, so staff choice cannot tilt the test. */
function readTrial(bookings: TrialBooking[]): TrialResult {
  const askedGroup = bookings.filter((b) => b.asked)
  const asked = countSigned(askedGroup)
  const usual = countSigned(bookings.filter((b) => !b.asked))
  const z = twoGroupZ(asked, usual)
  return {
    asked,
    followed: askedGroup.filter((b) => b.followed).length,
    usual,
    finding: z > TRIAL_PASS ? 'better' : z < -TRIAL_PASS ? 'worse' : 'no_clear_difference'
  }
}

/**
 * Mantel-Haenszel z: compares buyers recorded as keen with each other, and
 * unsure with each other, then adds the two up. Above 0 favours the step.
 */
function likeWithLikeScore(bookings: PastBooking[], step: NextStepTried): number {
  let difference = 0
  let variance = 0
  for (const keen of [true, false]) {
    const group = bookings.filter((b) => b.recordedKeen === keen)
    const given = countSigned(group.filter((b) => b.steps[step]))
    const all = countSigned(group)
    if (all.total < 2) continue
    const notGiven = all.total - given.total
    const notSigned = all.total - all.signed
    difference += given.signed - (given.total * all.signed) / all.total
    variance += (given.total * notGiven * all.signed * notSigned) / (all.total ** 2 * (all.total - 1))
  }
  return variance > 0 ? difference / Math.sqrt(variance) : 0
}

/** Pooled two-group z. Above 0 favours `a`. */
function twoGroupZ(a: SignedCount, b: SignedCount): number {
  const share = (a.signed + b.signed) / (a.total + b.total)
  const variance = share * (1 - share) * (1 / a.total + 1 / b.total)
  return variance > 0 ? (a.signed / a.total - b.signed / b.total) / Math.sqrt(variance) : 0
}

function countSigned(bookings: { signed: boolean }[]): SignedCount {
  return { signed: bookings.filter((b) => b.signed).length, total: bookings.length }
}

/** Makes the bookings. Only `past` and `tryStep` leave here, and neither carries who was really keen. */
function makeSample(hidden: HiddenRule, rng: Rng) {
  const makeBuyer = () => {
    const kind: 'keen' | 'unsure' = rng.chance(KEEN_SHARE) ? 'keen' : 'unsure'
    const recordedKeen = (kind === 'keen') !== rng.chance(RECORD_WRONG)
    const steps: Record<NextStepTried, boolean> = {
      compare_nearby: rng.chance(hidden.compared[kind]),
      call_in_2_days: rng.chance(OTHER_STEPS.call_in_2_days),
      chase_documents_in_3_days: rng.chance(OTHER_STEPS.chase_documents_in_3_days),
      second_viewing: rng.chance(OTHER_STEPS.second_viewing)
    }
    return { kind, recordedKeen, steps }
  }
  const signs = (kind: 'keen' | 'unsure', compared: boolean) =>
    rng.chance(hidden.signs[kind] + (compared ? hidden.comparisonAdds : 0))

  const past = Array.from({ length: PAST_BOOKINGS }, (): PastBooking => {
    const { kind, recordedKeen, steps } = makeBuyer()
    return { recordedKeen, steps, signed: signs(kind, steps.compare_nearby) }
  })

  const tryStep = (step: NextStepTried) =>
    Array.from({ length: NEW_BOOKINGS }, (): TrialBooking => {
      const { kind, steps } = makeBuyer()
      const asked = rng.chance(0.5)
      const followed = asked && rng.chance(FOLLOWED_SHARE)
      const given = { ...steps, [step]: followed }
      return { asked, followed, signed: signs(kind, given.compare_nearby) }
    })

  return { past, tryStep }
}

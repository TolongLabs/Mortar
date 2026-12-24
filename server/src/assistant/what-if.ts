/**
 * `show_what_if`: the past pace carried on, with a control for the one thing assumed: how much faster or slower the pace
 * gets. Code works out every figure from `projectPace`. The percentage is an assumption the person can change, and is
 * never a fact or the forecast.
 */
import {
  changePace,
  MAX_PROJECTION_MONTHS,
  monthName,
  PROJECTION_MEASURES,
  projectionCount,
  projectionFigure,
  projectPace,
  type Projection,
  type Snapshot,
  WHAT_IF_LIMITS
} from '@mortar/core'

/** The projection at the past pace, and the change asked about. The page works out the rest with `changePace`. */
export type WhatIfBlock = { kind: 'what_if'; change: number; drawnAt: string } & Projection

export { WHAT_IF_LIMITS }

export const WHAT_IF_DECLARATION = {
  name: 'show_what_if',
  description:
    'Show what the coming months look like if the pace of SPA signings, new bookings or their value changes by a ' +
    'percentage, beside the past pace carried on, with a slider for the person to try others. Use it for "what if ' +
    'signings slow down by a fifth" or "if we book 30% more". Mortar works out every figure.',
  parameters: {
    type: 'object',
    properties: {
      measure: { type: 'string', enum: [...PROJECTION_MEASURES] },
      months: { type: 'integer', minimum: 1, maximum: MAX_PROJECTION_MONTHS },
      change: {
        type: 'integer',
        minimum: WHAT_IF_LIMITS.least,
        maximum: WHAT_IF_LIMITS.most,
        description: 'The change in the pace, in percent: -20 for a fifth slower, 30 for 30% faster'
      }
    },
    required: ['measure', 'months', 'change']
  }
} as const

/** `args` are the model's own. `bookingIds` is every booking the result, or the reason for none, rests on. */
export function runWhatIf(
  args: { measure?: unknown; months?: unknown; change?: unknown },
  scoped: Snapshot,
  drawnAt: string
): { block: WhatIfBlock | null; text: string; bookingIds?: string[] } {
  const refuse = (text: string) => ({ block: null, text })
  const measure = PROJECTION_MEASURES.find((known) => known === args.measure)
  if (!measure) return refuse('There is no such measure. Nothing was shown.')
  const { months, change } = args
  if (typeof months !== 'number' || !Number.isInteger(months) || months < 1 || months > MAX_PROJECTION_MONTHS) {
    return refuse(
      `months is a whole number from 1 to ${MAX_PROJECTION_MONTHS}. Nothing was shown. For longer, show ${MAX_PROJECTION_MONTHS} and say so.`
    )
  }
  const { least, most } = WHAT_IF_LIMITS
  if (typeof change !== 'number' || !Number.isInteger(change) || change < least || change > most) {
    return refuse(`change is a whole number from ${least} to ${most}, in percent. Nothing was shown.`)
  }
  if (change === 0) return refuse('A change of 0 is the past pace itself: use show_projection. Nothing was shown.')

  const worked = projectPace(scoped, measure, months)
  const { projection, bookingIds } = worked
  if (!projection) return { block: null, bookingIds, text: `${worked.reason} Nothing was shown.` }

  const past = projection.total.expected
  const changed = changePace(projection, change).total.expected
  const gap = Math.abs(changed - past)
  const [first, last] = [projection.months[0]!, projection.months[projection.months.length - 1]!]
  const span =
    months === 1 ? `in ${monthName(first.month)}` : `from ${monthName(first.month)} to ${monthName(last.month)}`
  const difference =
    gap === 0
      ? 'none'
      : `${measure === 'booking_value' ? projectionFigure(measure, gap) : gap} ${changed > past ? 'more' : 'fewer'}`
  return {
    block: { kind: 'what_if', ...projection, change, drawnAt },
    bookingIds,
    text: [
      'Shown under your words, with a slider for the change.',
      `at the past pace ${span}: about ${projectionCount(measure, past)}`,
      `at a pace ${Math.abs(change)}% ${change < 0 ? 'slower' : 'faster'} ${span}: about ${projectionCount(measure, changed)}`,
      `difference: ${difference}`,
      'The change is an assumption, not a record, and the person can move it with the slider. ' +
        'Say that it is an assumption, and never call it the forecast.'
    ].join('\n')
  }
}

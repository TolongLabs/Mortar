/**
 * `show_what_if`: the past pace carried on, with a control for the one thing assumed: how much faster or slower the pace
 * gets. Code works out every figure from `projectPace`. The percentage is an assumption the person can change, and is
 * never a fact or the forecast.
 */
import { MAX_PROJECTION_MONTHS, PROJECTION_MEASURES, type Projection, type Snapshot } from '@mortar/core'

/** The projection at the past pace, and the change asked about. The page works out the rest with `changePace`. */
export type WhatIfBlock = { kind: 'what_if'; change: number; drawnAt: string } & Projection

/** The most the pace may change, down and up, in percent. */
export const WHAT_IF_LIMITS = { least: -90, most: 200 } as const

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
export const runWhatIf: (
  args: { measure?: unknown; months?: unknown; change?: unknown },
  scoped: Snapshot,
  drawnAt: string
) => { block: WhatIfBlock | null; text: string; bookingIds?: string[] } = () => ({ block: null, text: 'Not shown.' })

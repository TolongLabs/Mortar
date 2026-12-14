import { ballInCourt, type CaseSummary, type Stage } from '@mortar/core'

export type PipelineStageId = 'buyer' | 'bank' | 'solicitor' | 'spa' | 'developer'

export interface PipelineStageCounts {
  total: number
  stalled: number
}

export interface PipelineCounts {
  buyer: PipelineStageCounts
  bank: PipelineStageCounts
  solicitor: PipelineStageCounts
  spa: { total: number }
  developer: PipelineStageCounts
}

/** Closed means the booking will never move again; `spa_signed` still has a legal file to close, so it stays Active. */
export const CLOSED_STAGES = new Set<Stage>(['disbursed', 'cancelled', 'lapsed'])

/** True when a booking is on the default Active view (not disbursed, cancelled or lapsed). */
export function isActiveBooking(summary: Pick<CaseSummary, 'stage'>): boolean {
  return !CLOSED_STAGES.has(summary.stage)
}

/**
 * Counts active bookings by current holder (`ballInCourt`) or signed SPA.
 * Shared by Overview (`BookingHolders`) and Bookings (`BookingPipelineFlow`).
 */
export function countBookingHolders(cases: readonly CaseSummary[]): PipelineCounts {
  const counts: PipelineCounts = {
    buyer: { total: 0, stalled: 0 },
    bank: { total: 0, stalled: 0 },
    solicitor: { total: 0, stalled: 0 },
    spa: { total: 0 },
    developer: { total: 0, stalled: 0 }
  }

  for (const summary of cases) {
    if (!isActiveBooking(summary)) continue
    if (summary.spaSigned || summary.stage === 'spa_signed') {
      counts.spa.total++
      continue
    }
    const { holder, stalled } = ballInCourt(summary)
    if (holder === 'buyer') {
      counts.buyer.total++
      if (stalled) counts.buyer.stalled++
    } else if (holder === 'bank') {
      counts.bank.total++
      if (stalled) counts.bank.stalled++
    } else if (holder === 'solicitor') {
      counts.solicitor.total++
      if (stalled) counts.solicitor.stalled++
    } else if (holder === 'developer') {
      counts.developer.total++
      if (stalled) counts.developer.stalled++
    }
  }

  return counts
}

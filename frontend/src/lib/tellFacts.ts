import { pickOffer, type NextActionFacts } from '@mortar/core'
import type { TellContext } from '@/lib/api'

/**
 * `nextAction`'s facts for one booking: the offer to act on (`pickOffer`: ended offers ignored, earliest first)
 * and the booking's own bankers. The bank and day come from the same offer. No context, no facts.
 */
export function tellFacts(
  tell: TellContext | null | undefined,
  bookingId: string,
  today: string
): NextActionFacts | undefined {
  if (!tell) return undefined
  const offer = pickOffer(tell.offers[bookingId] ?? [], today)
  return {
    offerAcceptBy: offer?.acceptBy ?? null,
    offerBank: offer?.bank ?? null,
    bankers: tell.bankers[bookingId] ?? {}
  }
}

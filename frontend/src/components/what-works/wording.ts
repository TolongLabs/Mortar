import type { NextStepTried, SignedCount, WhatWorksResult } from '@mortar/core'

/** Each step as the screen names it, and the label of the group asked to take it. */
export const STEP_WORDING: Record<NextStepTried, { name: string; asked: string }> = {
  compare_nearby: { name: 'Compare Nearby Projects', asked: 'Asked To Compare' },
  call_in_2_days: { name: 'Call Within 2 Days', asked: 'Asked To Call' },
  chase_documents_in_3_days: { name: 'Chase Documents Within 3 Days', asked: 'Asked To Chase' },
  second_viewing: { name: 'Offer A Second Viewing', asked: 'Asked To Offer' }
}

export const count = (n: number) => n.toLocaleString('en-MY')
export const percent = (share: number) => `${Math.round(share * 100)}%`
export const signedShare = ({ signed, total }: SignedCount) => `${Math.round((100 * signed) / total)}%`
export const signedOf = ({ signed, total }: SignedCount) => `${count(signed)} of ${count(total)} signed`

/** The one sentence under a result. */
export function resultSentence({ outcome, trial }: WhatWorksResult): string {
  if (outcome === 'nothing_stood_out') return 'No step held up in past bookings, so Mortar keeps none.'
  if (outcome === 'kept') return 'It looked good in past bookings. In a fair test, a larger share of buyers signed.'
  return trial?.finding === 'worse'
    ? 'It looked good in past bookings. In a fair test, a smaller share of buyers signed.'
    : 'It looked good in past bookings. In a fair test it made no clear difference.'
}

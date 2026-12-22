import type { NextStepTried } from '@mortar/core'

/** Each step as the screen names it, and the label of the group asked to take it. */
export const STEP_WORDING: Record<NextStepTried, { name: string; asked: string }> = {
  compare_nearby: { name: 'Compare Nearby Projects', asked: 'Asked To Compare' },
  call_in_2_days: { name: 'Call Within 2 Days', asked: 'Asked To Call' },
  chase_documents_in_3_days: { name: 'Chase Documents Within 3 Days', asked: 'Asked To Chase' },
  second_viewing: { name: 'Offer A Second Viewing', asked: 'Asked To Offer' }
}

export const count = (n: number) => n.toLocaleString('en-MY')

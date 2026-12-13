/**
 * Pass To: one desk hands an open case to another. The server records a
 * confirmed `passed_to` event carrying the receiving desk in `targetDesk`, with
 * the note `<From> passed this to <To>: <note>` for the timeline.
 */
import type { Persona } from './types'

/** The desks a case can be passed to, named as `OwnerRole` names them. */
export type PassDesk = 'sales_admin' | 'loan_admin' | 'legal'

export const PASS_DESKS: readonly PassDesk[] = ['sales_admin', 'loan_admin', 'legal']
export const PASS_DESK_LABELS: Record<PassDesk, string> = {
  sales_admin: 'Sales Admin',
  loan_admin: 'Loan Admin',
  legal: 'Legal Admin'
}
/** The desk each persona works from; a Manager passes on no desk's behalf. */
export const PERSONA_DESK: Record<Persona, PassDesk | null> = {
  'sales-admin': 'sales_admin',
  'loan-admin': 'loan_admin',
  'legal-admin': 'legal',
  manager: null
}
export const PASS_NOTE_MAX = 200

/** The event note the server stores. */
export const passNote = (persona: Persona, to: PassDesk, note: string): string => {
  const from = PERSONA_DESK[persona]
  return `${from ? PASS_DESK_LABELS[from] : 'Manager'} passed this to ${PASS_DESK_LABELS[to]}: ${note}`
}

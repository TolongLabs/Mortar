import { caseRuleProblem, isClosed, signedSpaProblem } from '../caseRules'
import type { DocumentKind, Persona, Track } from '../types'
import type { DocEventDraft, Decision, DocType, Reading, VisibleBooking } from './types'

const BUYER_DOCS: Partial<Record<DocType, DocumentKind>> = {
  payslip: 'payslip',
  epf_statement: 'epf_statement',
  bank_statement: 'bank_statement',
  ic_copy: 'ic_copy',
  employment_letter: 'employment_letter',
  tax_form: 'tax_form'
}

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, '')
const unitKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Open for an event on `track`: not cancelled or lapsed; a signed SPA closes sales and legal events but not loan ones. */
const isOpen = (v: VisibleBooking, track: Track) => !isClosed(v.summary) && (track === 'loan' || !v.summary.spaSigned)

const noMatch = (...reasons: string[]): Decision => ({ kind: 'no_match', reasons })

/** The event a document of this type records on `v`, or why it cannot be worked out. */
function draftFor(reading: Reading, type: DocType, v: VisibleBooking): DocEventDraft | string {
  const base = { applicationId: null, document: null, occurredOn: null }
  switch (type) {
    case 'signed_spa':
      return { ...base, kind: 'spa_signed', track: 'legal' }
    case 'loan_agreement_signed':
      return { ...base, kind: 'loan_agreement_signed', track: 'loan' }
    case 'spa_appointment_letter': {
      const d = reading.appointmentDate
      if (!d) return 'The file does not say when the SPA appointment is.'
      if (d.confidence !== 'high')
        return 'The file shows more than one appointment date, so Mortar cannot tell which is right.'
      return { ...base, kind: 'spa_appointment_set', track: 'legal', occurredOn: d.value }
    }
    case 'letter_of_offer': {
      if (!reading.bank) return 'The file does not say which bank made the offer.'
      const bank = squash(reading.bank.value)
      const apps = v.applications.filter((a) => squash(a.bank) === bank)
      if (apps.length !== 1) return `The booking has no single loan application for ${reading.bank.value}.`
      return { ...base, kind: 'loan_approved', track: 'loan', applicationId: apps[0].id }
    }
    default:
      return { ...base, kind: 'documents_received', track: 'loan', document: BUYER_DOCS[type] ?? null }
  }
}

const sameDay = (iso: string, day: string | null) => day === null || iso.slice(0, 10) === day

/**
 * What to do with a document read as `reading`, given the bookings the uploader may see.
 * Automatic only when all six sure-rule conditions hold; a proposal needs one booking and a
 * complete event; anything else is no match, with plain reasons that never name other bookings.
 * `ctx.persona` is kept for the contract: who may record an update is booking visibility,
 * which the caller applies when it builds `visible`.
 */
export function decide(
  reading: Reading,
  visible: VisibleBooking[],
  ctx: { persona: Persona; ai: boolean; pasted?: boolean }
): Decision {
  const ics = new Set(reading.ics.map((f) => f.value))
  if (ics.size === 0) return noMatch('Mortar could not find an ID number in this file.')
  const candidates = visible.filter((v) => ics.has(v.booking.buyer.ic))
  if (candidates.length === 0) return noMatch('The ID number in this file does not match a booking you can open.')
  if (candidates.length > 1)
    return noMatch('The ID number in this file matches more than one booking. Pick the booking by hand.')
  const v = candidates[0]

  const type = reading.docType
  if (!type) return noMatch('Mortar could not tell what kind of document this is.')
  if (type.confidence !== 'high')
    return noMatch('This file looks like more than one kind of document, so Mortar cannot tell what it records.')

  const draft = draftFor(reading, type.value, v)
  if (typeof draft === 'string') return noMatch(draft)

  const refused = caseRuleProblem(v.summary, draft.kind, draft.applicationId)
  if (refused) return noMatch(refused)
  const needsSpa = signedSpaProblem(draft.kind, v.booking.id, v.events)
  if (needsSpa) return noMatch('This booking has no signed SPA on record yet, so this update cannot be recorded.')

  const duplicate = v.events.some(
    (e) =>
      (e.status === 'confirmed' || e.status === 'provisional') &&
      e.kind === draft.kind &&
      (draft.kind === 'documents_received' || e.applicationId === draft.applicationId) &&
      e.document === draft.document &&
      (draft.kind !== 'spa_appointment_set' || sameDay(e.occurredAt, draft.occurredOn))
  )
  if (duplicate) return noMatch('This update is already on the booking.')

  const reasons: string[] = []
  if (reading.ics.some((f) => f.value === v.booking.buyer.ic && f.confidence !== 'high'))
    reasons.push('IC number read from an unclear scan')
  if (ctx.pasted) reasons.push('Pasted messages always need a person to confirm.')
  if (ctx.ai) reasons.push('Mortar needed AI help to read this file, so a person must check it.')
  if (!isOpen(v, draft.track))
    reasons.push('The SPA is already signed on this booking, so a person must check this update.')
  if (reading.name && squash(reading.name.value) !== squash(v.booking.buyer.name))
    reasons.push('The name in the file is different from the buyer on the booking.')
  if (reading.unit && unitKey(reading.unit.value) !== unitKey(v.booking.unit))
    reasons.push('The unit in the file is different from the booking unit.')
  if (reasons.length === 0) return { kind: 'auto', bookingId: v.booking.id, event: draft }
  return { kind: 'proposal', bookingId: v.booking.id, event: draft, reasons }
}

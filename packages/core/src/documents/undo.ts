import type { CaseEvent, Persona } from '../types'

const DAY_MS = 86_400_000

/**
 * Whether an automatic update may be undone now: within 24 hours of `autoAppliedAt`,
 * still confirmed, and with no later confirmed event on the same track resting on it.
 * The caller has already checked the actor can see the booking, which is the whole
 * permission rule for recording an update, so any such actor may undo; `uploadedBy` and
 * `actor` are part of the contract for callers that want to tell the uploader apart.
 */
export function canUndo(args: {
  event: CaseEvent
  laterEvents: CaseEvent[]
  autoAppliedAt: string
  now: Date
  actor: { name: string; persona: Persona }
  uploadedBy: string
}): { ok: true } | { ok: false; reason: string } {
  const { event, laterEvents, autoAppliedAt, now } = args
  if (event.status !== 'confirmed') return { ok: false, reason: 'This update was already undone.' }
  const applied = Date.parse(autoAppliedAt)
  if (!Number.isFinite(applied) || now.getTime() - applied > DAY_MS)
    return { ok: false, reason: 'Undo is only open for 24 hours after the automatic update.' }
  const dependent = laterEvents.some((e) => e.id !== event.id && e.status === 'confirmed' && e.track === event.track)
  if (dependent)
    return { ok: false, reason: 'Later updates on this booking depend on this one, so it can no longer be undone.' }
  // The signed SPA also carries the loan track and any later close-out, whatever track those are on.
  const rests = (k: string) =>
    k === 'cancelled' ||
    k === 'lapsed' ||
    (event.kind === 'spa_signed' && (k === 'loan_agreement_signed' || k === 'disbursed'))
  if (laterEvents.some((e) => e.id !== event.id && e.status === 'confirmed' && rests(e.kind)))
    return { ok: false, reason: 'Later updates on this booking depend on this one, so it can no longer be undone.' }
  return { ok: true }
}

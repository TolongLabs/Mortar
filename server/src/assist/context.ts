/**
 * What the next-action rules need and the case summary does not hold: each open offer's end day, and the banker's
 * name per bank. Read-only, and only for the bookings the person may open. No IC, phone or buyer name.
 */
import { canAccessBooking, createAssignmentAccessContext, pickOffer } from '@mortar/core'
import type { IsoDate, NextActionFacts, StaffProfile } from '@mortar/core'
import type { Database } from '../../db/index'

export interface TellContext {
  /** Per booking: the latest offer of each bank that a later edit has not replaced; none once the buyer's yes is recorded. */
  offers: Record<string, { bank: string; acceptBy: IsoDate | null }[]>
  /** The banker last used for each bank, from the visible applications. */
  bankers: Record<string, string>
}

const key = (bank: string) => bank.trim().toLowerCase()

export async function tellContext(db: Database, profile: StaffProfile, today: IsoDate): Promise<TellContext> {
  const data = await db.caseData()
  const access = createAssignmentAccessContext(data, today)
  const visible = new Set(data.bookings.filter((b) => canAccessBooking(b, profile, access)).map((b) => b.id))
  const said = new Set(
    data.events.filter((e) => e.kind === 'loan_approved' && e.status === 'confirmed').map((e) => e.bookingId)
  )

  const rows = ((await db.flow?.listOffers()) ?? []).filter((r) => visible.has(r.bookingId) && !said.has(r.bookingId))
  const replaced = new Set(rows.flatMap((r) => (typeof r.data.replaces === 'string' ? [r.data.replaces] : [])))
  const latest = new Map<string, Map<string, { bank: string; acceptBy: IsoDate | null }>>()
  for (const r of rows) {
    if (replaced.has(r.id)) continue
    const bank = String(r.data.bank ?? '').trim()
    if (!bank) continue
    const perBooking = latest.get(r.bookingId) ?? new Map()
    perBooking.set(key(bank), { bank, acceptBy: (r.data.acceptBy as IsoDate | null) ?? null })
    latest.set(r.bookingId, perBooking)
  }
  const offers = Object.fromEntries([...latest].map(([id, banks]) => [id, [...banks.values()]]))

  // The most recent submission to each bank names its banker.
  const sentAt = new Map(
    data.events.filter((e) => e.kind === 'loan_submitted').map((e) => [e.applicationId, e.occurredAt])
  )
  const best = new Map<string, { banker: string; at: string; bank: string }>()
  for (const a of data.applications) {
    if (!visible.has(a.bookingId) || !a.banker.trim()) continue
    const at = sentAt.get(a.id) ?? ''
    const cur = best.get(key(a.bank))
    if (!cur || at >= cur.at) best.set(key(a.bank), { banker: a.banker, at, bank: a.bank })
  }
  return { offers, bankers: Object.fromEntries([...best.values()].map((b) => [b.bank, b.banker])) }
}

/** The facts for one booking: its open offer to act on (core's pick), and the bankers. */
export function factsFor(context: TellContext, bookingId: string, today: IsoDate): NextActionFacts {
  const open = pickOffer(context.offers[bookingId] ?? [], today)
  return { offerAcceptBy: open?.acceptBy ?? null, offerBank: open?.bank ?? null, bankers: context.bankers }
}

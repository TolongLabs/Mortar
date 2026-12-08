/**
 * What the Sales Chart's unit card says about the selected unit, as plain
 * strings: where it is, its state, and for a case on the viewer's desk the
 * buyer, price and next step a sales manager asks for first. Pure, so it is
 * tested without rendering.
 */
import type { ChartUnit, UnitState } from '@mortar/core'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { formatRm } from '@/components/case/format'
import { nextStepFor } from '@/components/case/nextStep'
import { OWNER_ROLE_LABELS } from '@/components/case/OwnerBadge'
import { NEXT_ACTION_LABELS, ownerName } from '@/components/chase/chase'

export type UnitOverview =
  | {
      kind: 'case'
      code: string
      location: string
      state: UnitState
      buyer: string
      bookingId: string
      /** The full booking price: never a loss, never cash received. */
      price: string
      nextStep: string | null
    }
  | {
      kind: 'held'
      code: string
      location: string
      state: UnitState
      heldBy: string
    }
  | { kind: 'available'; code: string; location: string; state: 'available' }

/** `Block A · Floor 12 · Unit 03`, without the block when the project has none. */
export function unitLocation(unit: ChartUnit): string {
  const place = `Floor ${unit.floorLabel} · Unit ${unit.unitLabel}`
  return unit.block ? `Block ${unit.block} · ${place}` : place
}

export function unitOverview(unit: ChartUnit, row: BookingRow | null): UnitOverview {
  const location = unitLocation(unit)
  if (unit.state === 'available') return { kind: 'available', code: unit.code, location, state: 'available' }
  const state = unit.state
  if (!row)
    return {
      kind: 'held',
      code: unit.code,
      location,
      state,
      heldBy: unit.heldBy ?? 'Another'
    }
  const { booking, summary } = row
  const next = nextStepFor(booking, summary, NEXT_ACTION_LABELS)
  const step = next.defaultStep
  return {
    kind: 'case',
    code: unit.code,
    location,
    state,
    buyer: booking.buyer.name,
    bookingId: booking.id,
    price: formatRm(booking.priceRm),
    nextStep: next.waitingOnNobody
      ? null
      : `${step.label} · ${OWNER_ROLE_LABELS[step.ownerRole]} · ${ownerName(step.ownerRole, booking)}`
  }
}

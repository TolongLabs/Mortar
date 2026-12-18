import { describe, expect, test } from 'vitest'
import { projectFigures, soldBookings } from './forecastNearby'
import type { Booking, CaseEvent, EventKind, EvidenceStatus } from './types'

const booking = { id: 'BK-1', bookingDate: '2026-04-01', bumiputera: false } as unknown as Booking
const event = (kind: EventKind, status: EvidenceStatus, occurredAt = '2026-04-11T10:00:00+08:00'): CaseEvent =>
  ({ id: `e-${kind}-${status}`, bookingId: 'BK-1', kind, status, occurredAt, recordedAt: occurredAt }) as CaseEvent

describe('the sold count and days to SPA stand on confirmed events only', () => {
  test.each([['provisional'], ['disputed'], ['superseded']] as const)(
    'a %s cancellation leaves the booking counted as sold',
    (status) => {
      const signed = event('spa_signed', 'confirmed')
      expect(soldBookings([booking], [signed, event('cancelled', status)])).toHaveLength(1)
      expect(soldBookings([booking], [signed, event('lapsed', status)])).toHaveLength(1)
    }
  )

  test('a confirmed cancellation takes the booking out', () => {
    expect(soldBookings([booking], [event('spa_signed', 'confirmed'), event('cancelled', 'confirmed')])).toHaveLength(0)
  })

  test('booked is not sold: only a confirmed signing counts', () => {
    expect(soldBookings([booking], [])).toHaveLength(0)
    expect(soldBookings([booking], [event('spa_signed', 'provisional')])).toHaveLength(0)
    expect(soldBookings([booking], [event('spa_signed', 'confirmed')])).toHaveLength(1)
  })

  test.each([['provisional'], ['disputed'], ['superseded']] as const)(
    'a %s signing gives no days to SPA, a confirmed one does',
    (status) => {
      const ours = (events: CaseEvent[]) => projectFigures({ bookings: [booking], events })[0]!
      expect(ours([event('spa_signed', status)]).daysToSpa).toBeNull()
      expect(ours([event('spa_signed', 'confirmed')]).daysToSpa).toBe(10)
    }
  )
})

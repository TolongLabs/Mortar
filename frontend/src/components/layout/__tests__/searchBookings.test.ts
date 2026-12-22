import { describe, expect, it } from 'vitest'
import { STORIES } from '@mortar/core'
import { MAX_RESULTS, searchBookings } from '../searchBookings'

const bookings = STORIES.map((s) => s.booking)
const last = bookings[bookings.length - 1]!

describe('searchBookings', () => {
  it('leads with the bookings named first, in their order, among the matches', () => {
    const second = bookings[2]!
    const found = searchBookings(bookings, 'BK-', [last.id, second.id])
    expect(found.slice(0, 2).map((b) => b.id)).toEqual([last.id, second.id])
  })

  it('returns eight at most', () => {
    const many = [...bookings, ...bookings]
    expect(many.length).toBeGreaterThan(MAX_RESULTS)
    expect(searchBookings(many, '')).toHaveLength(MAX_RESULTS)
  })
})

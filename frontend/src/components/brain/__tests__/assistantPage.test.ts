import { describe, expect, it } from 'vitest'
import { assistantPage } from '../assistantPage'

describe('assistantPage', () => {
  it.each([
    ['/chase', { name: 'Overview' }],
    ['/bookings', { name: 'Bookings' }],
    ['/bookings/BK-9001', { name: 'Case', bookingId: 'BK-9001' }],
    ['/legal', { name: 'Legal' }],
    ['/team', { name: 'Team' }],
    ['/sales-chart', { name: 'Sales Chart' }],
    ['/forecast', { name: 'Forecast' }],
    ['/what-works', { name: 'What Works' }],
    ['/documents/upload', { name: 'Upload Document' }],
    ['/import', { name: 'Add Bookings' }],
    ['/settings', { name: 'Settings' }]
  ])('maps %s to %j', (pathname, page) => {
    expect(assistantPage(pathname)).toEqual(page)
  })

  it('normalizes a URL-encoded case ID', () => {
    expect(assistantPage('/bookings/%20bk-9001%20')).toEqual({ name: 'Case', bookingId: 'BK-9001' })
  })

  it('omits a case ID that does not match the booking ID format', () => {
    expect(assistantPage('/bookings/unrecognized')).toEqual({ name: 'Case' })
  })

  it('omits page context on an unmapped route', () => {
    expect(assistantPage('/bookings/BK-9001/history')).toBeUndefined()
  })
})

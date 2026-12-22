import { matchRoutes } from 'react-router-dom'
import type { AssistantPage } from '@/lib/api'

const pageRoutes = [
  { path: '/chase', name: 'Overview' },
  { path: '/bookings', name: 'Bookings' },
  { path: '/bookings/:id', name: 'Case' },
  { path: '/bookings/:id/flow', name: 'Case' },
  { path: '/legal', name: 'Legal' },
  { path: '/team', name: 'Team' },
  { path: '/sales-chart', name: 'Sales Chart' },
  { path: '/forecast', name: 'Forecast' },
  { path: '/documents/upload', name: 'Upload Document' },
  { path: '/import', name: 'Add Bookings' },
  { path: '/settings', name: 'Settings' }
] satisfies { path: string; name: AssistantPage['name'] }[]

const BOOKING_ID = /^bk-\d{3,6}$/i

export function assistantPage(pathname: string): AssistantPage | undefined {
  const match = matchRoutes(pageRoutes, pathname)?.[0]
  if (!match) return undefined
  const { name } = match.route
  if (name !== 'Case') return { name }

  const bookingId = match.params.id?.trim().toUpperCase()
  return bookingId && BOOKING_ID.test(bookingId) ? { name, bookingId } : { name }
}

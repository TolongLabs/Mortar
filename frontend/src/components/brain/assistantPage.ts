import { useMemo } from 'react'
import { matchRoutes } from 'react-router-dom'
import type { AssistantPage } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { canPersonaOpen, usePersona } from '@/lib/persona'
import { useChatStore } from './chatStore'

const pageRoutes = [
  { path: '/chase', name: 'Overview' },
  { path: '/bookings', name: 'Bookings' },
  { path: '/bookings/:id', name: 'Case' },
  { path: '/bookings/:id/flow', name: 'Case' },
  { path: '/legal', name: 'Legal' },
  { path: '/team', name: 'Team' },
  { path: '/sales-chart', name: 'Sales Chart' },
  { path: '/forecast', name: 'Forecast' },
  { path: '/what-works', name: 'What Works' },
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

export const pageLabel = (page: AssistantPage) =>
  page.name === 'Case' && page.bookingId ? `Case ${page.bookingId}` : page.name

/** For Mortar AI: the dashboard page the person was last on in this visit, while they may still open it. */
export function useDashboardPage(): AssistantPage | undefined {
  const visited = useChatStore()?.visited
  const { persona } = usePersona()
  const { snapshot } = useSnapshot()
  return useMemo(() => {
    const pathname = visited?.split('?')[0]
    if (!pathname || !canPersonaOpen(persona, pathname)) return undefined
    const page = assistantPage(pathname)
    if (!page || (page.name === 'Case' && !snapshot?.bookings.some((b) => b.id === page.bookingId))) return undefined
    return { ...page, from: 'dashboard' }
  }, [visited, persona, snapshot])
}

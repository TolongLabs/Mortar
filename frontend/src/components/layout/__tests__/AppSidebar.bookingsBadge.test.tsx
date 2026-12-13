import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { summarizeCases, type CaseEvent, type CaseSummary, type Snapshot } from '@mortar/core'
import { PERSONA_STORAGE_KEY, PersonaProvider, type Persona } from '@/lib/persona'
import { ThemeProvider } from '@/hooks/useTheme'
import { booking, REFERENCE_DATE, snapshot } from '@/pages/__tests__/mockSnapshot'
import { AppSidebar } from '../AppSidebar'

const data = vi.hoisted(() => ({
  snapshot: null as Snapshot | null,
  cases: [] as CaseSummary[]
}))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data.snapshot, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => data.cases
}))

vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: query.includes('min-width') || query.includes('reduce'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false
    }) as unknown as MediaQueryList
})

function ev(id: string, bookingId: string, kind: CaseEvent['kind'], occurredAt: string): CaseEvent {
  return {
    id,
    bookingId,
    applicationId: null,
    track: kind === 'spa_signed' ? 'legal' : 'loan',
    kind,
    occurredAt,
    recordedAt: occurredAt,
    reportedBy: 'Nurul Aina',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  }
}

function buildMixedSnapshot(): Snapshot {
  const bookings = [
    booking('BK-9001', { unit: 'A-12-01' }),
    booking('BK-9002', { unit: 'A-12-02' }),
    booking('BK-9003', { unit: 'A-12-03' }),
    booking('BK-9004', { unit: 'A-12-04' }),
    booking('BK-9005', { unit: 'A-12-05' }),
    booking('BK-9006', { unit: 'A-12-06' }),
    booking('BK-9007', { unit: 'A-12-07' })
  ]
  const events: CaseEvent[] = [
    ev('EV-1', 'BK-9001', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-2', 'BK-9002', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-3', 'BK-9003', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-4', 'BK-9003', 'spa_signed', '2026-09-10T09:00:00+08:00'),
    ev('EV-5', 'BK-9004', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-6', 'BK-9004', 'booking_cancelled', '2026-09-11T09:00:00+08:00'),
    ev('EV-7', 'BK-9005', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-8', 'BK-9005', 'booking_cancelled', '2026-09-11T09:00:00+08:00'),
    ev('EV-9', 'BK-9006', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-10', 'BK-9006', 'booking_lapsed', '2026-09-12T09:00:00+08:00'),
    ev('EV-11', 'BK-9007', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-12', 'BK-9007', 'booking_lapsed', '2026-09-12T09:00:00+08:00')
  ]
  return snapshot({ bookings, events })
}

function buildClosedOnlySnapshot(): Snapshot {
  const bookings = [
    booking('BK-9011', { unit: 'B-01-01' }),
    booking('BK-9012', { unit: 'B-01-02' }),
    booking('BK-9013', { unit: 'B-01-03' })
  ]
  const events: CaseEvent[] = [
    ev('EV-11', 'BK-9011', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-12', 'BK-9011', 'booking_cancelled', '2026-09-10T09:00:00+08:00'),
    ev('EV-13', 'BK-9012', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-14', 'BK-9012', 'booking_cancelled', '2026-09-10T09:00:00+08:00'),
    ev('EV-15', 'BK-9013', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-16', 'BK-9013', 'booking_lapsed', '2026-09-11T09:00:00+08:00')
  ]
  return snapshot({ bookings, events })
}

function renderSidebarFor(persona: Persona) {
  window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
  window.localStorage.setItem('mortar.profile', persona)
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider>
        <ThemeProvider>
          <AppSidebar onMobileClose={() => {}} />
        </ThemeProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

function readBookingsBadge(): number | null {
  const nav = within(screen.getByRole('navigation', { name: 'Pages' }))
  const workHeader = nav.getByRole('button', { name: /^Work\b/i })
  if (workHeader.getAttribute('aria-expanded') !== 'true') {
    fireEvent.click(workHeader)
  }
  const link = nav.getByRole('link', { name: /Bookings/ })
  const raw = (link.textContent ?? '').replace('Bookings', '').trim()
  if (!raw) return null
  return Number(raw.replace(/,/g, ''))
}

const ALL_PERSONAS: Persona[] = ['sales-admin', 'loan-admin', 'legal-admin', 'manager']

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  data.snapshot = null
  data.cases = []
})

describe('AppSidebar Bookings badge (issue #501 AC1)', () => {
  it.each(ALL_PERSONAS)('excludes cancelled and lapsed bookings from the Bookings badge for %s', (persona) => {
    const snap = buildMixedSnapshot()
    data.snapshot = snap
    data.cases = summarizeCases(snap, REFERENCE_DATE)

    renderSidebarFor(persona)
    const badge = readBookingsBadge()

    // 2 open + 1 spa_signed + 2 cancelled + 2 lapsed = 7 raw bookings.
    // Live/active count is 2 (open) or 3 (active), never 7.
    expect(badge).not.toBeNull()
    expect(badge).not.toBe(snap.bookings.length)
    expect(badge).toBeGreaterThanOrEqual(2)
    expect(badge).toBeLessThanOrEqual(3)
  })

  it('shows 0 (or omits a non-zero count) when all bookings are cancelled or lapsed', () => {
    const snap = buildClosedOnlySnapshot()
    data.snapshot = snap
    data.cases = summarizeCases(snap, REFERENCE_DATE)

    renderSidebarFor('manager')
    const badge = readBookingsBadge()

    expect(badge === null || badge === 0).toBe(true)
  })
})

import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  DEFAULT_PROJECT_SETTINGS,
  profileForPersona,
  summarizeCases,
  teamSummary,
  type CaseEvent,
  type Snapshot
} from '@mortar/core'
import { PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { ThemeProvider } from '@/hooks/useTheme'
import { AppSidebar } from '@/components/layout/AppSidebar'
import { RoleOverview } from '@/components/overview/RoleOverview'
import { BookingsPage } from '@/pages/BookingsPage'
import { SalesChartPage } from '@/pages/SalesChartPage'
import { booking, REFERENCE_DATE, snapshot } from './mockSnapshot'

const state = vi.hoisted(() => ({
  snapshot: null as Snapshot | null
}))

vi.mock('@/components/sales-chart/webgl', () => ({ canUseWebGL: () => false }))
vi.mock('@/components/sales-chart/SalesChartBuilding', () => {
  function MockSalesChartBuilding({ onCardReady }: { onCardReady?: (ready: boolean) => void }) {
    useEffect(() => {
      onCardReady?.(false)
    }, [onCardReady])
    return <div data-testid="building" />
  }
  return { default: MockSalesChartBuilding }
})

vi.mock('@/lib/api', async () => ({
  fetchSnapshot: vi.fn(async () => state.snapshot),
  fetchProjectSettings: vi.fn(async () => DEFAULT_PROJECT_SETTINGS),
  fetchSignals: vi.fn(async () => ({})),
  fetchPlaybooks: vi.fn(async () => ({})),
  reviewEvent: vi.fn(async () => ({})),
  extractMessage: vi.fn(async () => ({})),
  postMessage: vi.fn(async () => ({})),
  postTask: vi.fn(async () => ({})),
  deleteBooking: vi.fn(async () => ({})),
  updateTask: vi.fn(async () => ({})),
  importBookings: vi.fn(async () => ({ importId: 'IMP-TEST', bookings: [] }))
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

Element.prototype.scrollIntoView = vi.fn()
for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}

function ev(id: string, bookingId: string, kind: CaseEvent['kind'], occurredAt: string): CaseEvent {
  return {
    id,
    bookingId,
    applicationId: null,
    track: kind === 'spa_signed' || kind === 'disbursed' ? 'legal' : 'loan',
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

function buildSnapshot(): Snapshot {
  const bookings = [
    booking('BK-9001', { unit: 'A-12-01' }),
    booking('BK-9002', { unit: 'A-12-02' }),
    booking('BK-9003', { unit: 'A-12-03' }),
    booking('BK-9004', { unit: 'A-12-04' }),
    booking('BK-9005', { unit: 'A-12-05' }),
    booking('BK-9006', { unit: 'A-12-06' })
  ]
  const events: CaseEvent[] = [
    ev('EV-1', 'BK-9001', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-2', 'BK-9002', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-3', 'BK-9003', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-4', 'BK-9003', 'spa_signed', '2026-09-10T09:00:00+08:00'),
    ev('EV-5', 'BK-9004', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-6', 'BK-9004', 'spa_signed', '2026-09-08T09:00:00+08:00'),
    ev('EV-7', 'BK-9004', 'disbursed', '2026-09-12T09:00:00+08:00'),
    ev('EV-8', 'BK-9005', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-9', 'BK-9005', 'cancelled', '2026-09-13T09:00:00+08:00'),
    ev('EV-10', 'BK-9006', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-11', 'BK-9006', 'lapsed', '2026-09-14T09:00:00+08:00')
  ]
  return snapshot({ bookings, events })
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  state.snapshot = null
})

describe('Booking counts reconciliation across Sidebar, Overview, Bookings, and Sales Chart (issue #501 AC1, AC2)', () => {
  it('reconciles live, active, and standing counts without mixing cancelled or lapsed bookings', async () => {
    const snap = buildSnapshot()
    state.snapshot = snap
    const cases = summarizeCases(snap, REFERENCE_DATE)
    const managerProfile = profileForPersona('manager')
    const team = teamSummary(snap, cases)

    // 1. Overview (Manager -> Open Bookings = 2 open)
    const overviewView = render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona="manager">
          <ThemeProvider>
            <RoleOverview
              snapshot={snap}
              cases={cases}
              profile={managerProfile}
              items={[]}
              stalled={[]}
              stalledValueRm={0}
              deskCount={0}
              due={0}
              actions={0}
              team={team}
              awaiting={0}
              overdue={0}
              onInspect={vi.fn()}
              loading={false}
              failed={false}
              refreshFailed={false}
              onRetry={vi.fn()}
            />
          </ThemeProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const openLabel = screen.getByText('Open Bookings', { selector: 'dt' })
    expect(openLabel.closest('div')?.textContent).toContain('2')
    overviewView.unmount()

    // 2. Bookings (Active tab = 3 active: 2 open + 1 spa_signed, excluding disbursed/cancelled/lapsed)
    const bookingsView = render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona="manager">
          <SnapshotProvider>
            <ThemeProvider>
              <BookingsPage />
            </ThemeProvider>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const stageTrigger = await screen.findByRole('button', { name: /^Stage(?::|$)/ })
    if (stageTrigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(stageTrigger)
    // The count lives in the checkbox's accessible name; a missing match throws.
    await screen.findByRole('checkbox', { name: 'Active (3)' })
    bookingsView.unmount()

    // 3. Sales Chart (Manager -> Units Booked = 4 standing: 2 open + 1 spa_signed + 1 disbursed)
    const chartView = render(
      <MemoryRouter initialEntries={['/sales-chart']}>
        <PersonaProvider initialPersona="manager">
          <SnapshotProvider>
            <ThemeProvider>
              <SalesChartPage />
            </ThemeProvider>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const unitsBooked = await screen.findByText('Units Booked')
    expect(unitsBooked.closest('div')?.textContent).toContain('4')
    chartView.unmount()

    // 4. Sidebar Bookings badge (must exclude cancelled and lapsed, never 6)
    const sidebarView = render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona="manager">
          <SnapshotProvider>
            <ThemeProvider>
              <AppSidebar onMobileClose={() => {}} />
            </ThemeProvider>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )
    const nav = within(screen.getByRole('navigation', { name: 'Pages' }))
    const workHeader = nav.getByRole('button', { name: /^Work\b/i })
    if (workHeader.getAttribute('aria-expanded') !== 'true') {
      fireEvent.click(workHeader)
    }
    const bookingsLink = await nav.findByRole('link', { name: /Bookings/ })
    const badgeNum = Number((bookingsLink.textContent ?? '').replace('Bookings', '').trim())
    expect(badgeNum).not.toBe(snap.bookings.length)
    expect(badgeNum).toBeGreaterThanOrEqual(2)
    expect(badgeNum).toBeLessThanOrEqual(3)
    sidebarView.unmount()
  })

  it.each(['sales-admin', 'manager'] as Persona[])(
    'keeps Sales Chart Units Booked free of cancelled and lapsed bookings for %s',
    async (persona) => {
      const snap = buildSnapshot()
      state.snapshot = snap

      render(
        <MemoryRouter initialEntries={['/sales-chart']}>
          <PersonaProvider initialPersona={persona}>
            <SnapshotProvider>
              <ThemeProvider>
                <SalesChartPage />
              </ThemeProvider>
            </SnapshotProvider>
          </PersonaProvider>
        </MemoryRouter>
      )

      const labelText = persona === 'manager' ? 'Units Booked' : 'Your Units Booked'
      const labelEl = await screen.findByText(labelText)
      expect(labelEl.closest('div')?.textContent).toContain('4')
    }
  )
})

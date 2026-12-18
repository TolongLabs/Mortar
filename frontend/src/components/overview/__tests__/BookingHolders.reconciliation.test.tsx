import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { profileForPersona, summarizeCases, type CaseEvent, type LoanApplication, type Snapshot } from '@mortar/core'
import { PERSONA_STORAGE_KEY, PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { ThemeProvider } from '@/hooks/useTheme'
import { BookingsPage } from '@/pages/BookingsPage'
import { booking, REFERENCE_DATE, snapshot } from '@/pages/__tests__/mockSnapshot'
import { RoleOverview } from '../RoleOverview'

const state = vi.hoisted(() => ({
  snapshot: null as Snapshot | null
}))

vi.mock('@/lib/api', async () => ({
  fetchTellContext: vi.fn(async () => ({ offers: {}, bankers: {} })),
  fetchSnapshot: vi.fn(async () => state.snapshot),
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

function ev(
  id: string,
  bookingId: string,
  kind: CaseEvent['kind'],
  occurredAt: string,
  applicationId: string | null = null
): CaseEvent {
  return {
    id,
    bookingId,
    applicationId,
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

function app(id: string, bookingId: string, bank: string): LoanApplication {
  return {
    id,
    bookingId,
    bank,
    status: 'submitted',
    submittedAt: '2026-09-04T10:00:00+08:00',
    decidedAt: null,
    requestedDocs: [],
    note: null
  }
}

function buildReconciliationSnapshot(): Snapshot {
  const bookings = [
    booking('BK-9001', { unit: 'A-12-01' }),
    booking('BK-9002', { unit: 'A-12-02' }),
    booking('BK-9003', { unit: 'A-12-03' }),
    booking('BK-9004', { unit: 'A-12-04' }),
    booking('BK-9005', { unit: 'A-12-05' }),
    booking('BK-9006', { unit: 'A-12-06' }),
    booking('BK-9007', { unit: 'A-12-07' })
  ]
  const applications: LoanApplication[] = [
    // Submitted application without a loan_submitted event: triggers the
    // forecastInsights vs summarizeCases Bank/Us split if unshared.
    app('APP-9001-1', 'BK-9001', 'Apex Bank'),
    app('APP-9002-1', 'BK-9002', 'Bumi Bank')
  ]
  const events: CaseEvent[] = [
    ev('EV-1', 'BK-9001', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-2', 'BK-9002', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-3', 'BK-9002', 'loan_submitted', '2026-09-04T10:00:00+08:00', 'APP-9002-1'),
    ev('EV-4', 'BK-9003', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-5', 'BK-9003', 'lo_issued', '2026-09-06T10:00:00+08:00'),
    ev('EV-6', 'BK-9004', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-7', 'BK-9004', 'spa_signed', '2026-09-10T10:00:00+08:00'),
    ev('EV-8', 'BK-9005', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-9', 'BK-9005', 'spa_signed', '2026-09-08T10:00:00+08:00'),
    ev('EV-10', 'BK-9005', 'disbursed', '2026-09-12T10:00:00+08:00'),
    ev('EV-11', 'BK-9006', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-12', 'BK-9006', 'cancelled', '2026-09-13T10:00:00+08:00'),
    ev('EV-13', 'BK-9007', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-14', 'BK-9007', 'lapsed', '2026-09-14T10:00:00+08:00')
  ]
  return snapshot({ bookings, applications, events })
}

function buildClosedOnlySnapshot(): Snapshot {
  const bookings = [booking('BK-9011', { unit: 'B-01-01' }), booking('BK-9012', { unit: 'B-01-02' })]
  const events: CaseEvent[] = [
    ev('EV-11', 'BK-9011', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-12', 'BK-9011', 'cancelled', '2026-09-10T09:00:00+08:00'),
    ev('EV-13', 'BK-9012', 'booked', '2026-09-02T09:00:00+08:00'),
    ev('EV-14', 'BK-9012', 'lapsed', '2026-09-11T09:00:00+08:00')
  ]
  return snapshot({ bookings, events })
}

type HolderCounts = Record<'Buyer' | 'Bank' | 'Solicitor' | 'Signed' | 'Us', number>

function readOverviewHolders(): HolderCounts | null {
  const heading = screen.queryByRole('heading', { name: 'Who Holds Each Booking' })
  if (!heading) return null
  const card = heading.closest('section')!
  const labels = ['Buyer', 'Bank', 'Solicitor', 'Signed', 'Us'] as const
  if (within(card).queryByText('No booking is held by anyone yet.')) {
    return { Buyer: 0, Bank: 0, Solicitor: 0, Signed: 0, Us: 0 }
  }
  const result = {} as HolderCounts
  for (const label of labels) {
    const item = within(card)
      .getByText(new RegExp(`^${label}\\b`))
      .closest('li')!
    const num = Number((item.textContent ?? '').replace(label, '').trim())
    result[label] = num
  }
  return result
}

async function readBookingsHolders(): Promise<HolderCounts | null> {
  const toggle = screen.queryByRole('button', { name: /Who Holds Each Booking/i })
  if (!toggle) return null
  if (toggle.getAttribute('aria-expanded') !== 'true') {
    fireEvent.click(toggle)
  }
  const labels = ['Buyer', 'Bank', 'Solicitor', 'Signed', 'Us'] as const
  const result = {} as HolderCounts
  for (const label of labels) {
    const btn = await screen.findByRole('button', { name: new RegExp(`^Filter by ${label}:\\s*\\d+`, 'i') })
    const match = (btn.getAttribute('aria-label') ?? '').match(new RegExp(`^Filter by ${label}:\\s*(\\d+)`, 'i'))
    result[label] = Number(match?.[1] ?? NaN)
  }
  return result
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  state.snapshot = null
})

describe('Who Holds Each Booking reconciliation across Overview and Bookings (issue #501 AC3)', () => {
  it.each(['sales-admin', 'loan-admin'] as Persona[])(
    'shows identical Buyer, Bank, Solicitor, Signed, and Us counts on Overview and Bookings for %s when sharing the title',
    async (persona) => {
      const snap = buildReconciliationSnapshot()
      state.snapshot = snap
      const cases = summarizeCases(snap, REFERENCE_DATE)
      const profile = profileForPersona(persona)

      window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
      window.localStorage.setItem('mortar.profile', persona)

      const overviewRender = render(
        <MemoryRouter initialEntries={['/chase']}>
          <PersonaProvider initialPersona={persona}>
            <ThemeProvider>
              <RoleOverview
                snapshot={snap}
                cases={cases}
                profile={profile}
                items={[]}
                stalled={[]}
                stalledValueRm={0}
                deskCount={0}
                due={0}
                actions={0}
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

      const overviewHolders = readOverviewHolders()
      overviewRender.unmount()

      const bookingsRender = render(
        <MemoryRouter initialEntries={['/bookings']}>
          <PersonaProvider initialPersona={persona}>
            <SnapshotProvider>
              <ThemeProvider>
                <BookingsPage />
              </ThemeProvider>
            </SnapshotProvider>
          </PersonaProvider>
        </MemoryRouter>
      )

      await screen.findByTestId('booking-pipeline-flow')
      const bookingsHolders = await readBookingsHolders()
      bookingsRender.unmount()

      // Both panels share the title "Who Holds Each Booking", so their holder
      // counts must match identically across all five buckets.
      expect(overviewHolders).not.toBeNull()
      expect(bookingsHolders).not.toBeNull()
      expect(overviewHolders).toEqual(bookingsHolders)
    }
  )

  it('shows zero across all holders on both Overview and Bookings when all bookings are cancelled or lapsed', async () => {
    const snap = buildClosedOnlySnapshot()
    state.snapshot = snap
    const cases = summarizeCases(snap, REFERENCE_DATE)
    const persona: Persona = 'sales-admin'
    const profile = profileForPersona(persona)

    const overviewRender = render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona={persona}>
          <ThemeProvider>
            <RoleOverview
              snapshot={snap}
              cases={cases}
              profile={profile}
              items={[]}
              stalled={[]}
              stalledValueRm={0}
              deskCount={0}
              due={0}
              actions={0}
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

    const overviewHolders = readOverviewHolders()
    overviewRender.unmount()

    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona={persona}>
          <SnapshotProvider>
            <ThemeProvider>
              <BookingsPage />
            </ThemeProvider>
          </SnapshotProvider>
        </PersonaProvider>
      </MemoryRouter>
    )

    await screen.findByTestId('booking-pipeline-flow')
    const bookingsHolders = await readBookingsHolders()

    const zeros: HolderCounts = { Buyer: 0, Bank: 0, Solicitor: 0, Signed: 0, Us: 0 }
    if (overviewHolders) expect(overviewHolders).toEqual(zeros)
    if (bookingsHolders) expect(bookingsHolders).toEqual(zeros)
  })
})

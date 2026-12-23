import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  profileForPersona,
  summarizeCases,
  USUAL_PAPERS,
  type CaseEvent,
  type LoanApplication,
  type Snapshot
} from '@mortar/core'
import { PERSONA_STORAGE_KEY, PersonaProvider, type Persona } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { ThemeProvider } from '@/hooks/useTheme'
import { BookingsPage } from '@/pages/BookingsPage'
import { booking, REFERENCE_DATE, snapshot } from '@/pages/__tests__/mockSnapshot'
import { TodayHome } from '@/components/chase/TodayHome'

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
  // Every usual paper is on file before the bank gets the file, so the two loans wait on their banks.
  const papers = ['BK-9001', 'BK-9002'].flatMap((id) =>
    USUAL_PAPERS.map((document) => ({
      ...ev(`${id}-${document}`, id, 'documents_received', '2026-09-03T09:00:00+08:00'),
      document
    }))
  )
  const events: CaseEvent[] = [
    ...papers,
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

const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!

/** The desk's own Overview, as ChasePage draws it. */
function renderDesk(persona: Persona, snap: Snapshot) {
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider initialPersona={persona}>
        <ThemeProvider>
          <TodayHome
            snapshot={snap}
            cases={summarizeCases(snap, REFERENCE_DATE)}
            profile={profileForPersona(persona)}
            stalledValueRm={0}
            deskCount={0}
            due={0}
            rows={[]}
            suggested={() => null}
            today={REFERENCE_DATE}
            onSnooze={vi.fn()}
            loading={false}
            failed={false}
            refreshFailed={false}
            onRetry={vi.fn()}
          />
        </ThemeProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

/** With The Banks: the count beside its title, and the loans its rows draw. */
function readBanks() {
  const banks = card('With The Banks')
  const rows = within(banks).queryAllByText(/^\d+ loans?, the longest/)
  return {
    title: Number(within(banks).getByRole('heading').parentElement!.textContent!.replace('With The Banks', '')),
    loans: rows.reduce((sum, row) => sum + parseInt(row.textContent!, 10), 0)
  }
}

async function renderBookings(persona: Persona) {
  window.localStorage.setItem(PERSONA_STORAGE_KEY, persona)
  window.localStorage.setItem('mortar.profile', persona)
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
  return readBookingsHolders()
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

describe('a desk Overview figure equals the same figure elsewhere (issue #501 AC3, #838)', () => {
  it('With The Banks counts and draws the bookings the Bank filter on Bookings counts', async () => {
    const snap = buildReconciliationSnapshot()
    state.snapshot = snap
    const overview = renderDesk('loan-admin', snap)
    const banks = readBanks()
    overview.unmount()

    const holders = await renderBookings('loan-admin')
    // BK-9001 has a submitted application and no loan_submitted event: both pages must still call it the bank's.
    expect(holders).not.toBeNull()
    expect(holders!.Bank).toBe(2)
    expect(banks).toEqual({ title: holders!.Bank, loans: holders!.Bank })
  })

  it('counts nothing with the banks on either page when all bookings are cancelled or lapsed', async () => {
    const snap = buildClosedOnlySnapshot()
    state.snapshot = snap
    const overview = renderDesk('loan-admin', snap)
    expect(readBanks()).toEqual({ title: 0, loans: 0 })
    expect(within(card('With The Banks')).getByText('No bank is deciding a loan.')).toBeTruthy()
    overview.unmount()

    const holders = await renderBookings('loan-admin')
    if (holders) expect(holders.Bank).toBe(0)
  })

  it('the signings strip and the law firms add up to the bookings awaiting SPA in the hero', () => {
    const bookings = [1, 2, 3, 4].map((n) => booking(`BK-910${n}`, { unit: `A-13-0${n}` }))
    const events = bookings.flatMap(({ id }) => [
      ev(`${id}-B`, id, 'booked', '2026-08-02T09:00:00+08:00'),
      ev(`${id}-A`, id, 'loan_approved', '2026-09-06T10:00:00+08:00')
    ])
    const set = (id: string, note: string): CaseEvent => ({
      ...ev(`${id}-S`, id, 'spa_appointment_set', '2026-09-08T10:00:00+08:00'),
      note
    })
    // Missed, this week, after this week, and one with no date.
    const dates = [
      set('BK-9101', 'Appointment On 2026-09-10'),
      set('BK-9102', 'Appointment On 2026-09-20'),
      set('BK-9103', 'Appointment On 2026-10-20')
    ]
    renderDesk('legal-admin', snapshot({ bookings, events: [...events, ...dates] }))
    expect(screen.getByText('awaiting SPA').closest('div')!.textContent).toContain('4')
    const cell = (name: RegExp) => within(card('Signings')).getByRole('listitem', { name })
    const units = (name: RegExp) =>
      within(cell(name))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    expect(units(/^Missed/)).toEqual(['/bookings/BK-9101'])
    expect(units(/^Sun 20/)).toEqual(['/bookings/BK-9102'])
    expect(units(/^Later/)).toEqual(['/bookings/BK-9103'])
    expect(units(/^No Date Yet/)).toEqual(['/bookings/BK-9104'])
    expect(within(card('Law Firms')).getByRole('listitem').textContent).toMatch(/4$/)
  })
})

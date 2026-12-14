import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  DEFAULT_PROJECT_SETTINGS,
  type Booking,
  type CaseEvent,
  type LoanApplication,
  type Snapshot
} from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { fetchSnapshot } from '@/lib/api'
import { ImportPage } from '@/pages/ImportPage'
import { booking as baseBooking, snapshot as baseSnapshot } from '@/pages/__tests__/mockSnapshot'

vi.mock('@/lib/api', async () => {
  const core = await import('@mortar/core')
  return {
    fetchSnapshot: vi.fn(),
    fetchProjectSettings: vi.fn(async () => ({ settings: core.DEFAULT_PROJECT_SETTINGS })),
    fetchInventory: vi.fn(async () => ({ held: [] })),
    importBookings: vi.fn(),
    undoImport: vi.fn()
  }
})

function makeBooking(
  id: string,
  unit: string,
  bookingDate: string,
  priceRm: number,
  buyerName = 'SAMPLE BUYER A'
): Booking {
  return baseBooking(id, {
    unit,
    bookingDate,
    priceRm,
    buyer: {
      name: buyerName,
      ic: '000000-00-0001',
      phone: '+60 00-000 0001',
      age: 34,
      grossMonthlyIncomeRm: 8500,
      monthlyCommitmentsRm: 1200,
      propertiesOwned: 0
    }
  })
}

function makeEvent(id: string, bookingId: string, kind: CaseEvent['kind'], occurredAt: string): CaseEvent {
  return {
    id,
    bookingId,
    applicationId: null,
    track: kind === 'spa_signed' ? 'legal' : 'sales',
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

function makeApp(id: string, bookingId: string): LoanApplication {
  return { id, bookingId, bank: 'Panel Bank A', banker: 'Sample Banker' }
}

function buildIntakeSnapshot(): Snapshot {
  return baseSnapshot({
    meta: { seed: 20260918, referenceDate: '2026-09-18', resetAt: '2026-09-18T04:11:00+08:00' },
    bookings: [
      // Included in Booked This Month (Sept 2026) and Missing Loan Info (open, no app), 16 days old.
      makeBooking('BK-0001', 'A-01-01', '2026-09-02', 550000, 'SAMPLE BUYER A'),
      // Included in Booked This Month (Sept 2026), has loan app so not Missing Loan Info.
      makeBooking('BK-0002', 'A-01-02', '2026-09-10', 300000, 'SAMPLE BUYER B'),
      // Included in Held Over 6 Weeks: booked exactly 42 days before 2026-09-18, open, not SPA signed.
      makeBooking('BK-0003', 'A-01-03', '2026-08-07', 400000, 'SAMPLE BUYER C'),
      // Boundary: booked 41 days before 2026-09-18, must NOT count in Held Over 6 Weeks.
      makeBooking('BK-0004', 'A-01-04', '2026-08-08', 410000, 'SAMPLE BUYER D'),
      // Excluded from Held Over 6 Weeks: booked > 42 days ago, but SPA signed.
      makeBooking('BK-0005', 'A-01-05', '2026-07-01', 420000, 'SAMPLE BUYER E'),
      // Excluded from Missing Loan Info and Held Over 6 Weeks: cancelled (closed).
      makeBooking('BK-0006', 'A-01-06', '2026-07-01', 430000, 'SAMPLE BUYER F'),
      // Excluded from Booked This Month (wrong year 2025) and Held Over 6 Weeks (disbursed/closed).
      makeBooking('BK-0007', 'A-01-07', '2025-09-05', 440000, 'SAMPLE BUYER G')
    ],
    applications: [
      makeApp('APP-2', 'BK-0002'),
      makeApp('APP-3', 'BK-0003'),
      makeApp('APP-4', 'BK-0004'),
      makeApp('APP-5', 'BK-0005'),
      makeApp('APP-7', 'BK-0007')
    ],
    events: [
      makeEvent('EV-5', 'BK-0005', 'spa_signed', '2026-08-20T10:00:00+08:00'),
      makeEvent('EV-6', 'BK-0006', 'cancelled', '2026-08-01T10:00:00+08:00'),
      makeEvent('EV-7S', 'BK-0007', 'spa_signed', '2026-08-20T10:00:00+08:00'),
      makeEvent('EV-7', 'BK-0007', 'disbursed', '2026-08-25T10:00:00+08:00')
    ]
  })
}

function renderImport(path = '/import') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <SnapshotProvider>
          <ImportPage />
        </SnapshotProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('ImportPage intake redesign (#497)', () => {
  beforeAll(() => {
    configure({ asyncUtilTimeout: 5000 })
  })

  beforeEach(() => {
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
    vi.mocked(fetchSnapshot).mockResolvedValue(buildIntakeSnapshot())
  })

  it('AC1: renders a slim Add Bookings title row with a short hint and no HeroCard', async () => {
    renderImport()
    const heading = await screen.findByRole('heading', { name: 'Add Bookings' })
    expect(heading).toBeTruthy()

    const header = document.querySelector('[data-tour="import-header"]')
    expect(header).toBeTruthy()
    expect(header?.textContent?.replace('Add Bookings', '').trim().length).toBeGreaterThan(0)

    expect(document.querySelector('img[src*="/heroes/intake"]')).toBeNull()
    expect(screen.queryByText('00')).toBeNull()
  })

  it('AC2: computes the three intake strip figures from snapshot.meta.referenceDate and links to /bookings', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })

    const bookedLink = await screen.findByRole('link', { name: /Booked This Month/i })
    expect(bookedLink.getAttribute('href')).toMatch(/^\/bookings(\?.*)?$/)
    expect(within(bookedLink).getByText('2')).toBeTruthy()
    expect(within(bookedLink).getByText(/RM\s*850,000/)).toBeTruthy()

    const missingLoanLink = screen.getByRole('link', { name: /Missing Loan Info/i })
    expect(missingLoanLink.getAttribute('href')).toMatch(/^\/bookings(\?.*)?$/)
    expect(within(missingLoanLink).getByText('1')).toBeTruthy()

    const heldLink = screen.getByRole('link', { name: /Held Over 6 Weeks/i })
    expect(heldLink.getAttribute('href')).toMatch(/^\/bookings(\?.*)?$/)
    expect(within(heldLink).getByText('1')).toBeTruthy()
    expect(screen.queryByText('On Track')).toBeNull()
  })

  it('AC2 edge case: renders 0 and RM 0 cleanly when no bookings match', async () => {
    vi.mocked(fetchSnapshot).mockResolvedValueOnce(
      baseSnapshot({
        meta: { seed: 20260918, referenceDate: '2026-09-18', resetAt: '2026-09-18T04:11:00+08:00' },
        bookings: [],
        applications: [],
        events: []
      })
    )
    renderImport()

    const bookedLink = await screen.findByRole('link', { name: /Booked This Month/i })
    expect(within(bookedLink).getByText('0')).toBeTruthy()
    expect(within(bookedLink).getByText(/RM\s*0\b/)).toBeTruthy()

    const missingLoanLink = screen.getByRole('link', { name: /Missing Loan Info/i })
    expect(within(missingLoanLink).getByText('0')).toBeTruthy()

    const heldLink = screen.getByRole('link', { name: /Held Over 6 Weeks/i })
    expect(within(heldLink).getByText('0')).toBeTruthy()
  })

  it('AC2 edge case: does not throw when snapshot fails to load', async () => {
    vi.mocked(fetchSnapshot).mockRejectedValueOnce(new Error('Network error'))
    renderImport()

    expect(await screen.findByRole('heading', { name: 'Add Bookings' })).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByText(/NaN|undefined/)).toBeNull()
    })
  })

  it('AC2 edge case: shows unavailable figures instead of 0 when the snapshot has not loaded', async () => {
    vi.mocked(fetchSnapshot).mockRejectedValueOnce(new Error('Network error'))
    renderImport()

    const bookedLink = await screen.findByRole('link', { name: /Booked This Month/i })
    expect(within(bookedLink).getAllByText('-').length).toBeGreaterThan(0)
    expect(within(bookedLink).queryByText('0')).toBeNull()
    expect(within(bookedLink).queryByText(/RM\s*0\b/)).toBeNull()

    const missingLoanLink = screen.getByRole('link', { name: /Missing Loan Info/i })
    expect(within(missingLoanLink).getAllByText('-').length).toBeGreaterThan(0)
    expect(within(missingLoanLink).queryByText('0')).toBeNull()

    const heldLink = screen.getByRole('link', { name: /Held Over 6 Weeks/i })
    expect(within(heldLink).getAllByText('-').length).toBeGreaterThan(0)
    expect(within(heldLink).queryByText('0')).toBeNull()
  })

  it('AC2 edge case: counts a unit as held at the reference date when its cancellation falls after that date', async () => {
    vi.mocked(fetchSnapshot).mockResolvedValueOnce(
      baseSnapshot({
        meta: { seed: 20260918, referenceDate: '2026-09-18', resetAt: '2026-09-18T04:11:00+08:00' },
        bookings: [makeBooking('BK-0010', 'A-01-10', '2026-08-07', 400000, 'SAMPLE BUYER H')],
        applications: [],
        events: [makeEvent('EV-10', 'BK-0010', 'cancelled', '2026-09-20T10:00:00+08:00')]
      })
    )
    renderImport()

    const heldLink = await screen.findByRole('link', { name: /Held Over 6 Weeks/i })
    expect(within(heldLink).getByText('1')).toBeTruthy()
  })

  it('AC3: renders the three choice cards, switches between DropZone and DirectTableImport, and preserves side cards', async () => {
    renderImport()
    await screen.findByRole('heading', { name: 'Add Bookings' })

    const importChoice = screen.getByRole('button', { name: /Import A Sheet/i })
    const typeChoice = screen.getByRole('button', { name: /Type One Booking/i })
    const whatsappChoice = screen.getByRole('button', { name: /Paste From WhatsApp/i })

    expect(within(whatsappChoice).getByText(/Coming Soon/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Choose A File' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'What The Sheet Needs' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Booking Settings' })).toBeTruthy()
    expect(screen.getByText(DEFAULT_PROJECT_SETTINGS.projectName)).toBeTruthy()

    fireEvent.click(typeChoice)
    expect(await screen.findByText(/Enter Buyer Names And Choose Available Units/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Choose A File' })).toBeNull()

    fireEvent.click(importChoice)
    expect(await screen.findByRole('button', { name: 'Choose A File' })).toBeTruthy()
  })

  it('AC3: honours ?tab=type deep link and keeps form state when clicking Coming Soon WhatsApp card', async () => {
    renderImport('/import?tab=type')
    expect(await screen.findByText(/Enter Buyer Names And Choose Available Units/i)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Choose A File' })).toBeNull()

    const buyerInput = screen.getByLabelText(/Buyer Name/i) as HTMLInputElement
    fireEvent.change(buyerInput, { target: { value: 'SAMPLE BUYER Z' } })
    expect(buyerInput.value).toBe('SAMPLE BUYER Z')

    const whatsappChoice = screen.getByRole('button', { name: /Paste From WhatsApp/i })
    fireEvent.click(whatsappChoice)

    expect(screen.getByText(/Enter Buyer Names And Choose Available Units/i)).toBeTruthy()
    expect((screen.getByLabelText(/Buyer Name/i) as HTMLInputElement).value).toBe('SAMPLE BUYER Z')
  })
})

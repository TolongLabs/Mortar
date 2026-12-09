import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { forecastInsights } from '@mortar/core'
import type { Booking, CaseEvent, EventKind } from '@mortar/core'
import { ForecastReports } from '../ForecastReports'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

const AS_OF = '2026-10-31'

function booking(id: string, unit: string, priceRm: number): Booking {
  return {
    id,
    project: 'Residensi Ujian',
    unit,
    priceRm,
    bookingDate: '2026-10-01',
    buyer: {
      name: `Buyer ${id}`,
      ic: '000000-00-0001',
      phone: '+60 00-000 0001',
      age: 36,
      grossMonthlyIncomeRm: 20000,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Test Chambers'
  }
}

const event = (id: string, bookingId: string, kind: EventKind, date: string): CaseEvent => ({
  id,
  bookingId,
  applicationId: null,
  track: kind === 'loan_rejected' ? 'loan' : 'sales',
  kind,
  occurredAt: `${date}T09:00:00+08:00`,
  recordedAt: `${date}T09:00:00+08:00`,
  reportedBy: 'Fixture',
  verifiedBy: 'Fixture',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null
})

const bookings = [
  booking('BK-REJ-1', 'A-01-01', 500000),
  booking('BK-REJ-2', 'A-01-02', 700000),
  booking('BK-WD', 'A-01-03', 600000)
]
const events = [
  event('E1', 'BK-REJ-1', 'loan_rejected', '2026-10-05'),
  event('E2', 'BK-REJ-1', 'cancelled', '2026-10-11'),
  event('E3', 'BK-REJ-2', 'loan_rejected', '2026-10-04'),
  event('E4', 'BK-REJ-2', 'cancelled', '2026-10-21'),
  event('E5', 'BK-WD', 'buyer_withdrew', '2026-10-08'),
  event('E6', 'BK-WD', 'lapsed', '2026-10-31')
]

function lostPane() {
  const insights = forecastInsights({ bookings, applications: [], events }, AS_OF)
  render(
    <MemoryRouter>
      <ForecastReports insights={insights} />
    </MemoryRouter>
  )
  fireEvent.click(screen.getByRole('button', { name: /Lost Bookings/ }))
  return screen.getByRole('region', { name: 'Lost Bookings' })
}

describe('Lost Bookings shows confirmed exit causes and inventory days held (A41)', () => {
  it('ranks the confirmed causes with their counts', () => {
    const pane = lostPane()
    const chart = within(pane).getByRole('img', { name: /Confirmed Cause:/ })
    expect(within(chart).getByText('Loan Rejected')).toBeTruthy()
    expect(within(chart).getByText('Buyer Withdrew')).toBeTruthy()
    expect(chart.getAttribute('aria-label')).toMatch(/Loan Rejected 2 .*Buyer Withdrew 1 /)
  })

  it('states the total unit-days held off market and the median days to exit', () => {
    const pane = lostPane()
    expect(within(pane).getByRole('img', { name: 'Held Off The Market: Unit-Days 60' })).toBeTruthy()
    expect(within(pane).getByText('Median Days To Exit').parentElement?.querySelector('dd')?.textContent).toBe('20 d')
  })

  it('adds a Cause column and each exited booking row names its cause', () => {
    const pane = lostPane()
    expect(within(pane).getByRole('columnheader', { name: 'Cause' })).toBeTruthy()
    const row = within(pane).getByRole('link', { name: 'A-01-03' }).closest('tr')!
    expect(within(row).getByText('Buyer Withdrew')).toBeTruthy()
  })

  it('keeps the statement that this is not recognized revenue lost, and forecasts no recovery', () => {
    const pane = lostPane()
    fireEvent.click(within(pane).getByRole('button', { name: 'How This Is Counted' }))
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText(/not recognized revenue lost or permanent stock loss/i)).toBeTruthy()
    expect(dialog.getByText(/no recoverable money or units are forecast/i)).toBeTruthy()
    expect(dialog.getByRole('img', { name: 'Unit-Days By Cause: Loan Rejected 30, Buyer Withdrew 30' })).toBeTruthy()
  })
})

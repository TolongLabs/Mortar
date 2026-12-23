import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { InsightBooking, SecondBankScenario } from '@mortar/core'
import { SecondBankCard } from '../SecondBankCard'

afterEach(cleanup)

const LONG_NAME = 'Aleksandra Wisniewska-Kowalczyk Binti Abdullah'

const booking: InsightBooking = {
  bookingId: 'BK-9001',
  unit: 'A-12-03',
  project: 'Synthetic Residences',
  priceRm: 356000,
  bookingDate: '2026-08-01',
  stage: 'loan_applied',
  ageDays: 40,
  daysInStage: 15,
  daysSinceUpdate: 15,
  holder: 'bank',
  waitingFor: 'A second bank',
  nextMove: null,
  assigneeName: LONG_NAME
}

const scenario: SecondBankScenario = {
  attempted: 11,
  signed: 4,
  resolved: 7,
  pending: 4,
  eligible: [booking],
  sensitivity: [{ points: 5, perTwenty: 1, forEligible: 0.05 }]
}

describe('SecondBankCard', () => {
  it('keeps a long owner name inside its column with an ellipsis, and the full name in the row', () => {
    render(
      <MemoryRouter>
        <SecondBankCard scenario={scenario} />
      </MemoryRouter>
    )
    const table = screen.getByRole('table', { name: 'Eligible Now' })
    const name = within(table).getByText(LONG_NAME)
    expect(name.classList.contains('truncate')).toBe(true)
    expect(within(table).getByRole('row', { name: new RegExp(LONG_NAME) })).toBeTruthy()
  })

  it('shows three eligible bookings, and every one of a longer list on demand', () => {
    const eligible = [1, 2, 3, 4, 5].map((n) => ({ ...booking, bookingId: `BK-900${n}` }))
    const { rerender } = render(<SecondBankCard scenario={{ ...scenario, eligible }} />, { wrapper: MemoryRouter })
    const links = () => within(screen.getByRole('table', { name: 'Eligible Now' })).getAllByRole('link')
    expect(links()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Show All 5' }))
    expect(links()).toHaveLength(5)
    rerender(<SecondBankCard scenario={{ ...scenario, eligible: eligible.slice(0, 3) }} />)
    expect(links()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull()
  })
})

import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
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
})

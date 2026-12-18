import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking, CaseSummary } from '@mortar/core'
import { WaitingOnPanel } from '@/components/bookings/WaitingOn'
import { notificationStore } from '@/lib/notificationStore'

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    status: number | null = null
  },
  postTask: vi.fn(async () => ({}))
}))

const BOOKING: Booking = {
  id: 'BK-TEST-1',
  project: 'Test Heights',
  unit: 'T-01-01',
  priceRm: 500000,
  bookingDate: '2026-01-01',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-XXXX',
    phone: '+60 00-000 XXXX',
    age: 30,
    grossMonthlyIncomeRm: 8000,
    monthlyCommitmentsRm: 1000
  },
  salesOwner: 'Test Sales',
  loanOwner: 'Test Loan',
  legalFirm: 'Test Legal LLP'
}
const SUMMARY: CaseSummary = {
  bookingId: BOOKING.id,
  stage: 'loan_applied',
  spaSigned: false,
  unknown: false,
  bookingAgeDays: 10,
  daysSinceEvidence: 2,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [{ id: 'APP-TEST-1', bank: 'Test Bank', status: 'documents_pending' }],
  outstandingDocuments: ['payslip'],
  buyerWithdrew: false,
  buyerConcern: false,
  valuationShortfall: false,
  risk: {
    level: 'low',
    loanRm: 400000,
    instalmentRm: 2000,
    debtServiceRatio: 0.3,
    marginOfFinancing: 0.8,
    reasons: []
  },
  stallReasons: [],
  openTasks: 0
}

describe('WaitingOn "Task added" notification (#633)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    notificationStore.clearAll()
  })

  it('links to the booking the task was added on', async () => {
    render(<WaitingOnPanel booking={BOOKING} summary={SUMMARY} referenceDate="2026-09-18" onChanged={async () => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }))
    await waitFor(() => expect(notificationStore.get()).toHaveLength(1))
    expect(notificationStore.get()[0]).toMatchObject({
      title: 'Success',
      description: expect.stringMatching(/^Task added for /),
      href: '/bookings/BK-TEST-1'
    })
  })
})

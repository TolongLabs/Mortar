/** Bug hunt: when Mortar AI wins on the case page, the task button follows the AI task. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Booking, CaseSummary, NextActionSuggestion } from '@mortar/core'
import { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { NextStepCard } from '@/components/case-v2/NextStepCard'
import { postTask } from '@/lib/api'
import { PersonaProvider } from '@/lib/persona'

vi.mock('@/lib/api', () => ({
  ApiError: class ApiError extends Error {
    status: number | null = null
  },
  postTask: vi.fn(async () => ({})),
  fetchSay: vi.fn(() => new Promise(() => {}))
}))
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))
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
Element.prototype.scrollIntoView = () => {}

const BOOKING: Booking = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-08-25',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-XXXX',
    phone: '+60 00-000 XXXX',
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}

const SUMMARY: CaseSummary = {
  bookingId: 'BK-9001',
  stage: 'loan_applied',
  unknown: false,
  bookingAgeDays: 10,
  daysSinceEvidence: 2,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [{ id: 'APP-1', bank: 'Test Bank', status: 'submitted' }],
  papersOnFile: (
    ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'] as const
  ).map((document) => ({ document, receivedOn: '2026-09-01' })),
  outstandingDocuments: [],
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

const noop = async () => {}

/** Jev names a different move than the bank chase the rule gives, with more confidence. */
const SUGGESTION: NextActionSuggestion = {
  bookingId: 'BK-9001',
  action: { value: 'call_buyer', probabilities: {}, confidence: 0.95 },
  owner: { value: 'sales', probabilities: {}, confidence: 0.9 },
  urgency: { score: 2, confidence: 0.9 },
  meta: { source: 'cache', stale: false, latencyMs: null }
}

function Harness() {
  const task = useWaitingOnTask(BOOKING, SUMMARY, '2026-09-18', noop, SUGGESTION)
  return (
    <NextStepCard
      booking={BOOKING}
      summary={SUMMARY}
      task={task}
      referenceDate="2026-09-18"
      suggestionConfidence={SUGGESTION.action.confidence}
      factsReady
    />
  )
}

describe('NextStepCard when Mortar AI wins', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'manager')
    render(
      <MemoryRouter>
        <PersonaProvider>
          <Harness />
        </PersonaProvider>
      </MemoryRouter>
    )
  })

  it('labels the button for the AI task, then shows Task Added and refuses a second click', async () => {
    const button = () => screen.getByRole('button', { name: /Add Task|Adding…|Task Added|Request Follow-Up/ })

    expect(button().textContent).toBe('Add Task')

    fireEvent.click(button())
    await waitFor(() => expect(vi.mocked(postTask)).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postTask).mock.calls[0][0]).toMatchObject({ action: 'call_buyer', origin: 'jev' })
    expect(vi.mocked(postTask).mock.calls[0][0]).not.toHaveProperty('managerFlaggedBy')

    await waitFor(() => expect(button().textContent).toBe('Task Added'))
    expect(button().hasAttribute('disabled')).toBe(true)

    fireEvent.click(button())
    expect(vi.mocked(postTask)).toHaveBeenCalledTimes(1)
  })
})

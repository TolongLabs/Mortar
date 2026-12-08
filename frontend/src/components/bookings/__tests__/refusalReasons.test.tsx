import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking, CaseSummary } from '@mortar/core'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { WaitingOnPanel } from '@/components/bookings/WaitingOn'
import { ApiError, postEvent, postTask } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

// A28 (#75 suggestion 28): a server refusal (4xx text on ApiError.message) reaches the
// toast in Record An Update and Waiting On, instead of a generic failure line.
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({})),
  postTask: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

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
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

// The first select menu open is slow in jsdom.
vi.setConfig({ testTimeout: 30_000 })

const REFUSAL = 'Apex Bank already has an application waiting on this booking.'
const CANCELLED = 'This booking is cancelled, so it takes no more updates.'

const BOOKING: Booking = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Raymond Tan Wei Hong',
    ic: '••••••-••-9001',
    phone: '+•• ••-••• 9001',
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
  spaSigned: false,
  unknown: false,
  bookingAgeDays: 16,
  daysSinceEvidence: 2,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [{ id: 'APP-1', bank: 'Apex Bank', status: 'documents_pending' }],
  outstandingDocuments: ['payslip'],
  buyerWithdrew: false,
  buyerConcern: false,
  valuationShortfall: false,
  risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
  stallReasons: [],
  openTasks: 0
}

async function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

async function submitDocumentsRequested() {
  render(
    <RecordUpdateForm
      booking={BOOKING}
      applications={[]}
      summary={{ ...SUMMARY, applications: [], outstandingDocuments: [] }}
      referenceDate="2026-09-18"
      reportedBy="Tan Mei Ling"
      onRecorded={vi.fn(async () => {})}
    />
  )
  await choose('What Happened', 'Documents Requested')
  await choose('Document', 'Payslip')
  fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
}

describe('server refusal reasons reach the toast (A28)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('Record An Update shows the server text for an ApiError', async () => {
    vi.mocked(postEvent).mockRejectedValueOnce(new ApiError(REFUSAL, 409))
    await submitDocumentsRequested()
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith(REFUSAL))
  })

  it('Record An Update shows the cancelled-booking refusal too', async () => {
    vi.mocked(postEvent).mockRejectedValueOnce(new ApiError(CANCELLED, 409))
    await submitDocumentsRequested()
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith(CANCELLED))
  })

  it('Record An Update keeps a plain failure line for an error that is not a refusal', async () => {
    vi.mocked(postEvent).mockRejectedValueOnce(new Error('boom'))
    await submitDocumentsRequested()
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    const text = String(vi.mocked(notify.error).mock.calls[0][0])
    expect(text).toMatch(/could not record the update/i)
    expect(text).not.toMatch(/boom/)
  })

  it('Waiting On shows the server text when Add Task is refused', async () => {
    vi.mocked(postTask).mockRejectedValueOnce(new ApiError(CANCELLED, 409))
    render(<WaitingOnPanel booking={BOOKING} summary={SUMMARY} referenceDate="2026-09-18" onChanged={async () => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith(CANCELLED))
  })

  it('Waiting On keeps a plain failure line for an error that is not a refusal', async () => {
    vi.mocked(postTask).mockRejectedValueOnce(new Error('boom'))
    render(<WaitingOnPanel booking={BOOKING} summary={SUMMARY} referenceDate="2026-09-18" onChanged={async () => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    const text = String(vi.mocked(notify.error).mock.calls[0][0])
    expect(text).toMatch(/could not add the task/i)
    expect(text).not.toMatch(/boom/)
  })
})

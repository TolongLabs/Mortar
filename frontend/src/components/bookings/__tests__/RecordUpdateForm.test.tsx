import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { postApplication, postEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({}))
}))

// The date fields open inline: Radix's popover positioning stalls jsdom (see inlinePopover).
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

// Radix places the select menu with floating-ui, which needs observers,
// pointer capture and scrolling that jsdom lacks.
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

const MALAYAN: LoanApplication = { id: 'APP-1', bookingId: 'BK-9001', bank: 'Malayan Trust Bank', banker: 'Siti' }
const CREST: LoanApplication = { id: 'APP-2', bookingId: 'BK-9001', bank: 'Crestline Bank', banker: 'Aida' }

function summary(applications: CaseSummary['applications'], over: Partial<CaseSummary> = {}): CaseSummary {
  return {
    bookingId: 'BK-9001',
    stage: applications.length ? 'loan_applied' : 'booked',
    spaSigned: false,
    unknown: false,
    bookingAgeDays: 16,
    daysSinceEvidence: 2,
    daysSinceLoIssued: null,
    daysSinceSpaSet: null,
    applications,
    outstandingDocuments: [],
    buyerWithdrew: false,
    buyerConcern: false,
    valuationShortfall: false,
    risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
    stallReasons: [],
    openTasks: 0,
    ...over
  }
}

function renderForm(
  applications: LoanApplication[],
  statuses: CaseSummary['applications'],
  over: Partial<CaseSummary> = {}
) {
  const onRecorded = vi.fn(async () => {})
  render(
    <RecordUpdateForm
      booking={BOOKING}
      applications={applications}
      summary={summary(statuses, over)}
      referenceDate="2026-09-18"
      reportedBy="Tan Mei Ling"
      onRecorded={onRecorded}
    />
  )
  return { onRecorded }
}

async function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

const recordButton = () => screen.getByRole('button', { name: 'Record Update' }) as HTMLButtonElement

describe('RecordUpdateForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('asks for a submission first when a decision has no bank to name', async () => {
    renderForm([], [])

    await choose('What Happened', 'Loan Approved')
    expect(screen.getByText('Record Submitted To A Bank First')).toBeTruthy()
    expect(recordButton().disabled).toBe(true)
  })

  it('lets documents be requested before any bank, naming the document', async () => {
    const { onRecorded } = renderForm([], [])

    await choose('What Happened', 'Documents Requested')
    expect(screen.queryByText('Record Submitted To A Bank First')).toBeNull()
    expect(recordButton().disabled).toBe(true)
    await choose('Document', 'Payslip')
    fireEvent.click(recordButton())

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith({
        bookingId: 'BK-9001',
        track: 'loan',
        kind: 'documents_requested',
        document: 'payslip',
        occurredOn: '2026-09-18',
        reportedBy: 'Tan Mei Ling'
      })
    )
    await waitFor(() => expect(onRecorded).toHaveBeenCalledTimes(1))
    // The form clears for the next update.
    expect(screen.getByRole('combobox', { name: 'What Happened' }).textContent).toContain('Choose What Happened')
  })

  it('moves to the new day when a form nobody dated is left open past midnight', async () => {
    const form = (referenceDate: string) => (
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate={referenceDate}
        reportedBy="Tan Mei Ling"
        onRecorded={async () => {}}
      />
    )
    const { rerender } = render(form('2026-09-18'))
    await choose('What Happened', 'Buyer Contacted')
    rerender(form('2026-09-19'))
    fireEvent.click(recordButton())
    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(expect.objectContaining({ occurredOn: '2026-09-19' }))
    )
  })

  it('offers only the undecided bank for a decision, and picks it when it is the only one', async () => {
    renderForm(
      [MALAYAN, CREST],
      [
        { id: 'APP-1', bank: 'Malayan Trust Bank', status: 'rejected' },
        { id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }
      ]
    )

    await choose('What Happened', 'Loan Approved')
    const bank = screen.getByRole('combobox', { name: 'Which Bank' })
    expect(bank.textContent).toContain('Crestline Bank')
    fireEvent.click(bank)
    const rejected = await screen.findByRole('option', { name: /Malayan Trust Bank/ })
    expect(rejected.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(await screen.findByRole('option', { name: /Crestline Bank/ }))
    fireEvent.click(recordButton())

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'loan_approved', applicationId: 'APP-2' })
      )
    )
  })

  it('puts a paper on file for every bank while two banks are deciding', async () => {
    renderForm(
      [MALAYAN, CREST],
      [
        { id: 'APP-1', bank: 'Malayan Trust Bank', status: 'submitted' },
        { id: 'APP-2', bank: 'Crestline Bank', status: 'documents_pending' }
      ]
    )

    await choose('What Happened', 'Documents Received')
    expect(screen.getByRole('combobox', { name: 'Which Bank' }).textContent).toContain('On File, For Every Bank')
    expect(screen.queryByText(/More Than One Bank Is Deciding/)).toBeNull()
    await choose('Document', 'Payslip')
    expect(recordButton().disabled).toBe(false)
    fireEvent.click(recordButton())

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'documents_received', applicationId: undefined, document: 'payslip' })
      )
    )
    expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(1)
  })

  it('still lets a receipt be recorded not for one bank when only one bank is deciding', async () => {
    renderForm([MALAYAN], [{ id: 'APP-1', bank: 'Malayan Trust Bank', status: 'submitted' }])

    await choose('What Happened', 'Documents Received')
    expect(screen.queryByText(/More Than One Bank Is Deciding/)).toBeNull()
    // The one bank still deciding is the one meant.
    expect(screen.getByRole('combobox', { name: 'Which Bank' }).textContent).toContain('Malayan Trust Bank')
    fireEvent.click(screen.getByRole('combobox', { name: 'Which Bank' }))
    expect(await screen.findByRole('option', { name: 'On File, For Every Bank' })).toBeTruthy()
  })

  it('puts a receipt on the approving bank once no bank is deciding, so its request clears', async () => {
    renderForm(
      [MALAYAN, CREST],
      [
        { id: 'APP-1', bank: 'Malayan Trust Bank', status: 'rejected' },
        { id: 'APP-2', bank: 'Crestline Bank', status: 'approved' }
      ],
      { stage: 'lo_issued', daysSinceLoIssued: 2, outstandingDocuments: ['payslip'] }
    )

    await choose('What Happened', 'Documents Received')
    expect(screen.getByRole('combobox', { name: 'Which Bank' }).textContent).toContain('Crestline Bank')
    await choose('Document', 'Payslip')
    fireEvent.click(recordButton())

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'documents_received', applicationId: 'APP-2', document: 'payslip' })
      )
    )
  })

  it('takes a valuation shortfall only on a bank that has not decided', async () => {
    renderForm(
      [MALAYAN, CREST],
      [
        { id: 'APP-1', bank: 'Malayan Trust Bank', status: 'approved' },
        { id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }
      ]
    )

    await choose('What Happened', 'Valuation Shortfall')
    const bank = screen.getByRole('combobox', { name: 'Which Bank' })
    expect(bank.textContent).toContain('Crestline Bank')
    fireEvent.click(bank)
    expect((await screen.findByRole('option', { name: /Malayan Trust Bank/ })).getAttribute('aria-disabled')).toBe(
      'true'
    )
  })

  it.each([
    ['holds back', 'before the SPA is signed', { stage: 'lo_issued', daysSinceLoIssued: 2 }, false],
    ['offers', 'once the SPA is signed', { stage: 'spa_signed', spaSigned: true }, true]
  ] as const)('%s Loan Agreement Signed and Disbursed %s', async (_, __, over, offered) => {
    renderForm([MALAYAN], [{ id: 'APP-1', bank: 'Malayan Trust Bank', status: 'approved' }], over)

    fireEvent.click(screen.getByRole('combobox', { name: 'What Happened' }))
    expect(await screen.findByRole('option', { name: 'SPA Signed' })).toBeTruthy()
    for (const label of ['Loan Agreement Signed', 'Disbursed']) {
      expect(screen.queryByRole('option', { name: label }) !== null).toBe(offered)
    }
  })

  it('picks the day an update happened from the calendar, never after today', async () => {
    renderForm([MALAYAN], [{ id: 'APP-1', bank: 'Malayan Trust Bank', status: 'submitted' }])

    await choose('What Happened', 'Buyer Contacted')
    fireEvent.click(screen.getByLabelText('When It Happened', { selector: 'button' }))
    expect((await screen.findByLabelText('Saturday, September 19th, 2026')).hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Tuesday, September 1st, 2026').hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByLabelText('Thursday, September 10th, 2026'))
    expect(screen.getByLabelText('When It Happened, 10 Sep 2026')).toBeTruthy()
    fireEvent.click(recordButton())

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith({
        bookingId: 'BK-9001',
        track: 'sales',
        kind: 'buyer_contacted',
        occurredOn: '2026-09-10',
        reportedBy: 'Tan Mei Ling'
      })
    )
  })

  it('opens closed behind a button when the caller collapses it', async () => {
    render(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        collapsible
      />
    )

    // Three forms open on load was the case page's 2,635 px wall.
    expect(screen.queryByLabelText('What Happened')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Record An Update' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)
    expect(screen.getByLabelText('What Happened')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Close' }).getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByLabelText('What Happened')).toBeNull()
  })

  it('gives the collapsible form no heading, because the button already names it', () => {
    render(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        collapsible
      />
    )

    expect(screen.queryByRole('heading', { name: 'Record An Update' })).toBeNull()
  })

  it.each([
    ['spa_signed', 'SPA Signed'],
    ['documents_requested', 'Documents Requested']
  ] as const)('opens preset to %s, so the choice is not made twice', async (initialKind, label) => {
    render(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        initialKind={initialKind}
      />
    )

    expect(screen.getByRole('combobox', { name: 'What Happened' }).textContent).toContain(label)
    // Nothing extra was asked for, so the form is ready to save.
    if (initialKind === 'spa_signed') expect(recordButton().disabled).toBe(false)
  })

  it('locks What Happened to text without a chooser when lockKind is set, while keeping the chooser for other callers', () => {
    const { rerender } = render(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        initialKind="spa_appointment_set"
        lockKind
      />
    )

    expect(screen.queryByRole('combobox', { name: 'What Happened' })).toBeNull()
    expect(screen.getByText('SPA Appointment Set')).toBeTruthy()

    rerender(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        initialKind="spa_appointment_set"
      />
    )

    expect(screen.getByRole('combobox', { name: 'What Happened' }).textContent).toContain('SPA Appointment Set')
  })

  it('opened from a message, offers only what a message about a loan can say, and ties it to that message', async () => {
    render(
      <RecordUpdateForm
        booking={BOOKING}
        applications={[MALAYAN]}
        summary={summary([{ id: 'APP-1', bank: 'Malayan Trust Bank', status: 'submitted' }], { spaSigned: true })}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        messageId="MSG-1"
        onRecorded={vi.fn(async () => {})}
      />
    )
    fireEvent.click(screen.getByRole('combobox', { name: 'What Happened' }))
    expect((await screen.findAllByRole('option')).map((o) => o.textContent).sort()).toEqual([
      'Documents Received',
      'Documents Requested',
      'Loan Approved',
      'Loan Rejected',
      'Valuation Shortfall'
    ])
    expect(screen.queryByText('Legal')).toBeNull()
    fireEvent.click(screen.getByRole('option', { name: 'Loan Approved' }))
    // Even the only bank still deciding is not filled in: the message may be about another.
    expect(recordButton().disabled).toBe(true)
    await choose('What Happened', 'Documents Received')
    await choose('Document', 'Payslip')
    expect(recordButton().disabled).toBe(true)
    await choose('What Happened', 'Loan Approved')
    await choose('Which Bank', /Malayan Trust Bank/)
    fireEvent.click(recordButton())
    await waitFor(() => expect(postEvent).toHaveBeenCalledOnce())
    expect(vi.mocked(postEvent).mock.calls[0][0]).toMatchObject({ kind: 'loan_approved', messageId: 'MSG-1' })
  })

  it('refuses a bulk save when a locked kind needs bank-specific fields', () => {
    const errorSpy = vi.spyOn(notify, 'error')
    const second: Booking = { ...BOOKING, id: 'BK-9002', unit: 'A-12-04' }
    render(
      <RecordUpdateForm
        booking={BOOKING}
        bookings={[BOOKING, second]}
        applications={[MALAYAN]}
        summary={summary([{ id: 'APP-1', bank: 'Malayan Trust Bank', status: 'submitted' }])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
        initialKind="loan_approved"
        lockKind
      />
    )

    expect(screen.queryByRole('combobox', { name: 'Which Bank' })).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('One Booking At A Time')
    expect(recordButton().disabled).toBe(true)
    fireEvent.click(recordButton())
    expect(postEvent).not.toHaveBeenCalled()
    expect(postApplication).not.toHaveBeenCalled()
    errorSpy.mockRestore()
  })

  it('links the bulk "Recorded ... For N Bookings" success to the bookings list', async () => {
    const success = vi.spyOn(notify, 'success')
    const second: Booking = { ...BOOKING, id: 'BK-9002', unit: 'A-12-04' }
    render(
      <RecordUpdateForm
        booking={BOOKING}
        bookings={[BOOKING, second]}
        applications={[]}
        summary={summary([])}
        referenceDate="2026-09-18"
        reportedBy="Tan Mei Ling"
        onRecorded={vi.fn(async () => {})}
      />
    )

    await choose('What Happened', 'Buyer Contacted')
    fireEvent.click(recordButton())
    const confirm = screen.queryByRole('button', { name: /^Confirm|^Yes|Record 2/i })
    if (confirm) fireEvent.click(confirm)

    await waitFor(() => expect(vi.mocked(postEvent)).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith('Recorded Buyer Contacted For 2 Bookings.', { href: '/bookings' })
    )
    success.mockRestore()
  })
})

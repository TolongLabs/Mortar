/** Bug hunt (#653): claims 2 and 3 of the Gemini review. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { notify } from '@/components/ui/toastConfig'
import { postEvent, postUpdateAssist, type UpdateAssist } from '@/lib/api'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  postEvent: vi.fn(async () => ({})),
  postApplication: vi.fn(async () => ({})),
  postTask: vi.fn(async () => ({})),
  postUpdateAssist: vi.fn()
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
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

const BOOKING: Booking = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-02',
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
const APPS: LoanApplication[] = []
const SUMMARY = {
  bookingId: 'BK-9001',
  stage: 'booked',
  spaSigned: false,
  unknown: false,
  bookingAgeDays: 16,
  daysSinceEvidence: 2,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [],
  outstandingDocuments: [],
  buyerWithdrew: false,
  buyerConcern: false,
  valuationShortfall: false,
  risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
  stallReasons: [],
  openTasks: 0
} as CaseSummary

const NOTE = 'Called the buyer at 3pm, no answer.'
const ASSIST: UpdateAssist = {
  rewrite: 'Called the buyer, no answer. Will try again.',
  followUp: {
    title: 'Call the buyer again',
    action: 'call_buyer',
    dueOn: '2026-09-21',
    reason: '3 days on, skipping the weekend.'
  },
  nextSentence: 'Call the buyer again on Mon 21 Sep.',
  source: 'ai'
}

function renderForm(withAssist = true) {
  const onRecorded = vi.fn(async () => {})
  const onSavingChange = vi.fn()
  const view = render(
    <RecordUpdateForm
      assist={
        withAssist
          ? { owner: { role: 'loan_admin', name: 'Tan Mei Ling' }, nowSentence: 'Call the buyer: the offer ends soon.' }
          : undefined
      }
      booking={BOOKING}
      applications={APPS}
      summary={SUMMARY}
      referenceDate="2026-09-18"
      reportedBy="Tan Mei Ling"
      onRecorded={onRecorded}
      onSavingChange={onSavingChange}
    />
  )
  return { onRecorded, onSavingChange, view }
}
async function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}
async function writeAndRecord(note = NOTE) {
  await choose('What Happened', 'Buyer Contacted')
  fireEvent.change(screen.getByRole('textbox', { name: /Note/ }), { target: { value: note } })
  fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
}
const panel = () => screen.findByLabelText('Mortar AI read of this update')

describe('claim 2: the form says it is busy while Mortar AI reads the note', () => {
  beforeEach(() => vi.clearAllMocks())

  it('tells the sheet to stay open while Mortar AI reads, and saves nothing when closed early', async () => {
    let answer: (value: UpdateAssist | null) => void = () => {}
    vi.mocked(postUpdateAssist).mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve as typeof answer
        })
    )
    const { onSavingChange, view } = renderForm()
    await writeAndRecord()
    await waitFor(() => expect(postUpdateAssist).toHaveBeenCalledTimes(1))
    const held = onSavingChange.mock.calls.some(([saving]) => saving === true)

    expect(held).toBe(true)
    expect(onSavingChange).toHaveBeenCalledWith(true)

    view.unmount()
    answer(null)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()
  })

  it('does not say nothing was saved while a Keep save is still in flight', async () => {
    vi.mocked(postUpdateAssist).mockResolvedValue(ASSIST)
    vi.mocked(postEvent).mockImplementationOnce(() => new Promise(() => {}))
    const { view } = renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Keep Mine' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))

    view.unmount()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(vi.mocked(notify.info)).not.toHaveBeenCalledWith('Nothing was saved. The update was not recorded.')
    expect(vi.mocked(notify.info)).not.toHaveBeenCalled()
  })
})

describe('claim 3: a saved update refreshes the case even when its follow-up is still undecided', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postUpdateAssist).mockResolvedValue(ASSIST)
  })

  it('tells the page the update is on record when the form closes before Keep or Skip', async () => {
    const { onRecorded, view } = renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Keep Mine' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))

    // The sheet is closed without pressing Keep or Skip on the follow-up.
    view.unmount()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(onRecorded).toHaveBeenCalled()
  })
})

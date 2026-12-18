/** #653: Record An Update reads the note with Mortar AI before anything is saved. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { ApiError, postEvent, postTask, postUpdateAssist, type UpdateAssist } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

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

function renderForm(withAssist = true, onSavingChange?: (saving: boolean) => void) {
  const onRecorded = vi.fn(async () => {})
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
  return { onRecorded, view }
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

describe('Record An Update with the AI read (#653)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postUpdateAssist).mockResolvedValue(ASSIST)
  })

  it('reads the note first and saves nothing yet: only the masked-at-the-server note is sent', async () => {
    renderForm()
    await writeAndRecord()
    await panel()
    expect(postUpdateAssist).toHaveBeenCalledTimes(1)
    expect(postUpdateAssist).toHaveBeenCalledWith('BK-9001', NOTE)
    expect(postEvent).not.toHaveBeenCalled()
    expect(postTask).not.toHaveBeenCalled()
  })

  it('shows the note beside the rewrite, and the next step that the note changes', async () => {
    renderForm()
    await writeAndRecord()
    const p = within(await panel())
    expect(p.getByText('Mortar AI offers a clearer note')).toBeTruthy()
    expect(p.getByText(NOTE)).toBeTruthy()
    expect(p.getByText(ASSIST.rewrite!)).toBeTruthy()
    expect(p.getByText(/Next: Call the buyer again on Mon 21 Sep\./)).toBeTruthy()
    expect(p.getByText(/Follow-up: Call the buyer again/)).toBeTruthy()
    expect(p.getByText(/Nothing is set until you press Keep/)).toBeTruthy()
  })

  it('Keep Rewrite saves the update once, with the rewrite as the note, and creates no task', async () => {
    renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Keep Rewrite' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(postEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'BK-9001',
        kind: 'buyer_contacted',
        note: expect.stringContaining(ASSIST.rewrite!)
      })
    )
    expect(vi.mocked(postEvent).mock.calls[0][0].note).not.toContain('3pm')
    expect(postTask).not.toHaveBeenCalled()
  })

  it('Keep Mine saves the update once, with the typed note, and creates no task', async () => {
    renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Keep Mine' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    expect(vi.mocked(postEvent).mock.calls[0][0].note).not.toContain(ASSIST.rewrite!)
    expect(postTask).not.toHaveBeenCalled()
  })

  it('only Keep on the follow-up creates the task, with the proposed title, action and day', async () => {
    renderForm()
    await writeAndRecord()
    const p = within(await panel())
    expect(postTask).not.toHaveBeenCalled()
    fireEvent.click(p.getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(postTask).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'BK-9001',
        title: 'Call the buyer again',
        action: 'call_buyer',
        dueOn: '2026-09-21'
      })
    )
  })

  it('Skip records the note as typed, creates no task, and closes the form', async () => {
    const { onRecorded } = renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    expect(postTask).not.toHaveBeenCalled()
    await waitFor(() => expect(onRecorded).toHaveBeenCalled())
  })

  it('Keep on the follow-up records the note as typed, creates the task once, and closes the form', async () => {
    const { onRecorded } = renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(postEvent).toHaveBeenCalledTimes(1)
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    await waitFor(() => expect(onRecorded).toHaveBeenCalled())
  })

  it('Keep on the follow-up after Keep Mine only creates the task: the note is saved once', async () => {
    renderForm()
    await writeAndRecord()
    const p = within(await panel())
    fireEvent.click(p.getByRole('button', { name: 'Keep Mine' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    fireEvent.click(p.getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(postEvent).toHaveBeenCalledTimes(1)
  })

  it('Keep on the follow-up holds the busy flag across the task and the refresh, then lets go', async () => {
    const saving = vi.fn()
    let finishTask: (v: unknown) => void = () => {}
    vi.mocked(postTask).mockReturnValueOnce(new Promise((resolve) => (finishTask = resolve)) as never)
    let finishRecorded: () => void = () => {}
    const view = renderForm(true, saving)
    view.onRecorded.mockImplementationOnce(() => new Promise<void>((resolve) => (finishRecorded = resolve)))
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    // The task is still being saved: the sheet must stay locked.
    expect(saving.mock.calls.at(-1)![0]).toBe(true)
    await act(async () => finishTask({}))
    await waitFor(() => expect(view.onRecorded).toHaveBeenCalledTimes(1))
    // The refresh is still running: still locked.
    expect(saving.mock.calls.at(-1)![0]).toBe(true)
    await act(async () => finishRecorded())
    await waitFor(() => expect(saving.mock.calls.at(-1)![0]).toBe(false))
  })

  it('Skip holds the busy flag until the refresh is done', async () => {
    const saving = vi.fn()
    let finishRecorded: () => void = () => {}
    const view = renderForm(true, saving)
    view.onRecorded.mockImplementationOnce(() => new Promise<void>((resolve) => (finishRecorded = resolve)))
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(view.onRecorded).toHaveBeenCalledTimes(1))
    expect(saving.mock.calls.at(-1)![0]).toBe(true)
    await act(async () => finishRecorded())
    await waitFor(() => expect(saving.mock.calls.at(-1)![0]).toBe(false))
  })

  it('closing the form while the task is saved refreshes the case once, not twice', async () => {
    let finishTask: (v: unknown) => void = () => {}
    vi.mocked(postTask).mockReturnValueOnce(new Promise((resolve) => (finishTask = resolve)) as never)
    const view = renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    view.view.unmount()
    await act(async () => finishTask({}))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(view.onRecorded).toHaveBeenCalledTimes(1)
  })

  it('a failed save keeps the panel open and creates no task', async () => {
    vi.mocked(postEvent).mockRejectedValueOnce(new Error('down'))
    renderForm()
    await writeAndRecord()
    fireEvent.click(within(await panel()).getByRole('button', { name: /^Keep: Call the buyer again/ }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(postTask).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Mortar AI read of this update')).toBeTruthy()
  })

  it('leaving the form with neither choice saves nothing and says so', async () => {
    const view = renderForm()
    await writeAndRecord()
    await panel()
    view.view.unmount()
    expect(postEvent).not.toHaveBeenCalled()
    expect(postTask).not.toHaveBeenCalled()
    expect(notify.info).toHaveBeenCalledWith('Nothing was saved. The update was not recorded.')
  })

  it('counts the note against 300 characters and turns a server limit refusal into a plain sentence', async () => {
    vi.mocked(postUpdateAssist).mockResolvedValue({
      rewrite: null,
      followUp: null,
      nextSentence: null,
      source: 'rules'
    })
    vi.mocked(postEvent).mockRejectedValueOnce(new ApiError('note must be at most 300 characters', 400))
    renderForm()
    await choose('What Happened', 'Buyer Contacted')
    const note = screen.getByRole('textbox', { name: /Note/ })
    expect(note.getAttribute('maxlength')).toBeNull()
    fireEvent.change(note, { target: { value: 'x'.repeat(40) } })
    expect(document.getElementById('record-update-note-left')!.textContent).toBe('260 of 300 characters left')
    // A paste over the limit keeps the first 300 and says so, until the next edit within the limit.
    fireEvent.change(note, { target: { value: 'y'.repeat(400) } })
    expect((note as HTMLTextAreaElement).value).toBe('y'.repeat(300))
    expect(document.getElementById('record-update-note-left')!.textContent).toBe(
      'Cut to 300 characters. The rest was not kept.'
    )
    fireEvent.change(note, { target: { value: 'x'.repeat(40) } })
    expect(document.getElementById('record-update-note-left')!.textContent).toBe('260 of 300 characters left')
    fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Keep the note under 300 characters.'))
    expect(notify.error).not.toHaveBeenCalledWith(expect.stringMatching(/^note must be/))
  })

  it('after a recorded update the note is empty and the "Cut to 300" warning is gone', async () => {
    const { onRecorded } = renderForm(false)
    await choose('What Happened', 'Buyer Contacted')
    const note = screen.getByRole('textbox', { name: /Note/ }) as HTMLTextAreaElement
    fireEvent.change(note, { target: { value: 'z'.repeat(400) } })
    expect(document.getElementById('record-update-note-left')!.textContent).toContain('Cut to 300')
    fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
    await waitFor(() => expect(onRecorded).toHaveBeenCalled())
    await waitFor(() => expect(note.value).toBe(''))
    expect(document.getElementById('record-update-note-left')!.textContent).toBe('300 of 300 characters left')
  })

  it('with no rewrite it offers Save Update for the typed note and still offers the follow-up; nothing is saved first', async () => {
    vi.mocked(postUpdateAssist).mockResolvedValue({ ...ASSIST, rewrite: null, source: 'rules' })
    renderForm()
    await writeAndRecord()
    const p = within(await panel())
    expect(postEvent).not.toHaveBeenCalled()
    expect(p.queryByRole('button', { name: 'Keep Rewrite' })).toBeNull()
    expect(p.getByRole('button', { name: /^Keep: Call the buyer again/ })).toBeTruthy()
    fireEvent.click(p.getByRole('button', { name: 'Save Update' }))
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    expect(postTask).not.toHaveBeenCalled()
  })

  it('without the AI switch (no assist prop) the note is saved as typed and the AI is never asked', async () => {
    renderForm(false)
    await writeAndRecord()
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(postUpdateAssist).not.toHaveBeenCalled()
    expect(postTask).not.toHaveBeenCalled()
  })

  it('when the read returns nothing (no rewrite, no follow-up) the update is saved as typed at once', async () => {
    vi.mocked(postUpdateAssist).mockResolvedValue({
      rewrite: null,
      followUp: null,
      nextSentence: null,
      source: 'rules'
    })
    renderForm()
    await writeAndRecord()
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    expect(screen.queryByRole('button', { name: 'Save Update' })).toBeNull()
    expect(postTask).not.toHaveBeenCalled()
  })

  it('when the AI read fails, the typed note is saved as it was and no error is shown', async () => {
    vi.mocked(postUpdateAssist).mockRejectedValue(new Error('AI is down'))
    renderForm()
    await writeAndRecord()
    await waitFor(() => expect(postEvent).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postEvent).mock.calls[0][0].note).toContain(NOTE)
    expect(notify.error).not.toHaveBeenCalled()
    expect(screen.queryByText(/AI is down/)).toBeNull()
    expect(postTask).not.toHaveBeenCalled()
  })

  it('never uses a native date input for the follow-up day (frontend rules: use DateField)', async () => {
    renderForm()
    await writeAndRecord()
    const p = within(await panel())
    fireEvent.click(p.getByRole('radio', { name: 'Pick a date' }))
    expect(document.querySelector('input[type="date"]')).toBeNull()
  })
})

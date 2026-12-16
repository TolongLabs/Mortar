import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { summarizeCases } from '@mortar/core'
import { notify } from '@/components/ui/toastConfig'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import {
  fetchSignals,
  fetchSnapshot,
  postApplication,
  postEvent,
  postMessage,
  reviewEvent,
  updateTask
} from '@/lib/api'

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchRenovationPackages: vi.fn(async () => []),
    setBookingRenovation: vi.fn(),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(async () => ({ message: {}, extraction: fixture.EXTRACTION_9001, event: null })),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({}))
  }
})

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

/** Opens a Mortar Select by its label and picks an option. */
async function choose(label: string, option: string | RegExp) {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(await screen.findByRole('option', { name: option }))
}

/** Opens a date field by its label and picks a day, named as the calendar reads it. */
async function pickDay(label: string, day: string) {
  fireEvent.click(screen.getByLabelText(label, { selector: 'button' }))
  fireEvent.click(await screen.findByLabelText(day, { selector: 'button' }))
}

/** Completes the open task through its close-out: what happened, then Recorded An Update. */
function closeOutTask(result = 'Payslips received, update recorded') {
  fireEvent.click(screen.getByRole('button', { name: 'Complete' }))
  fireEvent.change(screen.getByLabelText('What Happened'), { target: { value: result } })
  fireEvent.click(screen.getByRole('radio', { name: 'Recorded An Update' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close Task' }))
}

/** Opens Record An Update in the case panel, which the page keeps closed until asked. */
async function openRecordUpdate() {
  fireEvent.click(await screen.findByRole('button', { name: 'Record An Update' }))
}

async function openPasteMessage() {
  const trigger = await screen.findByRole('button', { name: 'Add Update' })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Paste A Message' }))
  return trigger
}

/** Opens one of the page's closed folds (Booking Journey, Timeline, Assigned Team, Loan Readiness, Case Facts). */
async function openFold(name: string) {
  const toggle = await screen.findByRole('button', { name: new RegExp(`^${name}\\b`) })
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
  return toggle
}

async function openFact(name: string) {
  await openFold('Case Facts')
  const toggle = await screen.findByRole('button', { name: new RegExp(`^${name}\\b`) })
  fireEvent.click(toggle)
  return toggle
}

function renderDetail(id = 'BK-9001', search = '') {
  return render(
    <MemoryRouter initialEntries={[`/bookings/${id}${search}`]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings/:id" element={<BookingDetailPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

describe('BookingDetailPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('draws the five-step journey and opens the awaited stop detail', async () => {
    renderDetail('BK-9002')
    await openFold('Booking Journey')
    const list = await screen.findByRole('list', { name: 'Booking Journey' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(5)
    const current = within(list).getByRole('button', { name: /^Loan Submitted/ })
    expect(current.getAttribute('aria-current')).toBe('step')
    expect(within(current).getByText(/Days In Stage/)).toBeTruthy()
    const approval = within(list).getByRole('button', { name: 'Loan Approved' })
    expect(approval.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(approval)
    expect(approval.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('region', { name: /^Loan Approved/ }).textContent).toContain('Awaiting Decision')
  })
  it('gives the case heading focus when a case change left focus on the page body', async () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    renderDetail('BK-9002')
    const heading = await screen.findByRole('heading', { level: 1, name: 'Mohd Hafiz bin Razak' })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(heading.tabIndex).toBe(-1)
    expect(heading.classList.contains('outline-none')).toBe(true)
  })

  it('reveals the stop detail as a drawer card and closes it again', async () => {
    renderDetail('BK-9002')
    await openFold('Booking Journey')
    const list = await screen.findByRole('list', { name: 'Booking Journey' })
    const approval = within(list).getByRole('button', { name: 'Loan Approved' })
    const drawer = document.getElementById(approval.getAttribute('aria-controls')!)!
    expect(drawer.hasAttribute('inert')).toBe(true)
    fireEvent.click(approval)
    expect(drawer.hasAttribute('inert')).toBe(false)
    expect(drawer.querySelector('.bg-v2-surface.shadow-v2-card')?.textContent).toContain('Awaiting Decision')
    fireEvent.keyDown(approval, { key: 'Escape' })
    expect(approval.getAttribute('aria-expanded')).toBe('false')
    expect(drawer.hasAttribute('inert')).toBe(true)
    // The content stays while the drawer closes, so the close can animate.
    expect(drawer.textContent).toContain('Awaiting Decision')
  })
  it('names the case holder and shows the assigned team', async () => {
    renderDetail('BK-9002')

    await screen.findByText('B-08-05')
    expect(document.querySelector('[data-tour="case-status"]')?.textContent).toContain('No Update For 8 Days')
    expect(document.querySelector('[data-tour="case-message"]')?.textContent).toBe(' Add Update')
    // The header no longer repeats the wait as a sentence or the owners as a line.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mohd Hafiz bin Razak')
    expect(screen.queryByText(/Waiting On Bank · 17 Days Old/)).toBeNull()
    expect(screen.queryByText(/Nurul Aina \(Sales\)/)).toBeNull()
    const teamToggle = await openFold('Assigned Team')
    const team = document.getElementById(teamToggle.getAttribute('aria-controls')!)!
    expect(team.textContent).toContain('Nurul Aina')
    expect(screen.queryByText('Up To Date')).toBeNull()
    expect(screen.queryByText(/Your Desk/)).toBeNull()
  })

  it('renders the hero and timeline and expands the bank applications', async () => {
    renderDetail()

    expect(await screen.findByText('A-12-03')).toBeTruthy()
    expect(screen.getAllByText('Raymond Tan Wei Hong').length).toBeGreaterThan(0)
    // The hero shows the unit alone to Sales, Loan and Legal; the price is the Manager's (checked below).
    expect(within(screen.getByRole('region', { name: 'Raymond Tan Wei Hong' })).queryByText(/RM 550,000/)).toBeNull()
    // The five sections are folds now: each is a closed toggle, and Loan Readiness At Booking sits inside its fold.
    for (const title of ['Assigned Team', 'Booking Journey', 'Timeline', 'Loan Readiness', 'Case Facts']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}\\b`) })).toBeTruthy()
    }
    await openFold('Loan Readiness')
    expect(screen.getByRole('heading', { name: 'Loan Readiness At Booking' })).toBeTruthy()
    expect(screen.getAllByRole('heading').length).toBeLessThanOrEqual(7)
    expect(screen.getByRole('navigation', { name: 'Case Pager' }).textContent).toContain('BK-9001')
    await openFact('Bank Applications')
    expect(within(screen.getByRole('region', { name: /^Bank Applications/ })).getByText('Apex Bank')).toBeTruthy()

    // The price is the Manager's: the same hero shows it to them.
    cleanup()
    window.localStorage.setItem('mortar.profile', 'manager')
    renderDetail()
    const hero = await screen.findByRole('region', { name: 'Raymond Tan Wei Hong' })
    expect(within(hero).getByText(/RM 550,000/)).toBeTruthy()
    window.localStorage.removeItem('mortar.profile')
  })

  it.each(['Bank Applications', 'Documents', 'Financing Risk', 'Buyer Response', 'Tasks'])(
    'toggles the %s case fact',
    async (title) => {
      renderDetail()
      await openFold('Case Facts')
      const facts = await screen.findByRole('region', { name: 'Case Facts' })
      const toggle = within(facts).getByRole('button', { name: new RegExp(`^${title}\\b`) })
      const content = document.getElementById(toggle.getAttribute('aria-controls')!)
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(content?.hidden).toBe(true)
      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(content?.hidden).toBe(false)
      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(content?.hidden).toBe(true)
    }
  )

  it("shows the banker's message with Jev's proposal and confirms it", async () => {
    renderDetail()

    expect(await screen.findByText(/Still need latest 3 months slip gaji/)).toBeTruthy()
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Raymond Tan Wei Hong' })).getByRole('button', {
        name: 'Review Reading'
      })
    )
    // The suggestion card holds the chip, the reading and the certainty.
    const line = [...document.body.querySelectorAll('span')]
      .filter((s) => s.textContent === 'Mortar AI Suggests')
      .map((s) => [...s.parentElement!.children].map((c) => c.textContent))
      .map(([, reading, reason]) => `Mortar AI Suggests: ${reading} · ${reason}`)[0]
    expect(line).toContain('Documents Requested')
    expect(line).toContain('Payslip')
    expect(line).toContain('Mortar AI Is Sure')
    // The probability bar and the percentage went; confidence reads in words.
    expect(screen.queryByText(/Confidence \d+%/)).toBeNull()
    // The bank the proposal will update is named before anyone confirms.
    expect(screen.getByRole('button', { name: 'Confirm' }).parentElement?.textContent).toContain('Updates Apex Bank')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() =>
      expect(vi.mocked(reviewEvent)).toHaveBeenCalledWith('EV-9001-J1', {
        decision: 'confirm',
        reviewer: 'Nurul Aina'
      })
    )
  })

  it.each([
    ['manager', false],
    ['loan-tan-mei-ling', true]
  ])('copies an edited follow-up message from the %s card', async (profile, ownsStep) => {
    window.localStorage.setItem('mortar.profile', profile)
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const toast = vi.spyOn(notify, 'success').mockReturnValue('test-toast')
    try {
      renderDetail()

      const card = await screen.findByRole('region', { name: 'Case Next Step' })
      expect(card.classList.contains('bg-v2-tint-lavender')).toBe(ownsStep)
      // The manager's one main button is Request Follow-Up, which opens the same message dialog.
      const label = profile === 'manager' ? 'Request Follow-Up' : 'Copy Message'
      const trigger = within(card).getByRole('button', { name: label })
      fireEvent.click(trigger)
      const dialog = within(await screen.findByRole('dialog', { name: label }))
      expect(dialog.getByText('To the banker, Kelvin')).toBeTruthy()
      const message = dialog.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' })
      expect(message.value).toContain('Hi Kelvin')
      expect(message.value).toContain('A-12-03')

      const english = dialog.getByRole('button', { name: 'English', pressed: true })
      const malay = dialog.getByRole('button', { name: 'Bahasa Malaysia', pressed: false })
      fireEvent.click(malay)
      expect(malay.getAttribute('aria-pressed')).toBe('true')
      expect(english.getAttribute('aria-pressed')).toBe('false')
      expect(message.value).toContain('Hai Kelvin')
      expect(message.value).toContain('Terima kasih.')

      fireEvent.change(message, { target: { value: 'Hai Kelvin, ada perkembangan daripada Apex Bank?' } })
      fireEvent.click(dialog.getByRole('button', { name: 'Copy', exact: true }))
      expect(writeText).toHaveBeenCalledWith('Hai Kelvin, ada perkembangan daripada Apex Bank?')
      await waitFor(() => expect(toast).toHaveBeenCalledWith('Message copied.'))

      fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('dialog', { name: label })).toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(trigger))
    } finally {
      toast.mockRestore()
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('hides Copy Message on a case with no stall reason', async () => {
    renderDetail('BK-9008')

    const card = await screen.findByRole('region', { name: 'Case Next Step' })
    expect(within(card).queryByRole('button', { name: 'Copy Message' })).toBeNull()
  })

  it('ranks the missing-documents playbook first by Jev fit', async () => {
    renderDetail()

    fireEvent.click(await screen.findByRole('button', { name: 'What To Do' }))
    expect(await screen.findByText(/Missing Income Documents/)).toBeTruthy()
    expect(screen.getAllByText('Applies').length).toBeGreaterThan(0)
  })

  it('lists the open task and completes it', async () => {
    renderDetail()

    await openFact('Tasks')
    expect(await screen.findByText('Request Latest Three Months Payslips From Buyer')).toBeTruthy()
    closeOutTask()

    await waitFor(() =>
      expect(vi.mocked(updateTask)).toHaveBeenCalledWith('TSK-9001-1', 'done', {
        result: 'Payslips received, update recorded'
      })
    )
  })

  it('keeps the case on screen with a Try Again notice when the save lands but the refresh after it fails', async () => {
    renderDetail()

    await openFact('Tasks')
    expect(await screen.findByText('Request Latest Three Months Payslips From Buyer')).toBeTruthy()
    // The task update itself succeeds; only the follow-up snapshot read fails.
    vi.mocked(fetchSnapshot).mockRejectedValueOnce(new Error('network down'))
    closeOutTask()

    expect(await screen.findByText('Could Not Refresh. Showing The Last Loaded Data.')).toBeTruthy()
    // The case stays on screen; it does not vanish behind a blocking error.
    expect(screen.getByText('A-12-03')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'View History' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    await waitFor(() => expect(screen.queryByText('Could Not Refresh. Showing The Last Loaded Data.')).toBeNull())
  })

  it('puts the alternative and guidance in the secondary row with one primary action', async () => {
    // The page used to pass no suggestion, so "Jev Suggests" only ever
    // appeared on Today. One cached answer, differing from the rule, must
    // reach the panel here too.
    const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
    const base = fixture.buildSnapshot()
    vi.mocked(fetchSnapshot).mockResolvedValueOnce({
      ...base,
      nextActions: [
        {
          bookingId: 'BK-9001',
          // The rule says chase the banker; Jev says ring the buyer.
          action: { value: 'call_buyer', probabilities: { call_buyer: 0.9 }, confidence: 0.9 },
          owner: { value: 'sales', probabilities: { sales: 0.9 }, confidence: 0.9 },
          urgency: { score: 2, confidence: 0.9 },
          meta: { source: 'cache', stale: false, latencyMs: null }
        }
      ]
    })
    renderDetail('BK-9001')

    expect(await screen.findByText('Waiting On')).toBeTruthy()
    const card = screen.getByRole('region', { name: 'Case Next Step' })
    expect(within(card).getByText('Mortar AI Suggests')).toBeTruthy()
    expect(within(card).getByText('Call The Buyer')).toBeTruthy()
    const secondary = within(card).getByRole('group', { name: 'Secondary Actions' })
    expect(within(secondary).getByRole('button', { name: 'Use This Action' })).toBeTruthy()
    expect(within(secondary).getByRole('button', { name: 'What To Do' })).toBeTruthy()
    const primary = within(card)
      .getAllByRole('button')
      .filter((button) => !secondary.contains(button))
    // The one main button is now Ask For All Missing while a paper is needed; Add Task steps down to a secondary look.
    const main = primary.filter((button) => button.className.includes('bg-v2-accent'))
    expect(main).toEqual([within(card).getByRole('button', { name: 'Ask For All Missing' })])
    expect(within(card).getAllByRole('button', { name: 'Add Task' })).toHaveLength(1)
  })

  it('draws the next step as the viewer’s own lavender card only for the desk that owns it', async () => {
    renderDetail()
    const theirs = await screen.findByRole('region', { name: 'Case Next Step' })
    expect(theirs.className).not.toContain('bg-v2-tint-lavender')
    cleanup()

    window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
    renderDetail()
    const mine = await screen.findByRole('region', { name: 'Case Next Step' })
    expect(mine.className).toContain('bg-v2-tint-lavender')
    expect(within(mine).getByRole('heading', { name: 'Next Step' })).toBeTruthy()
    window.localStorage.removeItem('mortar.profile')
  })

  it('opens the message form when the Add menu sends ?add=message', async () => {
    renderDetail('BK-9001', '?add=message')
    expect(await screen.findByRole('dialog', { name: 'Paste A Message' })).toBeTruthy()
  })

  it('keeps Record An Update and Paste A Message closed on load and opens each in the case panel', async () => {
    renderDetail()

    expect(await screen.findByRole('button', { name: 'Add Update' })).toBeTruthy()
    expect(screen.queryByLabelText('Sender Role')).toBeNull()
    expect(screen.queryByLabelText('What Happened')).toBeNull()

    await openPasteMessage()
    const paste = screen.getByRole('dialog', { name: 'Paste A Message' })
    expect(within(paste).getByLabelText('Sender Role')).toBeTruthy()
    expect(within(paste).getByRole('button', { name: 'Add Message' })).toBeTruthy()
    fireEvent.keyDown(paste, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Record An Update' }))
    const record = screen.getByRole('dialog', { name: 'Record An Update' })
    expect(within(record).getByLabelText('What Happened')).toBeTruthy()
    expect(within(record).getByRole('button', { name: 'Record Update' })).toBeTruthy()
  })

  it('names the bank and banker the case is waiting on, with the live bank first', async () => {
    renderDetail('BK-9002')
    const summary = await screen.findByText('Crestline Bank’s Decision')
    expect(summary.closest('[data-tour="case-status"]')?.textContent).toContain('Bernard Lim · Banker')
    await openFact('Bank Applications')
    const banks = screen.getByRole('region', { name: /^Bank Applications/ }).textContent!
    expect(banks.indexOf('Crestline Bank')).toBeLessThan(banks.indexOf('Malayan Trust Bank'))
  })

  it('opens the waiting reading from the hero', async () => {
    renderDetail()
    const hero = await screen.findByRole('region', { name: 'Raymond Tan Wei Hong' })
    fireEvent.click(within(hero).getByRole('button', { name: 'Review Reading' }))
    expect(within(screen.getByRole('list', { name: 'Timeline' })).getByRole('button', { name: 'Confirm' })).toBeTruthy()
  })

  it('returns focus to the button that opened the case panel', async () => {
    renderDetail()
    const paste = await openPasteMessage()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Paste A Message' }), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(paste))
  })

  it('lets a pasted message’s reading be confirmed in the same panel', async () => {
    vi.mocked(postMessage).mockResolvedValueOnce({
      message: {},
      extraction: (await import('@/components/bookings/__tests__/snapshotFixture')).EXTRACTION_9001,
      event: { id: 'EV-NEW', status: 'provisional', track: 'documents', kind: 'documents_requested' }
    } as never)
    renderDetail()
    await openPasteMessage()
    const dialog = screen.getByRole('dialog', { name: 'Paste A Message' })
    fireEvent.change(within(dialog).getByLabelText('Message'), { target: { value: 'Need the payslip please' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add Message' }))
    expect(await within(dialog).findByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Dismiss' })).toBeTruthy()
    expect(within(dialog).queryByRole('button', { name: 'Review It In Messages' })).toBeNull()
  })

  it('keeps What To Do on a closed case', async () => {
    const snapshot = buildSnapshot()
    const closed = summarizeCases(snapshot, snapshot.meta.referenceDate).find(
      (c) => c.stage === 'cancelled' || c.stage === 'lapsed'
    )!
    renderDetail(closed.bookingId)
    expect(await screen.findByRole('button', { name: 'What To Do' })).toBeTruthy()
  })

  it('goes to the next step, not the timeline, once a reading is confirmed', async () => {
    renderDetail('BK-9001?view=messages')
    const confirm = await screen.findByRole('button', { name: 'Confirm' })
    const snapshot = buildSnapshot()
    vi.mocked(fetchSnapshot).mockResolvedValueOnce({
      ...snapshot,
      events: snapshot.events.map((event) =>
        event.id === 'EV-9001-J1' ? { ...event, status: 'confirmed' as const } : event
      )
    })
    fireEvent.click(confirm)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Case Next Step' })))
  })

  it('stays put when the case could not refresh after a confirm, even once it can', async () => {
    renderDetail('BK-9001?view=messages')
    const confirm = await screen.findByRole('button', { name: 'Confirm' })
    vi.mocked(fetchSnapshot).mockRejectedValueOnce(new Error('network down'))
    fireEvent.click(confirm)
    const retry = await screen.findByRole('button', { name: 'Try Again' })
    retry.focus()
    const snapshot = buildSnapshot()
    vi.mocked(fetchSnapshot).mockResolvedValueOnce({
      ...snapshot,
      events: snapshot.events.map((event) =>
        event.id === 'EV-9001-J1' ? { ...event, status: 'confirmed' as const } : event
      )
    })
    fireEvent.click(retry)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull())
    expect(document.activeElement).not.toBe(screen.getByRole('region', { name: 'Case Next Step' }))
  })

  it('opens a waiting reading from a Messages link', async () => {
    renderDetail('BK-9001?view=messages')
    expect(await screen.findByRole('button', { name: 'Confirm' })).toBeTruthy()
  })

  it('opens the loan history from the journey’s bank detour', async () => {
    renderDetail('BK-9002')

    await openFold('Booking Journey')
    fireEvent.click(await screen.findByRole('button', { name: /View Loan History/ }))
    expect(screen.getByRole('dialog', { name: 'Case History' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Loan \d+$/ }).getAttribute('aria-pressed')).toBe('true')
  })

  it('does not dress an extraction in the status of an event recording a different claim', async () => {
    renderDetail('BK-9002')

    // MSG-9002-1: Jev read documents_received, but the message only carries the confirmed `booked`.
    await openFold('Timeline')
    expect(await screen.findByText(/Passing my payslips and bank statement/)).toBeTruthy()
    const item = screen.getByText('Documents Received · Payslip').closest('li')!
    fireEvent.click(within(item).getByRole('button', { name: 'Reading Details' }))
    const line = [...item.querySelectorAll('span')]
      .filter((s) => s.textContent === 'Mortar AI Suggests')
      .map((s) => [...s.parentElement!.children].map((c) => c.textContent))
      .map(([, reading, reason]) => `Mortar AI Suggests: ${reading} · ${reason}`)[0]
    expect(line).toContain('Documents Received')
    expect(line).toContain('Payslip')
    expect(within(item).queryByText('Confirmed')).toBeNull()
    expect(within(item).queryByRole('button', { name: 'Confirm' })).toBeNull()
  })

  it('shows no status pill for a no_update read beside a confirmed event', async () => {
    renderDetail('BK-9001')

    // MSG-9001-3: the linked buyer_contacted is confirmed, but Jev read no update.
    const body = await screen.findByText(/Very keen to sign once the loan is approved/)
    const item = body.closest('li')!
    expect(within(item).getByText('No Case Update In This Message.')).toBeTruthy()
    // The no-update read collapses to one muted line: no proposal panel.
    expect(within(item).queryByText('Mortar AI Suggests')).toBeNull()
    expect(within(item).queryByText('Confirmed')).toBeNull()
  })

  it('asks Jev for signals once the buyer has messaged', async () => {
    renderDetail('BK-9001')

    await openFact('Buyer Response')
    expect(await screen.findByText('Prompt Replies')).toBeTruthy()
    await waitFor(() => expect(vi.mocked(fetchSignals)).toHaveBeenCalledWith('BK-9001'))
  })

  it('never asks Jev for signals when the buyer has not messaged', async () => {
    renderDetail('BK-0001')

    await openFact('Buyer Response')
    expect(await screen.findByText('No Buyer Messages Have Arrived Yet.')).toBeTruthy()
    await waitFor(() => expect(vi.mocked(fetchSignals)).not.toHaveBeenCalled())
  })

  it('does not fetch signals for a booking missing from the snapshot', async () => {
    renderDetail('BK-9999')

    expect(await screen.findByText('Booking Not Found')).toBeTruthy()
    await waitFor(() => expect(vi.mocked(fetchSignals)).not.toHaveBeenCalled())
  })

  describe('Record An Update', () => {
    it('records Loan Approved against its bank on the day chosen, then re-reads the case', async () => {
      renderDetail()
      await openRecordUpdate()

      await choose('What Happened', 'Loan Approved')
      // Apex Bank holds the one open application, so it is chosen already.
      expect(screen.getByRole('combobox', { name: 'Which Bank' }).textContent).toContain('Apex Bank')
      await pickDay('When It Happened', 'Wednesday, September 16th, 2026')
      fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'LO received by email' } })
      fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))

      await waitFor(() =>
        expect(vi.mocked(postEvent)).toHaveBeenCalledWith({
          bookingId: 'BK-9001',
          track: 'loan',
          kind: 'loan_approved',
          applicationId: 'APP-9001-1',
          occurredOn: '2026-09-16',
          note: 'LO received by email',
          reportedBy: 'Nurul Aina'
        })
      )
      await waitFor(() => expect(vi.mocked(fetchSnapshot)).toHaveBeenCalledTimes(2))
      expect(vi.mocked(postApplication)).not.toHaveBeenCalled()
    })

    it('writes an SPA appointment into the note the Legal desk reads', async () => {
      renderDetail()
      await openRecordUpdate()

      await choose('What Happened', 'SPA Appointment Set')
      // The appointment day is required.
      const record = screen.getByRole('button', { name: 'Record Update' }) as HTMLButtonElement
      expect(record.disabled).toBe(true)
      await pickDay('Appointment Date', 'Friday, September 25th, 2026')
      fireEvent.click(record)

      await waitFor(() =>
        expect(vi.mocked(postEvent)).toHaveBeenCalledWith({
          bookingId: 'BK-9001',
          track: 'legal',
          kind: 'spa_appointment_set',
          occurredOn: '2026-09-18',
          note: 'Appointment On 2026-09-25',
          reportedBy: 'Nurul Aina'
        })
      )
    })

    it('records Submitted To A Bank as a new application', async () => {
      renderDetail()
      await openRecordUpdate()

      await choose('What Happened', 'Submitted To A Bank')
      fireEvent.change(screen.getByLabelText('Bank'), { target: { value: 'Harbour Bank' } })
      fireEvent.change(screen.getByLabelText('Banker'), { target: { value: 'Lim Wei Jie' } })
      fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))

      await waitFor(() =>
        expect(vi.mocked(postApplication)).toHaveBeenCalledWith({
          bookingId: 'BK-9001',
          bank: 'Harbour Bank',
          banker: 'Lim Wei Jie',
          occurredOn: '2026-09-18',
          reportedBy: 'Nurul Aina'
        })
      )
      expect(vi.mocked(postEvent)).not.toHaveBeenCalled()
    })

    it('asks before recording a cancellation, with Cancel focused', async () => {
      renderDetail()
      await openRecordUpdate()

      await choose('What Happened', 'Cancelled')
      fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
      let dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('Record This Booking As Cancelled?')).toBeTruthy()
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' })))

      // Backing out records nothing.
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByText('Record This Booking As Cancelled?')).toBeNull())
      // The case panel stays open under it, with the form as it was.
      expect(screen.getByRole('dialog', { name: 'Record An Update' })).toBeTruthy()
      expect(vi.mocked(postEvent)).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: 'Record Update' }))
      dialog = await screen.findByRole('dialog')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Record Cancellation' }))
      await waitFor(() =>
        expect(vi.mocked(postEvent)).toHaveBeenCalledWith({
          bookingId: 'BK-9001',
          track: 'sales',
          kind: 'cancelled',
          occurredOn: '2026-09-18',
          reportedBy: 'Nurul Aina'
        })
      )
    })

    it('is not offered on a closed case', async () => {
      const snapshot = buildSnapshot()
      const closed = summarizeCases(snapshot, snapshot.meta.referenceDate).find(
        (c) => c.stage === 'cancelled' || c.stage === 'lapsed'
      )
      expect(closed).toBeTruthy()
      renderDetail(closed!.bookingId)

      expect(await screen.findByRole('heading', { name: 'Timeline' })).toBeTruthy()
      // Messages can still be logged; only updates stop.
      expect(screen.getByRole('button', { name: 'Add Update' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Record An Update' })).toBeNull()
    })
  })

  describe('Add Message Sent At', () => {
    it('sends the day and time the message was sent', async () => {
      renderDetail()

      await openPasteMessage()
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Payslip sent last night' } })
      await pickDay('Message Sent On', 'Thursday, September 17th, 2026')
      fireEvent.change(screen.getByLabelText('Message Sent Time'), { target: { value: '21:05' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

      await waitFor(() =>
        expect(vi.mocked(postMessage)).toHaveBeenCalledWith({
          bookingId: 'BK-9001',
          senderRole: 'buyer',
          senderName: 'Raymond Tan Wei Hong',
          body: 'Payslip sent last night',
          sentAt: '2026-09-17T21:05:00+08:00'
        })
      )
    })

    it('defaults to now on the desks’ today', async () => {
      renderDetail()

      await openPasteMessage()
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Noted, thanks' } })
      expect(screen.getByLabelText('Message Sent On, 18 Sep 2026')).toBeTruthy()
      // Issue #75: the time is when the message was sent, since the proposal is dated from it.
      expect(screen.getByLabelText('Message Sent Time').getAttribute('aria-describedby')).toBe('add-message-sent-hint')
      expect(document.getElementById('add-message-sent-hint')?.textContent).toBe(
        'Use The Original Message Time. If The Event Happened Earlier, Dismiss The Proposal And Use Record An Update.'
      )
      fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

      await waitFor(() => expect(vi.mocked(postMessage)).toHaveBeenCalledTimes(1))
      expect(vi.mocked(postMessage).mock.calls[0][0].sentAt).toMatch(/^2026-09-18T\d{2}:\d{2}:00\+08:00$/)
    })

    it('will not send a time that is not a time', async () => {
      renderDetail()

      await openPasteMessage()
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Noted, thanks' } })
      fireEvent.change(screen.getByLabelText('Message Sent Time'), { target: { value: '25:00' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

      expect(await screen.findByText('Enter The Time As HH:MM, For Example 09:30.')).toBeTruthy()
      expect(vi.mocked(postMessage)).not.toHaveBeenCalled()
    })
  })
})

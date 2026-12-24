import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CaseSummary, Snapshot, Task } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PERSONA_STORAGE_KEY, PersonaProvider } from '@/lib/persona'
import { booking, nextAction, snapshot, stalledCase } from './mockSnapshot'

// Radix Select and Tooltip position/scroll with observers and scrollIntoView jsdom lacks.
Element.prototype.scrollIntoView = vi.fn()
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

function task(bookingId: string, overrides: Partial<Task> = {}): Task {
  return {
    id: `TASK-${bookingId}`,
    bookingId,
    action: 'chase_banker',
    title: `Call The Banker About ${bookingId}`,
    ownerRole: 'loan_admin',
    ownerName: 'Tan Mei Ling',
    dueOn: '2026-09-20',
    status: 'open',
    origin: 'staff',
    createdAt: '2026-09-16T00:00:00+08:00',
    completedAt: null,
    ...overrides
  }
}

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  postTask: vi.fn(),
  updateTask: vi.fn(),
  fetchNextAction: vi.fn(),
  fetchTellContext: vi.fn(),
  fetchSay: vi.fn(),
  postEvent: vi.fn(),
  postApplication: vi.fn()
}))

let SNAP: Snapshot
let CASES: CaseSummary[]

/** A provisional event: evidence a person has to confirm, which leads the queue. */
function provisionalEvent(bookingId: string, id: string): Snapshot['events'][number] {
  return {
    id,
    bookingId,
    applicationId: null,
    track: 'loan',
    kind: 'documents_requested',
    occurredAt: '2026-09-16T15:30:00+08:00',
    recordedAt: '2026-09-16T15:31:00+08:00',
    reportedBy: 'Jev',
    verifiedBy: null,
    status: 'provisional',
    source: 'jev',
    messageId: 'MSG-1',
    document: 'payslip',
    note: null
  }
}

function defaultData() {
  SNAP = snapshot({
    events: [provisionalEvent('BK-9001', 'EV-1')],
    nextActions: [
      // Jev disagrees with the rule on BK-9001: the rule says call the banker,
      // Jev says ask the buyer for the payslip.
      nextAction('BK-9001', 'request_document', 'sales'),
      nextAction('BK-0040', 'chase_banker', 'loan_admin', 1.95)
    ]
  })

  CASES = [
    stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] }),
    stalledCase('BK-0040', {
      daysSinceEvidence: 1,
      applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }],
      stallReasons: ['Application Undecided For 10 Working Days']
    })
  ]
}

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh }),
  useCases: () => CASES
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postTask: mocks.postTask,
  updateTask: mocks.updateTask,
  fetchNextAction: mocks.fetchNextAction,
  fetchTellContext: mocks.fetchTellContext,
  fetchSay: mocks.fetchSay,
  // The case panel's Record An Update posts through these.
  postEvent: mocks.postEvent,
  postApplication: mocks.postApplication
}))

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { ApiError } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'
import { ChasePage } from '@/pages/ChasePage'

function renderPage(path = '/chase?view=all') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <PersonaProvider>
          <ChasePage />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

/** Overview waits for the offers and bankers before it draws the queue. */
async function renderOverview() {
  const view = renderPage('/chase')
  await act(async () => {})
  return view
}

function LocationProbe() {
  return <output data-testid="route-location">{useLocation().pathname}</output>
}

describe('ChasePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.refresh.mockReset()
    mocks.postTask.mockReset()
    mocks.updateTask.mockReset()
    mocks.fetchNextAction.mockReset()
    mocks.fetchTellContext.mockReset()
    mocks.fetchTellContext.mockResolvedValue({ offers: {}, bankers: {} })
    mocks.fetchSay.mockReset()
    mocks.fetchSay.mockImplementation(() => new Promise(() => {}))
    mocks.postEvent.mockReset()
    mocks.postApplication.mockReset()
    window.localStorage.clear()
    defaultData()
  })

  it('opens Sales Admin on the whole chase, header and tile included', () => {
    renderPage()
    expect(document.querySelector('[data-tour="today-header"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="today-card"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="today-actions"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="today-quick-view"]')).toBeTruthy()
    expect(document.querySelector('[data-tour="open-tasks"]')).toBeTruthy()

    // The Sales Administration Executive coordinates every booking to a
    // signed SPA, so their home is the whole queue, not one desk of it.
    expect(screen.getByText('Move Bookings Towards A Signed SPA')).toBeTruthy()
    const figures = screen.getByRole('region', { name: "Today's figures" })
    expect(within(figures).getByText('Stalled Bookings')).toBeTruthy()
    expect(within(figures).getByText('2')).toBeTruthy()
    expect(within(figures).getByText('0 Tasks Due Or Overdue')).toBeTruthy()
    expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)
  })

  it('shows Decisions For You on Manager Overview and opens Request Follow-Up on selection', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'manager')
    SNAP = snapshot({ bookings: [booking('BK-9001', { bookingDate: '2026-09-03' })] })
    CASES = [stalledCase('BK-9001', { stage: 'booked' })]
    mocks.postTask.mockResolvedValueOnce({})
    mocks.refresh.mockResolvedValueOnce(undefined)
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <ThemeProvider>
          <PersonaProvider>
            <LocationProbe />
            <ChasePage />
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )

    expect(screen.getByTestId('route-location').textContent).toBe('/chase')
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /^Decisions For You/ })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '30-Day SPA Rate' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'View All 1' }).getAttribute('href')).toBe('/chase?view=all')
    expect(screen.queryByRole('region', { name: 'Your tasks' })).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Overview' })).toBeNull()

    fireEvent.click(screen.getByRole('checkbox', { name: /^Select A-12-03/ }))
    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    const followUp = within(island).getByRole('button', { name: 'Request Follow-Up' })
    expect(mocks.postTask).not.toHaveBeenCalled()
    fireEvent.click(followUp)
    await waitFor(() =>
      expect(mocks.postTask).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          managerFlaggedBy: 'Robert Khoo'
        })
      )
    )
  })

  it('ranks every stalled case on Today most urgent first, a why chip each, and leaves out a case that is not stalling', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'sales-nurul-aina')
    SNAP = snapshot({
      bookings: [
        booking('BK-MINE', { unit: 'A-01-01' }),
        booking('BK-TASK', { unit: 'A-01-02' }),
        booking('BK-COLLEAGUE', { unit: 'A-01-03', salesOwner: 'Farah Izzati' }),
        booking('BK-LOAN-DESK', { unit: 'A-01-04' })
      ],
      tasks: [
        task('BK-TASK', { ownerName: 'Nurul Aina', ownerRole: 'sales_admin', dueOn: '2026-09-03' }),
        task('BK-COLLEAGUE', { ownerName: 'Farah Izzati', ownerRole: 'sales_admin', dueOn: '2026-09-01' }),
        task('BK-LOAN-DESK', { ownerName: 'Nurul Aina', ownerRole: 'loan_admin', dueOn: '2026-09-02' })
      ]
    })
    CASES = [
      stalledCase('BK-MINE', { buyerConcern: true, stallReasons: ['Buyer Raised A Concern'] }),
      stalledCase('BK-TASK', { stallReasons: [], daysSinceEvidence: 8 }),
      stalledCase('BK-COLLEAGUE', { buyerConcern: true, daysSinceEvidence: 22 }),
      stalledCase('BK-LOAN-DESK', {
        daysSinceEvidence: 30,
        applications: [{ id: 'APP-LOAN', bank: 'Crestline', status: 'submitted', pendingWorkDays: 12 }]
      })
    ]
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <ThemeProvider>
          <PersonaProvider>
            <LocationProbe />
            <ChasePage />
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    await act(async () => {})

    expect(screen.getByText(/^Good morning, Nurul\./)).toBeTruthy()
    const strip = screen.getByRole('region', { name: 'Do This Now' })
    // A buyer in doubt outranks a silent bank, however long the bank has sat still.
    expect(within(strip).getByTitle(/^Call Raymond Tan Wei Hong: a concern is waiting for an answer\./)).toBeTruthy()
    expect(strip.textContent).toContain('Buyer is doubting. No update for ')
    expect(screen.getByText(/3 cases need you today\./)).toBeTruthy()
    const rows = screen.getAllByTestId(/^today-row-/)
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(['today-row-BK-MINE', 'today-row-BK-LOAN-DESK'])
    expect(within(rows[0]).getByText('Buyer is doubting')).toBeTruthy()
    expect(within(rows[1]).getByText('Bank is silent')).toBeTruthy()
    expect(rows[1].textContent).toContain('12 working days')
    expect(screen.queryByText('A-01-02')).toBeNull()
    expect(screen.queryByRole('tab', { name: /Recent Bookings/ })).toBeNull()
    fireEvent.click(rows[0])
    expect(screen.getByTestId('route-location').textContent).toBe('/bookings/BK-MINE')
  })

  it('leads the strip with the buyer doubt on Today, not with the stall reason', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'sales-nurul-aina')
    SNAP = snapshot({ bookings: [booking('BK-QUIET', { unit: 'A-01-05' })] })
    CASES = [
      stalledCase('BK-QUIET', { buyerConcern: true, daysSinceEvidence: 28, stallReasons: ['No Update For 28 Days'] })
    ]
    await renderOverview()
    const strip = screen.getByRole('region', { name: 'Do This Now' })
    expect(within(strip).getByText('Buyer is doubting. No update for 28 days.')).toBeTruthy()
    expect(within(strip).getByTitle(/^Call Raymond Tan Wei Hong: a concern is waiting for an answer\./)).toBeTruthy()
    expect(within(strip).queryByText('No Update For 28 Days')).toBeNull()
    expect(strip.textContent).not.toMatch(/No Update For 28 Days/)
  })

  it('opens the full queue from Next Up’s View All', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'sales-nurul-aina')
    SNAP = snapshot({
      bookings: [booking('BK-TASK', { unit: 'A-01-02' })],
      tasks: [task('BK-TASK', { ownerName: 'Nurul Aina', ownerRole: 'sales_admin', dueOn: '2026-09-03' })]
    })
    CASES = [stalledCase('BK-TASK', { stallReasons: [], daysSinceEvidence: 8 })]
    await renderOverview()
    expect(screen.queryByRole('heading', { name: 'All Actions' })).toBeNull()
    expect(
      within(screen.getByRole('region', { name: 'Do This Now' })).getByText('Nothing To Act On Today')
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'View All' }))
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
  })

  it('opens the full action table from View All and exposes bulk task creation', async () => {
    mocks.postTask.mockResolvedValueOnce({})
    mocks.refresh.mockResolvedValueOnce(undefined)
    await renderOverview()
    expect(screen.queryByRole('combobox', { name: 'Filter by desk' })).toBeNull()

    fireEvent.click(screen.getByRole('link', { name: /^View All/ }))
    expect(screen.getByRole('heading', { name: 'All Actions' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Filter by desk' })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Filter by risk' })).toBeTruthy()
    expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)

    fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))
    await waitFor(() =>
      expect(mocks.postTask).toHaveBeenCalledWith(
        expect.objectContaining({ bookingId: 'BK-9001', action: 'chase_banker' })
      )
    )
  })

  it('offers no Mortar AI suggestion on Today from an answer given for an earlier state of the case', async () => {
    SNAP = { ...SNAP, nextActions: SNAP.nextActions.map((a) => ({ ...a, meta: { ...a.meta, stale: true } })) }
    await renderOverview()
    expect(screen.getByText('Nothing needs a decision today.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
  })

  it('only saves a suggested task on Today after explicit confirmation and makes a failed save retryable', async () => {
    mocks.postTask.mockRejectedValueOnce(new ApiError('Please try again.', 409)).mockResolvedValueOnce({})
    mocks.refresh.mockResolvedValueOnce(undefined)
    await renderOverview()
    expect(screen.getByText('Mortar AI Suggests')).toBeTruthy()
    expect(mocks.postTask).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    const toast = await screen.findByRole('alert')
    expect(within(toast).getByText('Could Not Save The Task.')).toBeTruthy()
    fireEvent.click(within(toast).getByRole('button', { name: 'Try Again' }))
    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(2))
    expect(mocks.postTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ bookingId: 'BK-9001', action: 'request_document', origin: 'jev' })
    )
  })

  it('offers no Mortar AI suggestion from an answer given for an earlier state of the case', () => {
    SNAP = { ...SNAP, nextActions: SNAP.nextActions.map((a) => ({ ...a, meta: { ...a.meta, stale: true } })) }
    renderPage('/chase?view=all')
    // Open the card: the suggestion lives in its details, so a collapsed card would pass for the wrong reason.
    const card = screen.getByTestId('chase-card-BK-9001')
    fireEvent.click(within(card).getByRole('button', { name: /^Details For/ }))
    expect(within(card).getByRole('button', { name: 'Open Case' })).toBeTruthy()
    expect(within(card).queryByText(/Mortar AI Suggests/)).toBeNull()
    expect(within(card).queryByRole('button', { name: /^Use This Action/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
  })

  it('only saves a suggested task after an explicit click on All Actions and makes a failed save retryable', async () => {
    mocks.postTask.mockRejectedValueOnce(new ApiError('Please try again.', 409)).mockResolvedValueOnce({})
    mocks.refresh.mockResolvedValue(undefined)
    renderPage('/chase?view=all')
    const card = screen.getByTestId('chase-card-BK-9001')
    fireEvent.click(within(card).getByRole('button', { name: /^(Show|Expand|Open|Details)/i }))
    expect(within(card).getByText(/Mortar AI Suggests/)).toBeTruthy()
    expect(mocks.postTask).not.toHaveBeenCalled()
    fireEvent.click(within(card).getByRole('button', { name: /^Use This Action For/ }))
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('Please try again.'))
    expect(mocks.postTask).toHaveBeenCalledTimes(1)
    fireEvent.click(within(card).getByRole('button', { name: /^Use This Action For/ }))
    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(2))
    expect(mocks.postTask).toHaveBeenLastCalledWith(
      expect.objectContaining({
        bookingId: 'BK-9001',
        action: 'request_document',
        origin: 'jev'
      })
    )
  })

  it('says nothing needs a decision on Today when nothing waits, the to-act count equals the queue, and a covered step leaves it', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'sales-nurul-aina')
    // Nothing waits for a person: no reading to review and no suggestion from Mortar AI.
    SNAP = snapshot({ bookings: SNAP.bookings, nextActions: [], events: [] })
    CASES = [
      stalledCase('BK-9001', {
        applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted', pendingWorkDays: 14 }]
      }),
      stalledCase('BK-0040', {
        applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted', pendingWorkDays: 10 }],
        daysSinceEvidence: 1,
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]
    await renderOverview()
    expect(screen.getByText('Nothing needs a decision today.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
    expect(screen.getByText(/2 cases need you today\./)).toBeTruthy()
    // The first case and Next Up hold the same two.
    expect(screen.getByRole('region', { name: 'Do This Now' })).toBeTruthy()
    expect(screen.getAllByTestId(/^today-row-/)).toHaveLength(1)
    cleanup()
    SNAP = snapshot({
      bookings: SNAP.bookings,
      nextActions: [],
      tasks: [task('BK-9001', { action: 'chase_banker', ownerName: 'Tan Mei Ling', ownerRole: 'loan_admin' })]
    })
    CASES = [
      stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline', status: 'submitted' }] }),
      stalledCase('BK-0040', {
        applications: [{ id: 'APP-2', bank: 'Crestline', status: 'submitted', pendingWorkDays: 10 }],
        daysSinceEvidence: 1,
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]
    await renderOverview()
    expect(screen.getByText(/1 case needs you today\./)).toBeTruthy()
    expect(screen.queryAllByTestId(/^today-row-/)).toHaveLength(0)
    expect(screen.getByRole('region', { name: 'Do This Now' }).textContent).toContain('for 10 working days.')
  })

  it('counts the cards it is showing under the headline figure', () => {
    renderPage()
    expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)
  })

  it('suppresses a proposed action when an equivalent task is already open', () => {
    SNAP = snapshot({
      bookings: SNAP.bookings,
      nextActions: [],
      tasks: [task('BK-9001', { action: 'chase_banker', ownerName: 'Tan Mei Ling', ownerRole: 'loan_admin' })]
    })
    CASES = [stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline', status: 'submitted' }] })]
    renderPage()

    expect(screen.queryByTestId('chase-card-BK-9001')).toBeNull()
    expect(screen.getByText('All Recommended Actions Have Tasks')).toBeTruthy()
    expect(screen.getByText('0 Actions To Assign · 1 Already Covered By An Open Task')).toBeTruthy()
  })

  it('keeps the recommendation when the same action is assigned to another recipient', () => {
    SNAP = snapshot({
      bookings: SNAP.bookings,
      nextActions: [],
      tasks: [task('BK-9001', { action: 'chase_banker', ownerName: 'Someone Else', ownerRole: 'loan_admin' })]
    })
    CASES = [stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline', status: 'submitted' }] })]
    renderPage()

    expect(screen.getByTestId('chase-card-BK-9001')).toBeTruthy()
  })

  it('shows only bookings created during the trailing seven calendar days', () => {
    const bookings = [
      booking('BK-TODAY', { createdAt: '2026-09-18T20:00:00+08:00', bookingDate: '2026-01-01' }),
      booking('BK-FIRST-DAY', { createdAt: '2026-09-12T00:00:00+08:00' }),
      booking('BK-OLD', { createdAt: '2026-09-11T23:59:59+08:00' }),
      booking('BK-FUTURE', { createdAt: '2026-09-19T00:00:00+08:00' }),
      booking('BK-UNKNOWN', { createdAt: null, bookingDate: '2026-09-18' })
    ]
    SNAP = snapshot({ bookings, nextActions: [] })
    CASES = []
    renderPage()

    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Recent Bookings/ }))
    const recent = screen.getByRole('region', { name: 'Recent bookings' })
    expect(within(recent).getByText('BK-TODAY')).toBeTruthy()
    expect(within(recent).getByText('BK-FIRST-DAY')).toBeTruthy()
    expect(within(recent).queryByText('BK-OLD')).toBeNull()
    expect(within(recent).queryByText('BK-FUTURE')).toBeNull()
    expect(within(recent).queryByText('BK-UNKNOWN')).toBeNull()
    expect(screen.getByRole('tab', { name: 'Recent Bookings 2' })).toBeTruthy()
  })

  it('lists a card leading with the rule-based move, with Jev’s differing move inside Details', () => {
    renderPage()

    const card = screen.getByTestId('chase-card-BK-9001')
    expect(card.textContent).toContain('Call The Banker')
    expect(card.textContent).toContain('Application Undecided For 10 Working Days')
    expect(card.textContent).not.toContain('Mortar AI Suggests')

    fireEvent.click(within(card).getByRole('button', { name: /^Details For / }))
    // The rule-based move is the default; Jev's differs and rides inside Details.
    expect(card.textContent).toContain('Mortar AI Suggests Ask For The Missing Document')
  })

  it('names the desk that owns a row’s next step, on every desk including its own', () => {
    // Sales Admin reads every desk's stalled bookings, so a move they cannot
    // make says whose move it is.
    renderPage()
    const asSales = screen.getByTestId('chase-card-BK-9001')
    expect(within(asSales).getByText('Loan Admin')).toBeTruthy()

    window.localStorage.clear()
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
    cleanup()
    renderPage()
    expect(within(screen.getByTestId('chase-card-BK-9001')).getByText('Loan Admin')).toBeTruthy()
  })

  it('greets the Loan Admin by her given name, not her surname', async () => {
    window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
    await renderOverview()
    expect(screen.getByText(/^Good morning, Mei Ling\./)).toBeTruthy()
  })

  it('creates the default step’s task from the island, not Jev’s', async () => {
    mocks.postTask.mockResolvedValue({})
    SNAP = { ...SNAP, tasks: [], nextActions: [] }
    CASES = [stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline', status: 'submitted' }] })]
    renderPage()

    const card = screen.getByTestId('chase-card-BK-9001')
    fireEvent.click(within(card).getByRole('checkbox', { name: /^Select / }))
    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    fireEvent.click(within(island).getByRole('button', { name: 'Create Tasks' }))

    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
    expect(mocks.postTask).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 'BK-9001',
        action: 'chase_banker',
        ownerRole: 'loan_admin',
        ownerName: 'Tan Mei Ling',
        origin: 'staff'
      })
    )
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('hands focus to the next surviving checkbox after Create Tasks clears the selection, or heading when none remain', async () => {
    mocks.postTask.mockResolvedValue({})
    renderPage()

    const [first, second] = screen.getAllByTestId(/chase-card-/)
    const nextCheckbox = within(second!).getByRole('checkbox', { name: /^Select / })
    fireEvent.click(within(first!).getByRole('checkbox', { name: /^Select / }))
    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    fireEvent.click(within(island).getByRole('button', { name: 'Create Tasks' }))

    await waitFor(() => expect(document.activeElement).toBe(nextCheckbox))

    fireEvent.click(within(first!).getByRole('checkbox', { name: /^Select / }))
    fireEvent.click(within(second!).getByRole('checkbox', { name: /^Select / }))
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Selected cases actions' })).getByRole('button', {
        name: 'Create Tasks'
      })
    )

    await waitFor(() => expect(document.activeElement).toBe(document.getElementById('today-queue-heading')))
  })

  it('raises Jev’s step when the person picks Use This Action inside Details', async () => {
    mocks.postTask.mockResolvedValue({})
    renderPage()

    const card = screen.getByTestId('chase-card-BK-9001')
    fireEvent.click(within(card).getByRole('button', { name: /^Details For / }))
    fireEvent.click(within(card).getByRole('button', { name: /^Use This Action/ }))

    await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
    expect(mocks.postTask).toHaveBeenCalledWith(
      expect.objectContaining({ bookingId: 'BK-9001', action: 'request_document', ownerRole: 'loan_admin' })
    )
  })

  it('leads with the case whose evidence is waiting to be confirmed', () => {
    // BK-OD is the stalest stall, but one confirmation of BK-9001's payslip
    // clears that stall outright, so BK-9001 goes first.
    SNAP = snapshot({
      events: [provisionalEvent('BK-9001', 'EV-1')],
      bookings: [booking('BK-9001'), booking('BK-0040'), booking('BK-OD')],
      nextActions: []
    })
    CASES = [
      stalledCase('BK-9001', { daysSinceEvidence: 3, applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] }),
      stalledCase('BK-0040', {
        daysSinceEvidence: 1,
        applications: [{ id: 'A2', bank: 'B', status: 'submitted' }],
        stallReasons: ['Application Undecided For 10 Working Days']
      }),
      stalledCase('BK-OD', {
        daysSinceEvidence: 14,
        applications: [{ id: 'A3', bank: 'B', status: 'submitted' }],
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]
    renderPage()

    expect(screen.getAllByTestId(/chase-card-/).map((c) => c.getAttribute('data-testid'))).toEqual([
      'chase-card-BK-9001',
      'chase-card-BK-OD',
      'chase-card-BK-0040'
    ])
  })

  // Issue #75: a missed SPA appointment's slot is already lost, so it leads.
  it('leads with a missed SPA appointment, ahead of evidence waiting to be confirmed', () => {
    SNAP = snapshot({
      events: [provisionalEvent('BK-9001', 'EV-1')],
      bookings: [booking('BK-9001'), booking('BK-0040')],
      nextActions: []
    })
    CASES = [
      stalledCase('BK-9001', { daysSinceEvidence: 3, applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] }),
      stalledCase('BK-0040', {
        daysSinceEvidence: 1,
        applications: [{ id: 'A2', bank: 'B', status: 'submitted' }],
        stallReasons: ['SPA Appointment Missed 1 Day Ago']
      })
    ]
    renderPage()

    expect(screen.getAllByTestId(/chase-card-/).map((c) => c.getAttribute('data-testid'))).toEqual([
      'chase-card-BK-0040',
      'chase-card-BK-9001'
    ])
  })

  it('ranks the rest by how long each case has sat still, and pills only the overdue one', () => {
    SNAP = snapshot({
      events: [],
      bookings: [booking('BK-9001'), booking('BK-0040'), booking('BK-OD')],
      nextActions: []
    })
    CASES = [
      stalledCase('BK-9001', { daysSinceEvidence: 3, applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] }),
      stalledCase('BK-0040', {
        daysSinceEvidence: 1,
        applications: [{ id: 'A2', bank: 'B', status: 'submitted' }],
        stallReasons: ['Application Undecided For 10 Working Days']
      }),
      stalledCase('BK-OD', {
        daysSinceEvidence: 14,
        applications: [{ id: 'A3', bank: 'B', status: 'submitted' }],
        stallReasons: ['Application Undecided For 10 Working Days']
      })
    ]
    renderPage()

    const cards = screen.getAllByTestId(/chase-card-/)
    expect([...cards].map((c) => c.getAttribute('data-testid'))).toEqual([
      'chase-card-BK-OD',
      'chase-card-BK-9001',
      'chase-card-BK-0040'
    ])

    // Due Today is the norm, so it carries no pill; an overdue card does.
    expect(screen.getByTestId('chase-card-BK-OD').textContent).toContain('No Update 14 Days')
    expect(screen.getByTestId('chase-card-BK-9001').textContent).not.toMatch(/No Update \d+ Days/)
  })

  it('lists every recommended action, with no Show More to unfold', () => {
    const ids = Array.from({ length: 12 }, (_, i) => `BK-${String(i + 1).padStart(4, '0')}`)
    SNAP = snapshot({ bookings: ids.map((id) => booking(id)) })
    CASES = ids.map((id) => stalledCase(id, { daysSinceEvidence: 3 }))
    renderPage()

    expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(12)
    expect(screen.queryByRole('button', { name: /Show \d+ More/ })).toBeNull()
  })

  it('shows the empty state when filters match nothing', () => {
    renderPage()
    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by risk' }))
    fireEvent.click(screen.getByRole('option', { name: 'High Risk' }))
    expect(screen.getByText('No Bookings Match These Filters')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear Filters' }))
    expect(screen.getAllByTestId(/chase-card-/).length).toBeGreaterThan(0)
  })

  it('keeps each row to one column below md so rows cannot force sideways scroll (issue H5)', () => {
    SNAP = snapshot({ bookings: SNAP.bookings, nextActions: [] })
    CASES = [stalledCase('BK-9001', { applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] })]
    renderPage()

    const row = screen.getByTestId('chase-card-BK-9001')
    expect(row.firstElementChild?.className).toContain('grid-cols-[40px_minmax(0,1fr)]')
  })

  describe('the case panel', () => {
    it('opens the same quick view a ledger row opens, from a card, without leaving Today', () => {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /^Quick View A-12-03: BK-9001/ }))

      const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!
      expect(sheet).toBeTruthy()
      expect(within(sheet).getByText('Waiting On')).toBeTruthy()
      expect(within(sheet).getByText('Next Step')).toBeTruthy()
      expect(within(sheet).getByRole('list', { name: 'Case Journey' })).toBeTruthy()
      // The full case stays one link away, and the queue is still behind it.
      expect(
        within(sheet)
          .getByRole('link', { name: /Open Full Case/ })
          .getAttribute('href')
      ).toBe('/bookings/BK-9001')
      expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)
    })

    it('carries Record An Update, so what happened is logged from Today', () => {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /^Quick View A-12-03: BK-9001/ }))

      const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!
      expect(within(sheet).getByRole('button', { name: /Record An Update/ })).toBeTruthy()
    })

    it('shows Jev’s alternative in the sheet, the same line Today shows', () => {
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /^Quick View A-12-03: BK-9001/ }))

      const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!
      expect(
        within(sheet).getByText('Ask For The Missing Document').closest('.bg-v2-tint-lavender')?.textContent
      ).toContain('Mortar AI Suggests')
    })

    it('refreshes the queue after a save in the sheet', async () => {
      mocks.postTask.mockResolvedValue({})
      renderPage()
      fireEvent.click(screen.getByRole('button', { name: /^Quick View A-12-03: BK-9001/ }))

      const sheet = document.querySelector<HTMLElement>('[role="dialog"]')!
      await act(async () => {
        fireEvent.click(within(sheet).getByRole('button', { name: 'Add Task' }))
      })

      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      // The same refresh `/bookings` does, so the card behind the sheet counts
      // the new task once the sheet closes.
      await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
    })
  })

  describe('Your Tasks', () => {
    it('opens only the exact profile and role, then can widen to every returned task', () => {
      SNAP = snapshot({
        bookings: SNAP.bookings,
        nextActions: [],
        tasks: [
          task('BK-9001', { id: 'TASK-1', ownerName: 'Nurul Aina', ownerRole: 'sales_admin' }),
          task('BK-9001', {
            id: 'TASK-1-LEGACY',
            title: 'Legacy Sales Task',
            ownerName: 'Nurul Aina',
            ownerRole: 'sales'
          }),
          task('BK-9001', {
            id: 'TASK-WRONG-ROLE',
            title: 'Wrong Role Task',
            ownerName: 'Nurul Aina',
            ownerRole: 'legal'
          }),
          task('BK-9001', {
            id: 'TASK-WRONG-NAME',
            title: 'Wrong Name Task',
            ownerName: 'Farah Izzati',
            ownerRole: 'sales_admin'
          }),
          task('BK-0040', { id: 'TASK-2', ownerName: 'Nurul Aina', ownerRole: 'loan_admin' }),
          task('BK-0040', { id: 'TASK-3', ownerName: 'Arvind Raj', ownerRole: 'legal' })
        ]
      })
      renderPage()

      expect(screen.getByText('Call The Banker About BK-9001')).toBeTruthy()
      expect(screen.getByText('Legacy Sales Task')).toBeTruthy()
      expect(screen.queryByText('Wrong Role Task')).toBeNull()
      expect(screen.queryByText('Wrong Name Task')).toBeNull()
      expect(screen.queryByText('Call The Banker About BK-0040')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Everyone' }))
      expect(screen.getAllByText('Call The Banker About BK-0040')).toHaveLength(2)
    })

    it('opens Loan Admin on their own tasks and widens to every owner', () => {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
      SNAP = snapshot({
        bookings: SNAP.bookings,
        nextActions: [],
        tasks: [task('BK-9001'), task('BK-0040', { id: 'TASK-2', ownerName: 'Arvind Raj', ownerRole: 'legal' })]
      })
      renderPage()

      // Tan Mei Ling owns the first; Arvind Raj is Legal's.
      expect(screen.getByText('Call The Banker About BK-9001')).toBeTruthy()
      expect(screen.queryByText('Call The Banker About BK-0040')).toBeNull()

      fireEvent.click(screen.getByRole('button', { name: 'Everyone' }))
      expect(screen.getByText('Call The Banker About BK-0040')).toBeTruthy()
    })

    it('counts a task due on the reference date as due today', () => {
      SNAP = snapshot({
        bookings: SNAP.bookings,
        nextActions: [],
        tasks: [task('BK-9001', { ownerName: 'Nurul Aina', ownerRole: 'sales_admin', dueOn: '2026-09-18' })]
      })
      renderPage()

      // Your Tasks' shortcut counts due and overdue tasks, and says so.
      expect(screen.getByText('1 Task Due Or Overdue')).toBeTruthy()
    })
  })

  describe('persona presets and the owner filter', () => {
    it('opens Loan Admin on the cases waiting on their own desk', () => {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
      renderPage()

      const figures = screen.getByRole('region', { name: "Today's figures" })
      expect(within(figures).getByText('Need A Move From You')).toBeTruthy()
      expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)
    })

    it('reads another desk in the header, the tile and the cards together', () => {
      renderPage()
      fireEvent.click(screen.getByRole('combobox', { name: 'Filter by desk' }))
      fireEvent.click(screen.getByRole('option', { name: 'Loan Admin' }))

      expect(screen.getByText('Need A Move From Loan Admin')).toBeTruthy()
      expect(screen.getByText('2 Actions To Assign')).toBeTruthy()
      expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(2)
    })

    it('says "From You" when the persona’s own desk is selected', () => {
      window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
      renderPage()

      expect(screen.getByText('Need A Move From You')).toBeTruthy()
    })

    it('reads one stalled booking in the singular over all desks', () => {
      SNAP = snapshot({ bookings: SNAP.bookings, events: [], nextActions: [] })
      CASES = [stalledCase('BK-9001', { applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] })]
      renderPage()

      expect(screen.getByText('1 Action To Assign')).toBeTruthy()
    })

    it('says a lone case on a desk in the singular too', () => {
      SNAP = snapshot({ bookings: SNAP.bookings, events: [], nextActions: [] })
      CASES = [stalledCase('BK-9001', { applications: [{ id: 'A1', bank: 'B', status: 'submitted' }] })]
      window.localStorage.setItem(PERSONA_STORAGE_KEY, 'loan-admin')
      renderPage()

      // The tile drops the subject and the count, which the figure carries.
      expect(screen.getByText('Needs A Move From You')).toBeTruthy()
      expect(screen.getByText('1 Action To Assign')).toBeTruthy()
    })
  })

  describe('bulk actions, paging and Recent Bookings', () => {
    it('keeps no action buttons inside collapsed Actions or Recent Bookings rows', () => {
      SNAP = snapshot({
        bookings: [booking('BK-9001', { createdAt: '2026-09-18T10:00:00+08:00' })],
        nextActions: [nextAction('BK-9001', 'request_document', 'sales')]
      })
      CASES = [stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] })]
      renderPage()

      const actionCard = screen.getByTestId('chase-card-BK-9001')
      expect(within(actionCard).getAllByRole('checkbox')).toHaveLength(1)
      expect(
        within(actionCard)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label'))
      ).toEqual(['Quick View A-12-03: BK-9001 · Raymond Tan Wei Hong', 'Details For A-12-03 · Raymond Tan Wei Hong'])

      fireEvent.mouseDown(screen.getByRole('tab', { name: /^Recent Bookings/ }))
      const recentCard = screen.getByTestId('recent-booking-BK-9001')
      expect(within(recentCard).queryByRole('checkbox')).toBeNull()
      expect(
        within(recentCard)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label'))
      ).toEqual(['Quick View A-12-03: BK-9001 · Raymond Tan Wei Hong', 'Details For A-12-03 · Raymond Tan Wei Hong'])
    })

    it('sends two rule-based tasks sequentially on Create Tasks, disables selection while saving, and never uses the alternative step', async () => {
      let resolveFirst!: (v: unknown) => void
      const first = new Promise((resolve) => {
        resolveFirst = resolve
      })
      mocks.postTask.mockReturnValueOnce(first).mockResolvedValueOnce({})
      renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))

      const island = screen.getByRole('region', { name: 'Selected cases actions' })
      fireEvent.click(within(island).getByRole('button', { name: 'Create Tasks' }))

      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))
      expect(
        (within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox') as HTMLButtonElement).disabled
      ).toBe(true)
      expect((within(island).getByRole('button', { name: 'Clear Selection' }) as HTMLButtonElement).disabled).toBe(true)

      resolveFirst({})
      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(2))
      expect(mocks.postTask).toHaveBeenNthCalledWith(1, {
        bookingId: 'BK-9001',
        action: 'chase_banker',
        ownerRole: 'loan_admin',
        ownerName: 'Tan Mei Ling',
        title: 'Call The Banker About A-12-03',
        dueOn: '2026-09-18',
        origin: 'staff'
      })
      expect(mocks.postTask).toHaveBeenNthCalledWith(2, {
        bookingId: 'BK-0040',
        action: 'chase_banker',
        ownerRole: 'loan_admin',
        ownerName: 'Tan Mei Ling',
        title: 'Call The Banker About A-15-05',
        dueOn: '2026-09-18',
        origin: 'jev'
      })
      await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())
    })

    it('stops on a failed middle Create Tasks call, leaves the third untouched and keeps both selected', async () => {
      SNAP = snapshot({
        bookings: [
          booking('BK-9001'),
          booking('BK-0040', { unit: 'A-15-05' }),
          booking('BK-0050', { unit: 'A-16-05' })
        ],
        events: [provisionalEvent('BK-9001', 'EV-1')],
        nextActions: []
      })
      CASES = [
        stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] }),
        stalledCase('BK-0040', {
          daysSinceEvidence: 2,
          applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }],
          stallReasons: ['Application Undecided For 10 Working Days']
        }),
        stalledCase('BK-0050', {
          daysSinceEvidence: 1,
          applications: [{ id: 'APP-3', bank: 'Crestline Bank', status: 'submitted' }],
          stallReasons: ['Application Undecided For 10 Working Days']
        })
      ]
      mocks.postTask
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new Error('Database unavailable'))
        .mockResolvedValueOnce({})
      renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0050')).getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Created 1 task; 2 not created.'))
      )
      expect(mocks.postTask).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('chase-card-BK-9001').getAttribute('data-state')).toBeNull()
      expect(screen.getByTestId('chase-card-BK-0040').getAttribute('data-state')).toBe('selected')
      expect(screen.getByTestId('chase-card-BK-0050').getAttribute('data-state')).toBe('selected')
      expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('2 Selected')
    })

    it('stops before posting a second case whose step or owner changed during an in-flight refresh', async () => {
      let resolveFirst!: (v: unknown) => void
      const first = new Promise((resolve) => {
        resolveFirst = resolve
      })
      mocks.postTask.mockReturnValueOnce(first).mockResolvedValueOnce({})
      const view = renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))

      await waitFor(() => expect(mocks.postTask).toHaveBeenCalledTimes(1))

      // Refresh changes BK-0040's responsible owner while BK-9001 is saving.
      SNAP = snapshot({
        bookings: [booking('BK-9001'), booking('BK-0040', { unit: 'A-15-05', loanOwner: 'Farah Izzati' })],
        events: [provisionalEvent('BK-9001', 'EV-1')],
        nextActions: SNAP.nextActions
      })
      view.rerender(
        <MemoryRouter initialEntries={['/chase?view=all']}>
          <ThemeProvider>
            <PersonaProvider>
              <ChasePage />
            </PersonaProvider>
          </ThemeProvider>
        </MemoryRouter>
      )

      resolveFirst({})
      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('This case changed while saving'))
      )
      expect(mocks.postTask).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('chase-card-BK-9001').getAttribute('data-state')).toBeNull()
      expect(screen.getByTestId('chase-card-BK-0040').getAttribute('data-state')).toBe('selected')
    })

    it('refreshes once and reports an ambiguous timeout write without marking it definitely unsent', async () => {
      mocks.postTask.mockRejectedValueOnce(new ApiError('Took Too Long, Try Again.', null))
      renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: 'Create Tasks' }))

      await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
      expect(notify.error).toHaveBeenCalledWith(
        'Created 0 tasks; the last one may or may not have gone through, and 1 not tried. Check it before trying again.'
      )
      expect(screen.getByTestId('chase-card-BK-9001').getAttribute('data-state')).toBe('selected')
      expect(screen.getByTestId('chase-card-BK-0040').getAttribute('data-state')).toBe('selected')
    })

    it('runs Ask Mortar AI Again sequentially for selected rows and keeps the selection', async () => {
      let resolveFirst!: (v: unknown) => void
      const first = new Promise((resolve) => {
        resolveFirst = resolve
      })
      mocks.fetchNextAction
        .mockReturnValueOnce(first)
        .mockResolvedValueOnce(nextAction('BK-0040', 'chase_banker', 'loan_admin'))
      renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))

      const island = screen.getByRole('region', { name: 'Selected cases actions' })
      fireEvent.click(within(island).getByRole('button', { name: 'Ask Mortar AI Again' }))

      await waitFor(() => expect(mocks.fetchNextAction).toHaveBeenCalledTimes(1))
      resolveFirst(nextAction('BK-9001', 'call_buyer', 'sales_admin'))
      await waitFor(() => expect(mocks.fetchNextAction).toHaveBeenCalledTimes(2))
      expect(mocks.fetchNextAction).toHaveBeenNthCalledWith(1, 'BK-9001')
      expect(mocks.fetchNextAction).toHaveBeenNthCalledWith(2, 'BK-0040')
      expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('2 Selected')
    })

    it('stops Ask Mortar AI Again when Mortar AI returns unavailable, retaining the previous suggestion and remaining selection', async () => {
      SNAP = snapshot({
        bookings: [
          booking('BK-9001'),
          booking('BK-0040', { unit: 'A-15-05' }),
          booking('BK-0050', { unit: 'A-16-05' })
        ],
        events: [provisionalEvent('BK-9001', 'EV-1')],
        nextActions: [
          nextAction('BK-9001', 'request_document', 'sales'),
          nextAction('BK-0040', 'call_buyer', 'sales_admin')
        ]
      })
      CASES = [
        stalledCase('BK-9001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] }),
        stalledCase('BK-0040', {
          daysSinceEvidence: 2,
          applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }],
          stallReasons: ['Application Undecided For 10 Working Days']
        }),
        stalledCase('BK-0050', {
          daysSinceEvidence: 1,
          applications: [{ id: 'APP-3', bank: 'Crestline Bank', status: 'submitted' }],
          stallReasons: ['Application Undecided For 10 Working Days']
        })
      ]
      mocks.fetchNextAction
        .mockResolvedValueOnce(nextAction('BK-9001', 'call_buyer', 'sales_admin'))
        .mockResolvedValueOnce({
          bookingId: 'BK-0040',
          action: { value: 'wait', probabilities: {}, confidence: 0 },
          owner: { value: 'sales_admin', probabilities: {}, confidence: 0 },
          urgency: { score: 0, confidence: 0 },
          meta: { source: 'unavailable', stale: false, latencyMs: null }
        })
      renderPage()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-9001')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0040')).getByRole('checkbox'))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0050')).getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI Again' }))

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Checked 1 case; 2 not checked.'))
      )
      expect(mocks.fetchNextAction).toHaveBeenCalledTimes(2)
      expect(screen.getByTestId('chase-card-BK-9001').getAttribute('data-state')).toBeNull()
      expect(screen.getByTestId('chase-card-BK-0040').getAttribute('data-state')).toBe('selected')
      expect(screen.getByTestId('chase-card-BK-0050').getAttribute('data-state')).toBe('selected')

      // BK-0040 retains its previous AI alternative instead of storing the unavailable fallback.
      const card = screen.getByTestId('chase-card-BK-0040')
      fireEvent.click(within(card).getByRole('button', { name: /^Details For / }))
      expect(card.textContent).toContain('Mortar AI Suggests Call The Buyer')
    })

    it('pages 16 Actions rows at 15 per page and clears selection on filter and view changes', async () => {
      const bookings = Array.from({ length: 16 }, (_, i) =>
        booking(`BK-${String(i + 1).padStart(4, '0')}`, { unit: `A-01-${String(i + 1).padStart(2, '0')}` })
      )
      SNAP = snapshot({ bookings, nextActions: [] })
      CASES = bookings.map((b) => stalledCase(b.id, { daysSinceEvidence: 3 }))
      renderPage()

      expect(screen.getAllByTestId(/chase-card-/)).toHaveLength(15)
      expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()

      fireEvent.click(within(screen.getByTestId('chase-card-BK-0001')).getByRole('checkbox'))
      expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('1 Selected')

      fireEvent.click(screen.getByRole('combobox', { name: 'Filter by desk' }))
      fireEvent.click(screen.getByRole('option', { name: 'Loan Admin' }))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())

      fireEvent.click(screen.getByRole('combobox', { name: 'Filter by desk' }))
      fireEvent.click(screen.getByRole('option', { name: 'All Desks' }))
      fireEvent.click(within(screen.getByTestId('chase-card-BK-0001')).getByRole('checkbox'))
      expect(screen.getByRole('region', { name: 'Selected cases actions' })).toBeTruthy()

      fireEvent.mouseDown(screen.getByRole('tab', { name: /^Your Tasks/ }))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())

      fireEvent.mouseDown(screen.getByRole('tab', { name: /^Actions/ }))
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())
      expect(within(screen.getByTestId('chase-card-BK-0001')).getByRole('checkbox').getAttribute('aria-checked')).toBe(
        'false'
      )
    })

    it('renders Recent Bookings as expandable paged rows without checkboxes', () => {
      const bookings = Array.from({ length: 16 }, (_, i) =>
        booking(`BK-${String(i + 1).padStart(4, '0')}`, {
          unit: `B-01-${String(i + 1).padStart(2, '0')}`,
          createdAt: '2026-09-18T10:00:00+08:00',
          priceRm: 480000
        })
      )
      SNAP = snapshot({ bookings, nextActions: [] })
      CASES = bookings.map((b, i) =>
        stalledCase(b.id, {
          stallReasons: i === 0 ? ['Application Undecided For 10 Working Days'] : []
        })
      )
      renderPage()

      fireEvent.mouseDown(screen.getByRole('tab', { name: /^Recent Bookings/ }))
      const recent = screen.getByRole('region', { name: 'Recent bookings' })
      expect(within(recent).getAllByTestId(/recent-booking-/)).toHaveLength(15)
      expect(within(recent).getByText('Showing 1 To 15 Of 16')).toBeTruthy()
      expect(within(recent).queryByRole('checkbox')).toBeNull()

      const first = within(recent).getByTestId('recent-booking-BK-0001')
      expect(within(first).getByText('Application Undecided For 10 Working Days')).toBeTruthy()
      expect(within(first).getByText('RM 480,000')).toBeTruthy()
      fireEvent.click(within(first).getByRole('button', { name: /^Details For / }))
      for (const label of ['Stage', 'Booking Age', 'Booking Value', 'Financing Risk', 'Blockers', 'Next Step']) {
        expect(within(first).getByText(label)).toBeTruthy()
      }
      expect(within(first).getByRole('button', { name: 'Open Case' })).toBeTruthy()

      const second = within(recent).getByTestId('recent-booking-BK-0002')
      expect(within(second).getByText('No Stall Recorded')).toBeTruthy()
    })

    it('allows selecting covered review rows for AI checks while disabling Create Tasks with a reason, and places today-actions on the first selectable checkbox', async () => {
      SNAP = snapshot({
        bookings: [booking('BK-9001', { unit: 'A-12-03' }), booking('BK-0040', { unit: 'A-15-05' })],
        events: [provisionalEvent('BK-9001', 'EV-1')],
        messages: [
          {
            id: 'MSG-1',
            bookingId: 'BK-9001',
            senderRole: 'buyer',
            senderName: 'Buyer',
            language: 'en',
            sentAt: '2026-09-17T10:00:00+08:00',
            body: 'Attached payslip',
            origin: 'live'
          }
        ],
        extractions: [
          {
            messageId: 'MSG-1',
            event: { value: 'documents_requested', probabilities: { documents_requested: 0.9 }, confidence: 0.9 },
            document: { value: 'payslip', probabilities: { payslip: 0.9 }, confidence: 0.9 },
            owner: { value: 'loan_admin', probabilities: { loan_admin: 0.9 }, confidence: 0.9 },
            withdrawalRisk: 0.1,
            needsAction: 0.5,
            meta: { source: 'cache', stale: false, latencyMs: null }
          }
        ],
        tasks: [task('BK-9001', { action: 'request_document', ownerName: 'Nurul Aina', ownerRole: 'sales_admin' })],
        nextActions: []
      })
      CASES = [
        // No papers on file and no bank yet: the next step is to collect them, and a task already covers it.
        stalledCase('BK-9001', {
          daysSinceEvidence: 1,
          stallReasons: [],
          applications: [],
          papersOnFile: []
        }),
        stalledCase('BK-0040', {
          daysSinceEvidence: 5,
          applications: [{ id: 'APP-2', bank: 'Crestline Bank', status: 'submitted' }],
          stallReasons: ['Application Undecided For 10 Working Days']
        })
      ]
      renderPage()

      const covered = screen.getByTestId('chase-card-BK-9001')
      const coveredCheckbox = within(covered).getByRole('checkbox')
      expect(coveredCheckbox).toBeTruthy()
      const selectable = screen.getByTestId('chase-card-BK-0040')
      expect(selectable.getAttribute('data-tour')).toBe('today-card')
      const target = document.querySelector('[data-tour="today-actions"]')
      expect(target).toBe(within(selectable).getByRole('checkbox'))

      fireEvent.click(coveredCheckbox)
      const island = screen.getByRole('region', { name: 'Selected cases actions' })
      const createBtn = within(island).getByRole('button', { name: 'Create Tasks' }) as HTMLButtonElement
      expect(createBtn.disabled).toBe(true)
      expect((within(island).getByRole('button', { name: 'Ask Mortar AI Again' }) as HTMLButtonElement).disabled).toBe(
        false
      )
      fireEvent.focus(createBtn.parentElement!)
      expect(await screen.findByRole('tooltip')).toHaveProperty(
        'textContent',
        'Only For Cases With No Open Task For This Step'
      )
    })
  })
})

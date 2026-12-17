import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot, type Task } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { ChasePage } from '../ChasePage'
import { booking, nextAction, snapshot } from './mockSnapshot'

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
Element.prototype.scrollIntoView = vi.fn()

let data: Snapshot
const refreshMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, loading: false, error: null, refresh: refreshMock }),
  useCases: () => summarizeCases(data, data.meta.referenceDate)
}))
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postTask: vi.fn().mockResolvedValue({}),
  fetchNextAction: vi.fn()
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { ApiError, postTask } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

function show(path = '/chase?view=all') {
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

function bookedEvent(
  bookingId: string,
  overrides: Partial<Snapshot['events'][number]> = {}
): Snapshot['events'][number] {
  return {
    id: `EV-${bookingId}`,
    bookingId,
    applicationId: null,
    track: 'sales',
    kind: 'booked',
    occurredAt: '2026-09-03T09:00:00+08:00',
    recordedAt: '2026-09-03T09:00:00+08:00',
    reportedBy: 'Test',
    verifiedBy: 'Test',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...overrides
  }
}

function followUp(overrides: Partial<Task> = {}): Task {
  return {
    id: 'TASK-1',
    bookingId: 'BK-9001',
    action: 'request_document',
    title: 'Collect Documents',
    ownerRole: 'sales_admin',
    ownerName: 'Nurul Aina',
    dueOn: '2026-09-18',
    status: 'open',
    origin: 'staff',
    createdAt: '2026-09-18T09:00:00+08:00',
    completedAt: null,
    managerFlaggedBy: 'Robert Khoo',
    ...overrides
  }
}

describe("The Manager's Today", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postTask)
      .mockReset()
      .mockResolvedValue({} as never)
    refreshMock.mockReset().mockResolvedValue(undefined)
    localStorage.setItem('mortar.profile', 'manager')
    // Booked on 3 Sep and nothing confirmed since: 15 days against an expected 7.
    const row = booking('BK-9001', { bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [row],
      events: [bookedEvent(row.id)],
      nextActions: [nextAction(row.id, 'request_document', 'sales_admin')]
    })
  })

  it('suggests a follow-up for the first Overview decision and sends it only when clicked', async () => {
    const second = booking('BK-9002', { bookingDate: '2026-09-06', unit: 'A-12-04' })
    data = {
      ...data,
      bookings: [...data.bookings, second],
      events: [...data.events, bookedEvent(second.id, { occurredAt: '2026-09-06T09:00:00+08:00' })],
      nextActions: []
    }
    show('/chase')

    expect(screen.getByText('Good morning, Robert. 2 cases wait on a decision from you today.')).toBeTruthy()
    const rate = screen.getByRole('heading', { name: '30-Day SPA Rate' }).closest('section')!
    expect(rate.classList.contains('bg-v2-tint-lavender')).toBe(true)
    expect(within(rate).getByText('Verified signed by day 30')).toBeTruthy()
    const row = screen.getByRole('button', { name: /^Quick View A-12-03/ })
    expect(within(row).getByText(data.bookings[0].buyer.name)).toBeTruthy()
    expect(row.textContent).not.toContain('BK-9001')
    const line = screen.getByText(
      (_, el) =>
        el?.tagName === 'P' && el.textContent === 'Ask Nurul Aina to ask for the missing document about A-12-03.'
    )
    expect(line.querySelector('strong')?.textContent).toBe('ask for the missing document')
    const send = screen.getByRole('button', { name: 'Send Follow-Up' })
    expect(postTask).not.toHaveBeenCalled()
    fireEvent.click(send)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Send Follow-Up' })).toBeNull())
    expect(postTask).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        bookingId: 'BK-9001',
        action: 'request_document',
        ownerRole: 'sales_admin',
        ownerName: 'Nurul Aina',
        managerFlaggedBy: 'Robert Khoo'
      })
    )
    expect(refreshMock).toHaveBeenCalledTimes(1)
  })

  it('dismisses the Overview follow-up suggestion without sending or removing its case', () => {
    show('/chase')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('button', { name: 'Send Follow-Up' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Quick View A-12-03/ })).toBeTruthy()
    expect(postTask).not.toHaveBeenCalled()
  })

  it('draws an overdue case as a worklist row, with no percentage or AI score, and routes the follow-up from the island', async () => {
    show()
    expect(screen.getByText('Unblock The Cases Waiting On Your Team')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Follow-Ups 0 Open · 0 No Update Yet' })).toBeTruthy()

    const card = screen.getByTestId('manager-card-BK-9001')
    expect(within(card).getByText('Overdue 8 Days')).toBeTruthy()
    expect(within(card).getByText('Nurul Aina')).toBeTruthy()
    expect(within(card).getByRole('button', { name: /^Quick View BK-9001|^Quick View .*BK-9001/ })).toBeTruthy()
    expect(within(card).queryByRole('button', { name: /^Request Follow-Up/ })).toBeNull()
    expect(document.body.textContent).not.toMatch(/%/)
    expect(document.body.textContent).not.toMatch(/Mortar AI:/)

    fireEvent.click(within(card).getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    expect(card.getAttribute('data-state')).toBe('selected')

    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    fireEvent.click(within(island).getByRole('button', { name: 'Request Follow-Up' }))
    await waitFor(() =>
      expect(postTask).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          ownerRole: 'sales_admin',
          ownerName: 'Nurul Aina',
          managerFlaggedBy: 'Robert Khoo'
        })
      )
    )
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())
  })

  it('keeps only the identity button, checkbox and chevron inside a Decisions row (plus Open Case when expanded)', () => {
    data = snapshot({
      bookings: [
        booking('BK-9001', {
          bookingDate: '2026-09-03',
          buyer: { ...data.bookings[0]!.buyer, grossMonthlyIncomeRm: 20000 }
        })
      ],
      events: [bookedEvent('BK-9001')],
      nextActions: []
    })
    show()
    const card = screen.getByTestId('manager-card-BK-9001')
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Quick View A-12-03: BK-9001 · Raymond Tan Wei Hong', 'Details For A-12-03 · Raymond Tan Wei Hong'])
    expect(within(card).getAllByRole('checkbox')).toHaveLength(1)

    fireEvent.click(within(card).getByRole('button', { name: 'Details For A-12-03 · Raymond Tan Wei Hong' }))
    expect(within(card).getByRole('button', { name: 'Open Case' })).toBeTruthy()
    expect(
      within(card)
        .getAllByRole('button')
        .filter((b) => !b.textContent?.includes('Risk'))
        .map((b) => b.getAttribute('aria-label') ?? b.textContent)
    ).toEqual([
      'Quick View A-12-03: BK-9001 · Raymond Tan Wei Hong',
      'Hide Details For A-12-03 · Raymond Tan Wei Hong',
      'Open Case'
    ])

    fireEvent.click(within(card).getByRole('button', { name: 'Open Case' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('clears selection on filter change and on view switch', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03', loanOwner: 'Tan Mei Ling' })
    data = snapshot({
      bookings: [data.bookings[0]!, second],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002')],
      nextActions: []
    })
    show()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('1 Selected')

    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())

    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Decisions/ }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('1 Selected')

    fireEvent.click(screen.getByRole('combobox', { name: 'Filter by desk' }))
    fireEvent.click(screen.getByRole('option', { name: 'Sales Admin' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())
  })

  it('expands on clicking the row blocker text and collapses on a second click', () => {
    show()
    const card = screen.getByTestId('manager-card-BK-9001')
    const blocker = within(card).getByText('No Update For 15 Days')

    fireEvent.click(blocker)
    const toggle = within(card).getByRole('button', { name: 'Hide Details For A-12-03 · Raymond Tan Wei Hong' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const details = document.getElementById(toggle.getAttribute('aria-controls')!)!
    for (const label of [
      'Stage',
      'Booking Age',
      'Last Update',
      'Booking Value',
      'Financing Risk',
      'Blockers',
      'Next Step'
    ])
      expect(within(details).getByText(label)).toBeTruthy()
    expect(within(details).getByText('Waiting On Nurul Aina')).toBeTruthy()
    expect(within(details).getByText('8 Days Beyond The Expected Wait')).toBeTruthy()

    fireEvent.click(blocker)
    expect(within(card).queryByRole('button', { name: 'Open Case' })).toBeNull()
    expect(
      within(card)
        .getByRole('button', { name: 'Details For A-12-03 · Raymond Tan Wei Hong' })
        .getAttribute('aria-expanded')
    ).toBe('false')
  })

  it('gives a case with no recipient no checkbox', () => {
    const noOwner = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03', salesOwner: 'Outside Agent' })
    data = snapshot({
      bookings: [data.bookings[0]!, noOwner],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002')],
      nextActions: []
    })
    show()

    const noOwnerCard = screen.getByTestId('manager-card-BK-9002')
    expect(within(noOwnerCard).queryByRole('checkbox')).toBeNull()
    expect(within(noOwnerCard).getByText('No One On The Team')).toBeTruthy()

    fireEvent.click(within(noOwnerCard).getByText('No Update For 15 Days'))
    expect(within(noOwnerCard).getAllByText('No One On The Team')).toHaveLength(2)
  })

  it('pages 16 decisions at 15 per page with the bar, and select all picks only the page selectable rows', () => {
    const bookings = Array.from({ length: 16 }, (_, i) => {
      const id = `BK-90${String(i + 1).padStart(2, '0')}`
      return booking(id, {
        unit: `A-01-${String(i + 1).padStart(2, '0')}`,
        bookingDate: '2026-09-03',
        // Last item on page 1 has no recipient so it is not selectable.
        salesOwner: i === 14 ? 'Outside Agent' : 'Nurul Aina'
      })
    })
    data = snapshot({
      bookings,
      events: bookings.map((b) => bookedEvent(b.id)),
      nextActions: []
    })
    show()

    expect(screen.getAllByTestId(/manager-card-/)).toHaveLength(15)
    expect(screen.getByText('Showing 1 To 15 Of 16')).toBeTruthy()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all cases on this page' }))
    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    expect(island.textContent).toContain('14 Selected')
    expect(screen.queryByTestId('manager-card-BK-9016')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next Page' }))
    expect(screen.getAllByTestId(/manager-card-/)).toHaveLength(1)
    expect(screen.getByText('Showing 16 To 16 Of 16')).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Select all cases on this page' }).getAttribute('aria-checked')).toBe(
      'false'
    )
  })

  it('sends two tasks sequentially on Request Follow-Up, disables checkboxes while saving, refreshes once and focuses heading', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [data.bookings[0]!, second],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002')],
      nextActions: []
    })
    let resolveFirst!: () => void
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve
    })
    vi.mocked(postTask)
      .mockReturnValueOnce(first as never)
      .mockResolvedValueOnce({} as never)
    show()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }))
    const island = screen.getByRole('region', { name: 'Selected cases actions' })
    fireEvent.click(within(island).getByRole('button', { name: 'Request Follow-Up' }))

    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(
      (screen.getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }) as HTMLButtonElement).disabled
    ).toBe(true)
    expect((within(island).getByRole('button', { name: 'Clear Selection' }) as HTMLButtonElement).disabled).toBe(true)

    resolveFirst()
    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(2))
    expect(postTask).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        bookingId: 'BK-9001',
        ownerRole: 'sales_admin',
        ownerName: 'Nurul Aina',
        managerFlaggedBy: 'Robert Khoo'
      })
    )
    expect(postTask).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        bookingId: 'BK-9002',
        ownerRole: 'sales_admin',
        ownerName: 'Nurul Aina',
        managerFlaggedBy: 'Robert Khoo'
      })
    )
    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
    expect(notify.success).toHaveBeenCalledWith('Follow-up sent for 2 cases.', { href: '/chase' })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected cases actions' })).toBeNull())
    expect(document.activeElement).toBe(document.getElementById('today-queue-heading'))
  })

  it('focuses the next surviving checkbox after Request Follow-Up when another row remains', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [data.bookings[0]!, second],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002')],
      nextActions: []
    })
    show()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Selected cases actions' })).getByRole('button', {
        name: 'Request Follow-Up'
      })
    )

    const nextCheckbox = screen.getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' })
    await waitFor(() => expect(document.activeElement).toBe(nextCheckbox))
  })

  it('stops on a failed middle send of three, leaves the third untouched and keeps both selected', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03' })
    const third = booking('BK-9003', { unit: 'A-12-05', bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [data.bookings[0]!, second, third],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002'), bookedEvent('BK-9003')],
      nextActions: []
    })
    vi.mocked(postTask)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error('Database unavailable'))
      .mockResolvedValueOnce({} as never)
    show()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-05 · Raymond Tan Wei Hong' }))
    fireEvent.click(screen.getByRole('button', { name: 'Request Follow-Up' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(postTask).toHaveBeenCalledTimes(2)
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Sent 1 follow-up; 2 not sent.'))
    expect(screen.getByTestId('manager-card-BK-9001').getAttribute('data-state')).toBeNull()
    expect(screen.getByTestId('manager-card-BK-9002').getAttribute('data-state')).toBe('selected')
    expect(screen.getByTestId('manager-card-BK-9003').getAttribute('data-state')).toBe('selected')
    expect(screen.getByRole('region', { name: 'Selected cases actions' }).textContent).toContain('2 Selected')
  })

  it('refreshes once on a first-send timeout and warns the manager to check before trying again', async () => {
    vi.mocked(postTask).mockRejectedValueOnce(new ApiError('Took Too Long, Try Again.', null))
    show()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(screen.getByRole('button', { name: 'Request Follow-Up' }))

    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
    expect(notify.error).toHaveBeenCalledWith(
      'Sent 0 follow-ups; the last one may or may not have gone through. Check it before trying again.'
    )
    expect(screen.getByTestId('manager-card-BK-9001').getAttribute('data-state')).toBe('selected')
  })

  it('moves a case with an open follow-up into Follow-Ups You Sent, awaiting a reply, with no checkbox', () => {
    data.tasks = [followUp()]
    show()

    expect(screen.queryByTestId('manager-card-BK-9001')).toBeNull()
    expect(screen.getByText('Every Overdue Case Already Has A Follow-Up.')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Follow-Ups 1 Open · 0 No Update Yet' }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Awaiting Reply')).toBeTruthy()
    expect(within(sent).queryByRole('checkbox', { name: /^Select A-12-03/ })).toBeNull()
  })

  // Issue #75: a closed task is not an answer; only a later confirmed update is.
  it('keeps a completed follow-up there, never Answered, with its result in expanded details, until new evidence arrives', () => {
    data.tasks = [
      followUp({ status: 'done', completedAt: '2026-09-18T10:00:00+08:00', result: 'No answer, try Tuesday' })
    ]
    show()

    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Closed, No Update Yet')).toBeTruthy()
    expect(within(sent).queryByText('Answered')).toBeNull()
    expect(screen.queryByTestId('manager-card-BK-9001')).toBeNull()

    fireEvent.click(within(sent).getByText('No Update For 15 Days'))
    expect(within(sent).getByText('No answer, try Tuesday')).toBeTruthy()
    expect(within(sent).getByRole('button', { name: 'Open Case' })).toBeTruthy()
  })

  // Recorded An Update means the update comes first, then the close-out.
  it('takes an update recorded just before the close-out as the answer', () => {
    const base = data.events[0]!
    data.events = [
      base,
      { ...base, id: 'EV-2', track: 'loan', kind: 'documents_requested', document: 'payslip' },
      {
        ...base,
        id: 'EV-3',
        kind: 'buyer_contacted',
        occurredAt: '2026-09-18T09:30:00+08:00',
        recordedAt: '2026-09-18T09:30:00+08:00'
      }
    ]
    data.tasks = [
      followUp({
        ownerRole: 'loan_admin',
        ownerName: 'Tan Mei Ling',
        status: 'done',
        completedAt: '2026-09-18T10:00:00+08:00',
        result: 'Buyer reached, update recorded'
      })
    ]
    show()

    // The payslip is still overdue, so the case is the Manager's again, not a follow-up still waiting.
    expect(screen.getByTestId('manager-card-BK-9001')).toBeTruthy()
    expect(screen.queryByText('Closed, No Update Yet')).toBeNull()
  })

  // A flag reuses an ordinary open task, so the task can be older than the follow-up.
  it('counts an update as the answer only from when the Manager flagged a reused task', () => {
    const base = data.events[0]!
    data.events = [
      base,
      {
        ...base,
        id: 'EV-2',
        kind: 'buyer_contacted',
        occurredAt: '2026-09-05T09:00:00+08:00',
        recordedAt: '2026-09-05T09:00:00+08:00'
      }
    ]
    data.tasks = [
      followUp({
        createdAt: '2026-09-04T09:00:00+08:00',
        managerFlaggedAt: '2026-09-12T09:00:00+08:00',
        status: 'done',
        completedAt: '2026-09-13T10:00:00+08:00',
        result: 'No answer'
      })
    ]
    show()

    expect(screen.queryByTestId('manager-card-BK-9001')).toBeNull()
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Closed, No Update Yet')).toBeTruthy()
    fireEvent.click(within(sent).getByText('No Update For 13 Days'))
    expect(within(sent).getByText('No answer')).toBeTruthy()
  })

  it('points to the busiest desk on Team', () => {
    show()
    const figures = screen.getByRole('region', { name: "Today's figures" })
    expect(within(figures).getByText('Busiest Desk')).toBeTruthy()
    expect(within(figures).getByText('Nurul Aina')).toBeTruthy()
    expect(within(figures).getByRole('link', { name: 'Open Team' }).getAttribute('href')).toBe('/team')
  })
})

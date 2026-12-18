import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot, type Task } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { managerQueue } from '@/components/manager/managerQueue'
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

function show() {
  return render(
    <MemoryRouter initialEntries={['/chase?view=all']}>
      <ThemeProvider>
        <PersonaProvider>
          <ChasePage />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

function bookedEvent(bookingId: string): Snapshot['events'][number] {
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
    note: null
  }
}

function task(overrides: Partial<Task> = {}): Task {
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

/** The Manager's flag, closed by the desk with a next date: what PATCH /api/tasks/:id leaves behind. */
const closedFlag = (bookingId = 'BK-9001', suffix = '') =>
  task({
    id: `TASK-FLAG${suffix}`,
    bookingId,
    createdAt: '2026-09-17T09:00:00+08:00',
    status: 'done',
    completedAt: '2026-09-18T10:00:00+08:00',
    result: 'No answer, try next week'
  })

/** The replacement the server raises for the close-out's next date: same desk, no Manager flag. */
const replacement = (bookingId = 'BK-9001', suffix = '') =>
  task({
    id: `TASK-NEXT${suffix}`,
    bookingId,
    dueOn: '2026-09-25',
    createdAt: '2026-09-18T10:00:00+08:00',
    managerFlaggedBy: null
  })

describe('Manager follow-ups closed without an update (A39)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(postTask)
      .mockReset()
      .mockResolvedValue({} as never)
    refreshMock.mockReset().mockResolvedValue(undefined)
    localStorage.setItem('mortar.profile', 'manager')
    // Booked on 3 Sep and nothing confirmed since: overdue.
    const row = booking('BK-9001', { bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [row],
      events: [bookedEvent(row.id)],
      nextActions: [nextAction(row.id, 'request_document', 'sales_admin')]
    })
  })

  it('prefers a newer open flag over an older closed one for the same case', () => {
    data.tasks = [closedFlag(), task({ id: 'TASK-OPEN', createdAt: '2026-09-18T11:00:00+08:00' })]
    const { sent, decisions } = managerQueue(data, summarizeCases(data, data.meta.referenceDate))
    expect(decisions).toHaveLength(0)
    expect(sent).toHaveLength(1)
    expect(sent[0].followUp?.id).toBe('TASK-OPEN')
    expect(sent[0].followUp?.status).toBe('open')
  })

  it('still reads the closed flag when only the unflagged replacement is open', () => {
    data.tasks = [closedFlag(), replacement()]
    const { sent } = managerQueue(data, summarizeCases(data, data.meta.referenceDate))
    expect(sent).toHaveLength(1)
    expect(sent[0].followUp?.id).toBe('TASK-FLAG')
  })

  it('counts the closed-without-update case in the Follow-Ups tab', () => {
    data.tasks = [closedFlag(), replacement()]
    show()
    expect(screen.getByRole('tab', { name: /^Follow-Ups 0 Open · 1 No Update Yet$/ })).toBeTruthy()
  })

  it('counts an open and a closed follow-up separately', () => {
    data.tasks = [task({ id: 'TASK-OPEN' })]
    show()
    expect(screen.getByRole('tab', { name: /^Follow-Ups 1 Open · 0 No Update Yet$/ })).toBeTruthy()
  })

  it('shows the scheduled next follow-up date and facts when a Closed, No Update Yet row is expanded', () => {
    data.tasks = [closedFlag(), replacement()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Closed, No Update Yet')).toBeTruthy()

    const row = within(sent).getByTestId('followup-card-BK-9001')
    expect(
      within(row)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    ).toEqual(['Quick View A-12-03: BK-9001 · Raymond Tan Wei Hong', 'Details For A-12-03 · Raymond Tan Wei Hong'])
    expect(within(row).getAllByRole('checkbox')).toHaveLength(1)

    fireEvent.click(within(row).getAllByText('No Update For 15 Days')[0]!)
    expect(within(row).getByText('Ask For The Missing Document')).toBeTruthy()
    expect(within(row).getByText(/Next Follow-Up 25 Sep 2026/)).toBeTruthy()
    for (const label of ['Stage', 'Last Update', 'Booking Value', 'Blockers', 'Next Step'])
      expect(within(row).getByText(label)).toBeTruthy()
    expect(within(row).getByRole('button', { name: 'Open Case' })).toBeTruthy()

    fireEvent.click(within(row).getAllByText('No Update For 15 Days')[0]!)
    expect(within(row).queryByRole('button', { name: 'Open Case' })).toBeNull()
  })

  it('re-flags the case from the selection island with Request Follow-Up Again, under the Manager name', async () => {
    data.tasks = [closedFlag(), replacement()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).queryByRole('button', { name: /Request Follow-Up Again/ })).toBeNull()

    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    const island = within(sent).getByRole('region', { name: 'Selected cases actions' })
    fireEvent.click(within(island).getByRole('button', { name: 'Request Follow-Up Again' }))
    await waitFor(() =>
      expect(postTask).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          ownerName: 'Nurul Aina',
          ownerRole: 'sales_admin',
          managerFlaggedBy: 'Robert Khoo'
        })
      )
    )
    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
    expect(notify.success).toHaveBeenCalledWith('Follow-up sent for 1 case.', { href: '/chase' })
  })

  it('offers no checkbox or re-flag action on a follow-up still awaiting a reply', () => {
    data.tasks = [task()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Awaiting Reply')).toBeTruthy()
    expect(within(sent).queryByRole('checkbox', { name: /^Select A-12-03/ })).toBeNull()
    expect(within(sent).queryByRole('button', { name: /Request Follow-Up Again/ })).toBeNull()

    const row = within(sent).getByTestId('followup-card-BK-9001')
    fireEvent.click(within(row).getByRole('button', { name: /^Details For / }))
    expect(within(row).getByText('Ask For The Missing Document')).toBeTruthy()
  })

  it('stops on a failed middle re-flag of three, leaves the third untouched and keeps both selected', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03' })
    const third = booking('BK-9003', { unit: 'A-12-05', bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [data.bookings[0]!, second, third],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002'), bookedEvent('BK-9003')],
      tasks: [
        closedFlag('BK-9001', '-1'),
        replacement('BK-9001', '-1'),
        closedFlag('BK-9002', '-2'),
        replacement('BK-9002', '-2'),
        closedFlag('BK-9003', '-3'),
        replacement('BK-9003', '-3')
      ],
      nextActions: []
    })
    vi.mocked(postTask)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error('Database unavailable'))
      .mockResolvedValueOnce({} as never)
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })

    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }))
    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-05 · Raymond Tan Wei Hong' }))
    fireEvent.click(within(sent).getByRole('button', { name: 'Request Follow-Up Again' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('Sent 1 follow-up; 2 not sent.'))
    )
    expect(postTask).toHaveBeenCalledTimes(2)
    expect(within(sent).getByTestId('followup-card-BK-9001').getAttribute('data-state')).toBeNull()
    expect(within(sent).getByTestId('followup-card-BK-9002').getAttribute('data-state')).toBe('selected')
    expect(within(sent).getByTestId('followup-card-BK-9003').getAttribute('data-state')).toBe('selected')
  })

  it('runs Request Follow-Up Again sequentially, disables checkboxes while sending, and handles timeout ambiguity', async () => {
    const second = booking('BK-9002', { unit: 'A-12-04', bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [data.bookings[0]!, second],
      events: [bookedEvent('BK-9001'), bookedEvent('BK-9002')],
      tasks: [
        closedFlag('BK-9001', '-1'),
        replacement('BK-9001', '-1'),
        closedFlag('BK-9002', '-2'),
        replacement('BK-9002', '-2')
      ],
      nextActions: []
    })
    let resolveFirst!: () => void
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve
    })
    vi.mocked(postTask)
      .mockReturnValueOnce(first as never)
      .mockRejectedValueOnce(new ApiError('Could Not Reach The Server. Try Again.', null))
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })

    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' }))
    fireEvent.click(within(sent).getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }))
    fireEvent.click(within(sent).getByRole('button', { name: 'Request Follow-Up Again' }))

    await waitFor(() => expect(postTask).toHaveBeenCalledTimes(1))
    expect(
      (within(sent).getByRole('checkbox', { name: 'Select A-12-04 · Raymond Tan Wei Hong' }) as HTMLButtonElement)
        .disabled
    ).toBe(true)

    resolveFirst()
    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1))
    expect(notify.error).toHaveBeenCalledWith(
      'Sent 1 follow-up; the last one may or may not have gone through. Check it before trying again.'
    )
    expect(within(sent).getByTestId('followup-card-BK-9001').getAttribute('data-state')).toBeNull()
    expect(within(sent).getByTestId('followup-card-BK-9002').getAttribute('data-state')).toBe('selected')
  })
})

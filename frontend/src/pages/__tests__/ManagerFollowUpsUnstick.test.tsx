import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot, type Task } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { managerQueue } from '@/components/manager/managerQueue'
import { ChasePage } from '../ChasePage'
import { booking, nextAction, snapshot } from './mockSnapshot'

Element.prototype.scrollIntoView = vi.fn()

let data: Snapshot

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, loading: false, error: null, refresh: vi.fn() }),
  useCases: () => summarizeCases(data, data.meta.referenceDate)
}))
vi.mock('@/lib/api', () => ({ postTask: vi.fn().mockResolvedValue({}), fetchNextAction: vi.fn() }))

import { postTask } from '@/lib/api'

function show() {
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider>
        <ChasePage />
      </PersonaProvider>
    </MemoryRouter>
  )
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
const closedFlag = () =>
  task({
    id: 'TASK-FLAG',
    createdAt: '2026-09-17T09:00:00+08:00',
    status: 'done',
    completedAt: '2026-09-18T10:00:00+08:00',
    result: 'No answer, try next week'
  })
/** The replacement the server raises for the close-out's next date: same desk, no Manager flag. */
const replacement = () =>
  task({
    id: 'TASK-NEXT',
    dueOn: '2026-09-25',
    createdAt: '2026-09-18T10:00:00+08:00',
    managerFlaggedBy: null
  })

describe('Manager follow-ups closed without an update (A39)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('mortar.profile', 'manager')
    // Booked on 3 Sep and nothing confirmed since: overdue.
    const row = booking('BK-9001', { bookingDate: '2026-09-03' })
    data = snapshot({
      bookings: [row],
      events: [
        {
          id: 'EV-1',
          bookingId: row.id,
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
      ],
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

  it('shows the scheduled next follow-up date on a Closed, No Update Yet row', () => {
    data.tasks = [closedFlag(), replacement()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Closed, No Update Yet')).toBeTruthy()
    expect(within(sent).getByText(/Next Follow-Up 25 Sep 2026/)).toBeTruthy()
  })

  it('re-flags the case from the row with Request Follow-Up Again, under the Manager’s name', async () => {
    data.tasks = [closedFlag(), replacement()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    fireEvent.click(within(sent).getByRole('button', { name: /Request Follow-Up Again/ }))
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
  })

  it('offers no re-flag button on a follow-up still awaiting a reply', () => {
    data.tasks = [task()]
    show()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /^Follow-Ups/ }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Awaiting Reply')).toBeTruthy()
    expect(within(sent).queryByRole('button', { name: /Request Follow-Up Again/ })).toBeNull()
  })
})

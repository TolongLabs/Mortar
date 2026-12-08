import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { summarizeCases, type Snapshot, type Task } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { ChasePage } from '../ChasePage'
import { booking, nextAction, snapshot } from './mockSnapshot'

// Radix Select scrolls the highlighted item into view on open; jsdom has no layout engine.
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
    localStorage.setItem('mortar.profile', 'manager')
    // Booked on 3 Sep and nothing confirmed since: 15 days against an expected 7.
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

  it('draws an overdue case as a worklist row, with no percentage or AI score, and routes the follow-up', async () => {
    show()
    expect(screen.getByText('Unblock The Cases Waiting On Your Team')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Follow-Ups 0 Open · 0 No Update Yet' })).toBeTruthy()

    const card = screen.getByTestId('manager-card-BK-9001')
    expect(within(card).getByText('Overdue 8 Days')).toBeTruthy()
    expect(within(card).getByText('Nurul Aina')).toBeTruthy()
    // The unit opens the case panel; the full case is one more click from there.
    expect(within(card).getByRole('button', { name: /^Quick View BK-9001|^Quick View .*BK-9001/ })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/%/)
    expect(document.body.textContent).not.toMatch(/Mortar AI:/)

    fireEvent.click(within(card).getByRole('button', { name: /^Request Follow-Up/ }))
    await waitFor(() =>
      expect(postTask).toHaveBeenCalledWith(
        expect.objectContaining({ ownerRole: 'sales_admin', ownerName: 'Nurul Aina', managerFlaggedBy: 'Robert Khoo' })
      )
    )
  })

  it('moves a case with an open follow-up into Follow-Ups You Sent, awaiting a reply', () => {
    data.tasks = [followUp()]
    show()

    expect(screen.queryByTestId('manager-card-BK-9001')).toBeNull()
    expect(screen.getByText('Every Overdue Case Already Has A Follow-Up.')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Follow-Ups 1 Open · 0 No Update Yet' }))
    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Awaiting Reply')).toBeTruthy()
  })

  // Issue #75: a closed task is not an answer; only a later confirmed update is.
  it('keeps a completed follow-up there, never Answered, with its result, until new evidence arrives', () => {
    data.tasks = [
      followUp({ status: 'done', completedAt: '2026-09-18T10:00:00+08:00', result: 'No answer, try Tuesday' })
    ]
    show()

    const sent = screen.getByRole('region', { name: 'Follow-ups you sent' })
    expect(within(sent).getByText('Closed, No Update Yet')).toBeTruthy()
    expect(within(sent).queryByText('Answered')).toBeNull()
    expect(within(sent).getByText('No answer, try Tuesday')).toBeTruthy()
    expect(screen.queryByTestId('manager-card-BK-9001')).toBeNull()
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

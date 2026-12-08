import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { summarizeCases } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { WaitingOnPanel } from '@/components/bookings/WaitingOn'
import { managerQueue } from '@/components/manager/managerQueue'
import { booking, snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { postTask } from '@/lib/api'

vi.mock('@/lib/api', () => ({ postTask: vi.fn(async () => ({})) }))

// Buyer owes a payslip, so the next move belongs to the booking's loan admin (Tan Mei Ling).
const OWES_PAYSLIP = stalledCase('BK-9001', {
  outstandingDocuments: ['payslip'],
  applications: [{ id: 'APP-1', bank: 'Test Bank', status: 'documents_pending' }],
  stallReasons: []
})

const noop = async () => {}

function renderPanel(profile: string, over: Parameters<typeof booking>[1] = {}) {
  localStorage.setItem('mortar.profile', profile)
  return render(
    <PersonaProvider>
      <WaitingOnPanel
        booking={booking('BK-9001', over)}
        summary={OWES_PAYSLIP}
        referenceDate="2026-09-18"
        onChanged={noop}
      />
    </PersonaProvider>
  )
}

describe('Managers send flagged follow-ups from the case panel (A40)', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('shows a Manager Request Follow-Up in place of Add Task, and flags the task under their name', async () => {
    renderPanel('manager')
    expect(screen.queryByRole('button', { name: 'Add Task' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Request Follow-Up' }))
    await waitFor(() =>
      expect(vi.mocked(postTask)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          ownerName: 'Tan Mei Ling',
          ownerRole: 'loan_admin',
          managerFlaggedBy: 'Robert Khoo',
          dueOn: '2026-09-18'
        })
      )
    )
  })

  it('leaves a desk admin on plain Add Task with no Manager flag', async () => {
    renderPanel('loan-admin')
    expect(screen.queryByRole('button', { name: 'Request Follow-Up' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }))
    await waitFor(() => expect(vi.mocked(postTask)).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postTask).mock.calls[0][0]).not.toHaveProperty('managerFlaggedBy')
  })

  it('falls back to plain Add Task for a Manager when no profile holds the next move', async () => {
    renderPanel('manager', { loanOwner: 'Nobody On The Roster' })
    fireEvent.click(screen.getByRole('button', { name: 'Add Task' }))
    await waitFor(() => expect(vi.mocked(postTask)).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postTask).mock.calls[0][0].managerFlaggedBy ?? null).toBeNull()
  })

  it('renders without a PersonaProvider (existing panel tests do)', () => {
    render(
      <WaitingOnPanel booking={booking('BK-9001')} summary={OWES_PAYSLIP} referenceDate="2026-09-18" onChanged={noop} />
    )
    expect(screen.getByRole('button', { name: 'Add Task' })).toBeTruthy()
  })
})

describe('Follow-Ups You Sent lists every flag the Manager sent (A40)', () => {
  it('includes a flagged case that is not yet overdue, and keeps it out of Decisions For You', () => {
    // Updated today: nothing overdue.
    const row = booking('BK-9001', { bookingDate: '2026-09-17' })
    const data = snapshot({
      bookings: [row],
      events: [
        {
          id: 'EV-1',
          bookingId: row.id,
          applicationId: null,
          track: 'sales',
          kind: 'booked',
          occurredAt: '2026-09-17T09:00:00+08:00',
          recordedAt: '2026-09-17T09:00:00+08:00',
          reportedBy: 'Test',
          verifiedBy: 'Test',
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: null,
          note: null
        }
      ],
      tasks: [
        {
          id: 'TASK-1',
          bookingId: row.id,
          action: 'chase_banker',
          title: 'Chase',
          ownerRole: 'loan_admin',
          ownerName: 'Tan Mei Ling',
          dueOn: '2026-09-18',
          status: 'open',
          origin: 'staff',
          createdAt: '2026-09-18T09:00:00+08:00',
          completedAt: null,
          managerFlaggedBy: 'Robert Khoo'
        }
      ]
    })
    const { decisions, sent } = managerQueue(data, summarizeCases(data, data.meta.referenceDate))
    expect(decisions).toHaveLength(0)
    expect(sent.map((c) => c.booking.id)).toEqual(['BK-9001'])
    expect(sent[0].followUp?.status).toBe('open')
  })
})

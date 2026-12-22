import { useEffect, useRef } from 'react'
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { DEFAULT_SEED, STORIES } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import type { AssistantAction } from '@/lib/api'
import { ChatProvider } from '../ChatProvider'
import { useChatStore } from '../chatStore'
import { ChatThread } from '../ChatThread'
import { ProposalCard } from '../ProposalCard'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

const TODAY = '2026-09-18'

const mocks = vi.hoisted(() => ({
  updateDue: vi.fn(),
  decide: vi.fn(),
  ask: vi.fn(),
  refresh: vi.fn()
}))

vi.mock('@/lib/api', async (actual) => ({
  ...(await actual<typeof import('@/lib/api')>()),
  updateAssistantActionDue: mocks.updateDue,
  decideAssistantAction: mocks.decide,
  askAssistantStream: mocks.ask
}))

const SNAP: Snapshot = {
  bookings: [STORIES[0]!.booking],
  applications: [],
  events: [],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: TODAY, resetAt: null }
}

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: mocks.refresh })
}))

configure({ defaultIgnore: 'script, style, [data-announcer]' })

const taskAction = (overrides?: Partial<AssistantAction>): AssistantAction => ({
  id: 'act-1',
  bookingId: STORIES[0]!.booking.id,
  kind: 'propose_add_task',
  title: 'Call buyer',
  owner: 'Nurul Aina',
  dueOn: '2026-09-21',
  summary: `Add task "Call buyer" for Nurul Aina on ${STORIES[0]!.booking.id}, due 21 Sep 2026`,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  ...overrides
})

function ThreadHarness() {
  const sessions = useChatStore()
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    void sessions.send(sessions.active, {
      question: 'Add task',
      persona: 'sales-admin',
      context: { cases: [], tasks: [], playbooks: [], referenceDate: TODAY } as never
    })
  }, [sessions])
  return <ChatThread chat={sessions.active} sessions={sessions} context={null} onRetry={() => {}} />
}

function renderCard(action: AssistantAction) {
  mocks.ask.mockImplementationOnce(async (_input, onEvent) => {
    onEvent({ type: 'action', action })
    onEvent({ type: 'answer', answer: { answer: 'Review this task.', citations: [] } })
  })
  return render(
    <MemoryRouter>
      <PersonaProvider initialPersona="sales-admin">
        <ChatProvider>
          <ThreadHarness />
        </ChatProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('ProposalCard due date', () => {
  beforeEach(() => {
    mocks.updateDue.mockReset()
    mocks.decide.mockReset().mockResolvedValue({})
    mocks.ask.mockReset()
    mocks.refresh.mockReset().mockResolvedValue(undefined)
  })

  it('opens the app date picker on a waiting add-task card, saves the new date, and approves with it', async () => {
    mocks.updateDue.mockResolvedValueOnce({
      dueOn: '2026-09-24',
      summary: `Add task "Call buyer" for Nurul Aina on ${STORIES[0]!.booking.id}, due 24 Sep 2026`
    })
    renderCard(taskAction())

    const dateButton = await screen.findByRole('button', { name: 'Due, 21 Sep 2026' })
    fireEvent.click(dateButton)

    // Past date before today is disabled inside the calendar.
    const past = screen.getByRole('button', { name: /September 17th, 2026/i }) as HTMLButtonElement
    expect(past.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /September 24th, 2026/i }))

    await waitFor(() => expect(mocks.updateDue).toHaveBeenCalledWith('act-1', '2026-09-24'))
    expect(await screen.findByRole('button', { name: 'Due, 24 Sep 2026' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    // The server refuses if the date it holds is not the one on the card.
    await waitFor(() => expect(mocks.decide).toHaveBeenCalledWith('act-1', 'approve', '2026-09-24'))
    expect(await screen.findByText('Approved')).toBeTruthy()
  })

  it('disables Approve while the date is saving and keeps the old date with one short line on failure', async () => {
    let fail!: (error: Error) => void
    mocks.updateDue.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          fail = reject
        })
    )
    renderCard(taskAction())

    fireEvent.click(await screen.findByRole('button', { name: 'Due, 21 Sep 2026' }))
    fireEvent.click(screen.getByRole('button', { name: /September 25th, 2026/i }))

    const approve = screen.getByRole('button', { name: 'Approve' }) as HTMLButtonElement
    await waitFor(() => expect(approve.disabled).toBe(true))
    // The date button waits too, but can still take the focus the calendar hands back.
    const due = screen.getByRole('button', { name: /^Due, / }) as HTMLButtonElement
    expect(due.getAttribute('aria-disabled')).toBe('true')
    expect(due.disabled).toBe(false)
    fireEvent.click(approve)
    expect(mocks.decide).not.toHaveBeenCalled()

    fail(new Error('This action expired. Ask again.'))

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'This action expired. Ask again.')
    expect(screen.getByRole('button', { name: 'Due, 21 Sep 2026' })).toBeTruthy()
    expect(approve.disabled).toBe(false)
  })

  it.each([
    [410, 'Expired'],
    [409, 'Failed']
  ])('ends the card when the date is refused with %i', async (status, outcome) => {
    mocks.updateDue.mockRejectedValueOnce(Object.assign(new Error('No longer waiting.'), { status }))
    renderCard(taskAction())
    fireEvent.click(await screen.findByRole('button', { name: 'Due, 21 Sep 2026' }))
    fireEvent.click(screen.getByRole('button', { name: /September 25th, 2026/i }))
    expect(await screen.findByText(outcome)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('renders the date as plain text for complete-task, review-update, and non-open cards', () => {
    const view = render(
      <MemoryRouter>
        <ProposalCard
          action={taskAction({ kind: 'propose_complete_task', title: 'Complete: Call buyer' })}
          today={TODAY}
          stale={false}
          onChangeDue={() => {}}
          onDecide={() => {}}
        />
      </MemoryRouter>
    )
    expect(screen.getByText('Due 21 Sep 2026')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Due,/ })).toBeNull()

    view.rerender(
      <MemoryRouter>
        <ProposalCard
          action={taskAction({ kind: 'propose_review_update', title: 'Confirm Loan Approved', dueOn: '2026-09-21' })}
          today={TODAY}
          stale={false}
          onChangeDue={() => {}}
          onDecide={() => {}}
        />
      </MemoryRouter>
    )
    expect(screen.getByText('Due 21 Sep 2026')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Due,/ })).toBeNull()

    view.rerender(
      <MemoryRouter>
        <ProposalCard
          action={taskAction()}
          today={TODAY}
          decision={{ state: 'approved' }}
          stale={false}
          onChangeDue={() => {}}
          onDecide={() => {}}
        />
      </MemoryRouter>
    )
    expect(screen.getByText('Due 21 Sep 2026')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Due,/ })).toBeNull()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CaseEvent, Extraction, LoanApplication, Message } from '@mortar/core'
import { MessagesPanel } from '@/components/bookings/MessagesPanel'
import { ApiError, reviewEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'

// Keep the real ApiError: the panel shows the server's words only for an ApiError (a 4xx refusal).
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  extractMessage: vi.fn(async () => ({})),
  reviewEvent: vi.fn(async () => ({}))
}))

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

const MESSAGE: Message = {
  id: 'MSG-9001-9',
  bookingId: 'BK-9001',
  senderRole: 'buyer',
  senderName: 'Raymond Tan Wei Hong',
  language: 'en',
  sentAt: '2026-09-17T21:05:00+08:00',
  body: 'Payslip sent just now.',
  origin: 'live'
}

const EXTRACTION: Extraction = {
  messageId: 'MSG-9001-9',
  event: { value: 'documents_received', probabilities: { documents_received: 0.94 }, confidence: 0.9 },
  document: { value: 'payslip', probabilities: { payslip: 0.97 }, confidence: 0.95 },
  owner: { value: 'loan_admin', probabilities: { loan_admin: 0.8 }, confidence: 0.8 },
  withdrawalRisk: 0.1,
  needsAction: 0.9,
  meta: { source: 'live', stale: false, latencyMs: 420 }
}

const PROPOSAL: CaseEvent = {
  id: 'EV-9001-9',
  bookingId: 'BK-9001',
  applicationId: 'APP-9001-1',
  track: 'loan',
  kind: 'documents_received',
  occurredAt: '2026-09-17T21:05:00+08:00',
  recordedAt: '2026-09-18T12:00:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: null,
  status: 'provisional',
  source: 'jev',
  messageId: 'MSG-9001-9',
  document: 'payslip',
  note: '94% Probability'
}

const APPLICATIONS: LoanApplication[] = [
  { id: 'APP-9001-1', bookingId: 'BK-9001', bank: 'Apex Bank', banker: 'Kelvin Teo' },
  { id: 'APP-9001-2', bookingId: 'BK-9001', bank: 'Crestline Bank', banker: 'Aida Rahman' }
]

function renderPanel() {
  const onChanged = vi.fn(async () => {})
  render(
    <MessagesPanel
      messages={[MESSAGE]}
      extractions={new Map([[MESSAGE.id, EXTRACTION]])}
      events={[PROPOSAL]}
      applications={APPLICATIONS}
      reviewer="Nurul Aina"
      onChanged={onChanged}
    />
  )
  return onChanged
}

describe('MessagesPanel review', () => {
  beforeEach(() => {
    vi.mocked(reviewEvent).mockReset()
    vi.mocked(notify.error).mockReset()
    vi.mocked(notify.success).mockReset()
  })

  it('confirms the proposal and re-reads the case', async () => {
    vi.mocked(reviewEvent).mockResolvedValue({ ...PROPOSAL, status: 'confirmed', verifiedBy: 'Nurul Aina' })
    const onChanged = renderPanel()

    fireEvent.click(screen.getByText('Confirm'))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(reviewEvent).toHaveBeenCalledWith('EV-9001-9', { decision: 'confirm', reviewer: 'Nurul Aina' })
    expect(notify.success).toHaveBeenCalledWith('Proposal confirmed.', { href: '/bookings/BK-9001' })
  })

  it('shows why a review was refused and re-reads the case, so a stale proposal is replaced', async () => {
    vi.mocked(reviewEvent).mockRejectedValue(new ApiError('This update was already reviewed and confirmed.', 409))
    const onChanged = renderPanel()

    fireEvent.click(screen.getByText('Dismiss'))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(notify.error).toHaveBeenCalledWith('This update was already reviewed and confirmed.')
    expect(notify.success).not.toHaveBeenCalled()
  })

  // Issue #75: with two banks deciding, the proposal names the bank it will update before anyone confirms.
  it('names the bank a loan proposal will update beside Confirm, and how to correct it', () => {
    const crestline: CaseEvent = { ...PROPOSAL, kind: 'loan_approved', document: null, applicationId: 'APP-9001-2' }
    const { container } = render(
      <MessagesPanel
        messages={[{ ...MESSAGE, body: 'Crestline approved' }]}
        extractions={
          new Map([
            [
              MESSAGE.id,
              {
                ...EXTRACTION,
                event: { value: 'loan_approved', probabilities: { loan_approved: 0.9 }, confidence: 0.9 },
                document: { value: 'none', probabilities: { none: 0.9 }, confidence: 0.9 }
              }
            ]
          ])
        }
        events={[crestline]}
        applications={APPLICATIONS}
        reviewer="Nurul Aina"
        onChanged={vi.fn(async () => {})}
      />
    )
    const actions = screen.getByRole('button', { name: 'Confirm' }).parentElement!
    expect(actions.textContent).toContain('Updates Crestline Bank')
    expect(container.textContent).toContain('Wrong Reading Or Bank? Dismiss It, Then Record An Update.')
  })

  it('says No Bank when a loan proposal is tied to none', () => {
    render(
      <MessagesPanel
        messages={[MESSAGE]}
        extractions={new Map([[MESSAGE.id, EXTRACTION]])}
        events={[{ ...PROPOSAL, applicationId: null }]}
        applications={APPLICATIONS}
        reviewer="Nurul Aina"
        onChanged={vi.fn(async () => {})}
      />
    )
    expect(screen.getByRole('button', { name: 'Confirm' }).parentElement!.textContent).toContain('Updates No Bank')
  })

  it('names no bank on a sales or legal proposal, and asks only about the reading', () => {
    const { container } = render(
      <MessagesPanel
        messages={[{ ...MESSAGE, body: 'Not sure we can go ahead.' }]}
        extractions={
          new Map([
            [
              MESSAGE.id,
              {
                ...EXTRACTION,
                event: { value: 'buyer_hesitant', probabilities: { buyer_hesitant: 0.9 }, confidence: 0.9 },
                document: { value: 'none', probabilities: { none: 0.9 }, confidence: 0.9 }
              }
            ]
          ])
        }
        events={[{ ...PROPOSAL, track: 'sales', kind: 'buyer_hesitant', document: null, applicationId: null }]}
        applications={APPLICATIONS}
        reviewer="Nurul Aina"
        onChanged={vi.fn(async () => {})}
      />
    )
    expect(container.textContent).not.toContain('Updates')
    expect(container.textContent).toContain('Wrong Reading? Dismiss It, Then Record An Update.')
  })
})

describe('MessagesPanel Jev line', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  /** Renders one proposal and returns the line that carries Jev's read. */
  const readLine = (confidence: number) => {
    const { container } = render(
      <MessagesPanel
        messages={[MESSAGE]}
        extractions={new Map([[MESSAGE.id, { ...EXTRACTION, event: { ...EXTRACTION.event, confidence } }]])}
        events={[PROPOSAL]}
        applications={APPLICATIONS}
        reviewer="Nurul Aina"
        onChanged={vi.fn(async () => {})}
      />
    )
    // The suggestion card holds the chip, the reading and the certainty.
    return [...container.querySelectorAll('span')]
      .filter((s) => s.textContent === 'Mortar AI Suggests')
      .map((s) => [...s.parentElement!.children].map((c) => c.textContent))
      .map(([, reading, reason]) => `Mortar AI Suggests: ${reading} · ${reason}`)[0]!
  }

  it('reads the proposal on one line, with the document and who it lands on', () => {
    expect(readLine(0.9)).toBe('Mortar AI Suggests: Documents Received · Payslip · Loan Admin · Mortar AI Is Sure')
  })

  it.each([
    [0.94, 'Mortar AI Is Sure'],
    [0.9, 'Mortar AI Is Sure'],
    [0.84, 'Mortar AI Is Fairly Sure'],
    [0.7, 'Mortar AI Is Fairly Sure'],
    [0.62, 'Mortar AI Is Not Sure']
  ])('maps %s confidence to words, never a percentage', (confidence, expected) => {
    const line = readLine(confidence)
    expect(line).toContain(expected)
    expect(line).not.toMatch(/Confidence|\d+%/)
  })

  it('keeps the review actions on the line', () => {
    renderPanel()

    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dispute' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })
})

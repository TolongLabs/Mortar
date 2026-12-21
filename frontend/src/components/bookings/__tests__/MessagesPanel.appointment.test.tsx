import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CaseEvent, Extraction, Message } from '@mortar/core'
import { MessagesPanel } from '@/components/bookings/MessagesPanel'
import { reviewEvent } from '@/lib/api'

// A25 (#75 suggestion 25): a Mortar AI SPA appointment proposal is confirmed with its date.
vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  extractMessage: vi.fn(async () => ({})),
  reviewEvent: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))
// The date field opens inline: Radix's popover positioning stalls jsdom (see inlinePopover).
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.setConfig({ testTimeout: 30_000 })

const message = (body: string): Message => ({
  id: 'MSG-9006-3',
  bookingId: 'BK-9006',
  senderRole: 'solicitor',
  senderName: 'Samantha Cheong',
  language: 'en',
  sentAt: '2026-09-17T15:10:00+08:00',
  body,
  origin: 'fixture'
})

const DATED = message(
  'We have scheduled the SPA execution appointment with Mr. Chen Jia Hao for Friday, 25 September 2026 at 2:30 PM at our Petaling Jaya office.'
)
const UNDATED = message('We will revert with the SPA execution appointment slot shortly.')

const EXTRACTION: Extraction = {
  messageId: 'MSG-9006-3',
  event: { value: 'spa_appointment', probabilities: { spa_appointment: 0.95 }, confidence: 0.95 },
  document: { value: 'none', probabilities: { none: 0.95 }, confidence: 0.95 },
  owner: { value: 'legal_admin', probabilities: { legal_admin: 0.9 }, confidence: 0.9 },
  withdrawalRisk: 0.1,
  needsAction: 0.9,
  meta: { source: 'live', stale: false, latencyMs: 420 }
}

const PROPOSAL: CaseEvent = {
  id: 'EV-9006-3',
  bookingId: 'BK-9006',
  applicationId: null,
  track: 'legal',
  kind: 'spa_appointment_set',
  occurredAt: '2026-09-17T15:10:00+08:00',
  recordedAt: '2026-09-18T12:00:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: null,
  status: 'provisional',
  source: 'jev',
  messageId: 'MSG-9006-3',
  document: null,
  note: '95% Probability'
}

function renderPanel(msg: Message) {
  return render(
    <MessagesPanel
      messages={[msg]}
      extractions={new Map([[msg.id, EXTRACTION]])}
      events={[PROPOSAL]}
      applications={[]}
      reviewer="Nurul Aina"
      onChanged={vi.fn(async () => {})}
    />
  )
}

describe('MessagesPanel SPA appointment proposal (A25)', () => {
  beforeEach(() => {
    vi.mocked(reviewEvent).mockReset()
    vi.mocked(reviewEvent).mockResolvedValue({ ...PROPOSAL, status: 'confirmed' })
  })

  it('pre-fills the day the message names and confirms with it', async () => {
    renderPanel(DATED)
    expect(screen.getByRole('button', { name: 'Sent For Signing Date, 25 Sep 2026' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() =>
      expect(reviewEvent).toHaveBeenCalledWith('EV-9006-3', {
        decision: 'confirm',
        reviewer: 'Nurul Aina',
        appointmentOn: '2026-09-25'
      })
    )
  })

  it('shows an empty required date when the message names no day, and Confirm sends nothing', async () => {
    renderPanel(UNDATED)
    expect(screen.getByRole('button', { name: 'Sent For Signing Date, not set' })).toBeTruthy()
    const confirm = screen.getByRole('button', { name: 'Confirm' })
    fireEvent.click(confirm)
    // Give a wrongly sent request time to show up.
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect(reviewEvent).not.toHaveBeenCalled()
  })

  it('needs no date to dismiss or dispute', async () => {
    renderPanel(UNDATED)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    await waitFor(() =>
      expect(reviewEvent).toHaveBeenCalledWith('EV-9006-3', { decision: 'dismiss', reviewer: 'Nurul Aina' })
    )
  })

  it('shows no date field on other proposal kinds', () => {
    const other: CaseEvent = { ...PROPOSAL, kind: 'documents_requested', track: 'loan', document: 'payslip' }
    render(
      <MessagesPanel
        messages={[UNDATED]}
        extractions={
          new Map([[UNDATED.id, { ...EXTRACTION, event: { ...EXTRACTION.event, value: 'documents_requested' } }]])
        }
        events={[other]}
        applications={[]}
        reviewer="Nurul Aina"
        onChanged={vi.fn(async () => {})}
      />
    )
    expect(screen.queryByText(/Sent For Signing Date/)).toBeNull()
    expect(screen.queryByRole('button', { name: /Sent For Signing Date/ })).toBeNull()
  })
})

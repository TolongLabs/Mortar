/** T3 (AC7): a paper kept from earlier shows on the booking page for Confirm or Dismiss. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { CaseEvent, CaseSummary, LoanApplication } from '@mortar/core'
import { CaseTimeline } from '@/components/case-v2/CaseTimeline'
import { readingsToReview } from '@/components/bookings/MessagesPanel'
import { reviewEvent } from '@/lib/api'

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  extractMessage: vi.fn(async () => ({})),
  fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
  reviewEvent: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

const APPLICATIONS: LoanApplication[] = [
  { id: 'APP-9001-1', bookingId: 'BK-9001', bank: 'Apex Bank', banker: 'Kelvin Teo' }
]
const kept = (over: Partial<CaseEvent> = {}): CaseEvent => ({
  id: 'EV-9001-K',
  bookingId: 'BK-9001',
  applicationId: 'APP-9001-1',
  track: 'loan',
  kind: 'loan_approved',
  occurredAt: '2026-09-17T21:05:00+08:00',
  recordedAt: '2026-09-18T12:00:00+08:00',
  reportedBy: 'Nurul Aina',
  verifiedBy: null,
  status: 'provisional',
  source: 'document',
  messageId: null,
  document: null,
  note: 'Read from approval-letter.pdf.',
  ...over
})

function renderTimeline(events: CaseEvent[]) {
  const onChanged = vi.fn(async () => {})
  render(
    <CaseTimeline
      bookingId="BK-9001"
      messages={[]}
      events={events}
      extractions={new Map()}
      review={{
        reviewer: 'Nurul Aina',
        bookingDate: '2026-09-02',
        referenceDate: '2026-09-18',
        applications: APPLICATIONS,
        summary: {} as CaseSummary,
        onChanged
      }}
      reviewRequest={0}
      onHistory={() => {}}
      onPaste={() => {}}
      onRetry={() => {}}
    />
  )
  return onChanged
}

describe('a kept paper waiting for review on the timeline', () => {
  beforeEach(() => vi.mocked(reviewEvent).mockReset())

  it('shows the file name and what it would record, with Confirm and Dismiss', () => {
    renderTimeline([kept()])
    expect(screen.getByText(/approval-letter\.pdf/)).toBeTruthy()
    expect(screen.getByText(/Loan Approved/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Dismiss/ })).toBeTruthy()
  })

  it('also shows a disputed document event', () => {
    renderTimeline([kept({ status: 'disputed' })])
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeTruthy()
  })

  it('Confirm calls reviewEvent with confirm and refreshes', async () => {
    const onChanged = renderTimeline([kept()])
    fireEvent.click(screen.getByRole('button', { name: /^Confirm/ }))
    await waitFor(() =>
      expect(vi.mocked(reviewEvent)).toHaveBeenCalledWith(
        'EV-9001-K',
        expect.objectContaining({ decision: 'confirm', reviewer: 'Nurul Aina' })
      )
    )
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
  })

  it('Dismiss calls reviewEvent with dismiss', async () => {
    renderTimeline([kept()])
    fireEvent.click(screen.getByRole('button', { name: /^Dismiss/ }))
    await waitFor(() =>
      expect(vi.mocked(reviewEvent)).toHaveBeenCalledWith('EV-9001-K', expect.objectContaining({ decision: 'dismiss' }))
    )
  })

  it('has no review row for a confirmed, dismissed or non-document event', () => {
    renderTimeline([
      kept({ id: 'EV-A', status: 'superseded' }),
      kept({ id: 'EV-B', source: 'staff', note: null }),
      kept({ id: 'EV-D', status: 'confirmed' }),
      kept({ id: 'EV-C', source: 'document', messageId: 'MSG-1', status: 'provisional', note: 'Read from other.pdf.' })
    ])
    expect(screen.queryByRole('button', { name: /^Confirm/ })).toBeNull()
  })
})

describe('readingsToReview counts a kept paper', () => {
  it('counts a provisional or disputed document event with no message', () => {
    expect(readingsToReview([], new Map(), [kept()])).toBe(1)
    expect(readingsToReview([], new Map(), [kept({ status: 'disputed' })])).toBe(1)
  })
  it('does not count confirmed, superseded, staff or message-linked events', () => {
    expect(readingsToReview([], new Map(), [kept({ status: 'confirmed' })])).toBe(0)
    expect(readingsToReview([], new Map(), [kept({ status: 'superseded' })])).toBe(0)
    expect(readingsToReview([], new Map(), [kept({ source: 'staff' })])).toBe(0)
    expect(readingsToReview([], new Map(), [kept({ messageId: 'MSG-1' })])).toBe(0)
  })
})

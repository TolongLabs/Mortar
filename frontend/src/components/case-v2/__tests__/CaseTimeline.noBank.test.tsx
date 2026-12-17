/** #583: a loan update whose bank is unclear is proposed for no bank; the message says why and offers Record An Update. Made-up data only. */
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ApplicationStatus, CaseEvent, CaseSummary, Extraction, LoanApplication, Message } from '@mortar/core'
import { CaseTimeline } from '@/components/case-v2/CaseTimeline'
import { EXTRACTION_9001 } from '@/components/bookings/__tests__/snapshotFixture'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchBookingDocuments: vi.fn(async () => ({ documents: [] }))
}))

const APPLICATIONS: LoanApplication[] = [
  { id: 'APP-1', bookingId: 'BK-9002', bank: 'Malayan Trust Bank', banker: 'Faridah Osman' },
  { id: 'APP-2', bookingId: 'BK-9002', bank: 'Crestline Bank', banker: 'Bernard Lim' }
]
const UNCLEAR = 'Mortar AI could not tell which bank this is about.'

function show({
  body = 'The loan is approved.',
  event = 'loan_approved',
  events = [],
  statuses = ['submitted', 'submitted'],
  canRecord = true
}: {
  statuses?: ApplicationStatus[]
  body?: string
  event?: Extraction['event']['value']
  events?: CaseEvent[]
  canRecord?: boolean
} = {}) {
  const message: Message = {
    id: 'MSG-1',
    bookingId: 'BK-9002',
    senderRole: 'banker',
    senderName: 'Loan Desk',
    language: 'en',
    sentAt: '2026-09-17T14:00:00+08:00',
    body,
    origin: 'live'
  }
  const extraction: Extraction = {
    ...EXTRACTION_9001,
    messageId: 'MSG-1',
    event: { value: event, probabilities: { [event]: 0.9 }, confidence: 0.9 },
    document: { value: 'none', probabilities: {}, confidence: 0.9 }
  }
  const onRecord = vi.fn()
  render(
    <CaseTimeline
      bookingId="BK-9002"
      messages={[message]}
      events={events}
      extractions={new Map([['MSG-1', extraction]])}
      review={{
        reviewer: 'Tan Mei Ling',
        bookingDate: '2026-09-02',
        referenceDate: '2026-09-18',
        applications: APPLICATIONS,
        summary: {
          bookingId: 'BK-9002',
          applications: APPLICATIONS.map(({ id, bank }, i) => ({ id, bank, status: statuses[i] }))
        } as CaseSummary,
        onChanged: async () => {}
      }}
      reviewRequest={0}
      onHistory={() => {}}
      onRecord={canRecord ? onRecord : undefined}
      onPaste={() => {}}
      onRetry={() => {}}
    />
  )
  return onRecord
}
const record = () => screen.queryByRole('button', { name: 'Record An Update' })

const proposal = {
  id: 'EV-1',
  bookingId: 'BK-9002',
  applicationId: 'APP-2',
  track: 'loan',
  kind: 'loan_approved',
  occurredAt: '2026-09-17T14:00:00+08:00',
  recordedAt: '2026-09-17T14:00:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: null,
  status: 'provisional',
  source: 'jev',
  messageId: 'MSG-1',
  document: null,
  note: null
} as CaseEvent

it('says the bank is unclear and opens Record An Update', () => {
  const onRecord = show()
  expect(screen.queryByText(UNCLEAR)).not.toBeNull()
  fireEvent.click(record()!)
  expect(onRecord).toHaveBeenCalledExactlyOnceWith('MSG-1')
})

it('names a bank that is no longer deciding', () => {
  show({ body: 'Malayan Trust Bank has approved the loan.', statuses: ['rejected', 'submitted'] })
  expect(screen.queryByText('Malayan Trust Bank is no longer deciding this loan.')).not.toBeNull()
  expect(record()).not.toBeNull()
})

it('stays quiet when the update was proposed, is not about a loan, or the booking takes no updates', () => {
  // The story's own update, of another kind, is already on record for this message.
  const recorded = { ...proposal, kind: 'loan_submitted', status: 'confirmed', source: 'story' } as CaseEvent
  for (const over of [
    { events: [proposal] },
    { events: [recorded] },
    // Recorded by hand from this message, for the bank a person picked.
    { events: [{ ...proposal, status: 'confirmed', source: 'staff' } as CaseEvent] },
    { event: 'buyer_hesitant' as const },
    { canRecord: false }
  ]) {
    document.body.innerHTML = ''
    show(over)
    expect(screen.queryByText(/could not tell which bank|no longer deciding/)).toBeNull()
    expect(record()).toBeNull()
  }
})

it('never says a bank stopped deciding while it still is', () => {
  show({ body: 'Crestline Bank has approved the loan.' })
  expect(screen.queryByText(/no longer deciding/)).toBeNull()
})

it('still explains itself once a new bank makes an earlier proposal unclear', () => {
  show({ events: [{ ...proposal, status: 'superseded' }] })
  expect(screen.queryByText(UNCLEAR)).not.toBeNull()
  expect(record()).not.toBeNull()
})

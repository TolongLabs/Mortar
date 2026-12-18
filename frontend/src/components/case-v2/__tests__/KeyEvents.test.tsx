/** #641: the Key Events timeline. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CaseEvent, CaseSummary, EventKind, Extraction, LoanApplication, Message } from '@mortar/core'
import { CaseTimeline } from '@/components/case-v2/CaseTimeline'
import { EXTRACTION_9001 } from '@/components/bookings/__tests__/snapshotFixture'
import { fetchBookingDocuments } from '@/lib/api'

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
  extractMessage: vi.fn(async () => ({})),
  reviewEvent: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

const APPLICATIONS: LoanApplication[] = [
  { id: 'APP-1', bookingId: 'BK-9001', bank: 'Apex Bank', banker: 'Kelvin Teo' },
  { id: 'APP-2', bookingId: 'BK-9001', bank: 'Crestline Bank', banker: 'Siti Rahman' }
]

let n = 0
function ev(kind: EventKind, at: string, over: Partial<CaseEvent> = {}): CaseEvent {
  n += 1
  return {
    id: `EV-${n}`,
    bookingId: 'BK-9001',
    applicationId: null,
    track: 'loan',
    kind,
    occurredAt: at,
    recordedAt: at,
    reportedBy: 'Nurul Aina',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...over
  }
}

const message = (id: string, body: string): Message => ({
  id,
  bookingId: 'BK-9001',
  senderRole: 'banker',
  senderName: 'Loan Desk',
  language: 'en',
  sentAt: '2026-09-10T10:00:00+08:00',
  body,
  origin: 'live'
})
const noUpdate = (messageId: string): Extraction => ({
  ...EXTRACTION_9001,
  messageId,
  event: { value: 'no_update', probabilities: { no_update: 0.95 }, confidence: 0.95 }
})

function show(events: CaseEvent[], messages: Message[] = [], extractions = new Map<string, Extraction>()) {
  const onHistory = vi.fn()
  render(
    <CaseTimeline
      bookingId="BK-9001"
      messages={messages}
      events={events}
      extractions={extractions}
      review={{
        reviewer: 'Nurul Aina',
        bookingDate: '2026-09-02',
        referenceDate: '2026-09-18',
        applications: APPLICATIONS,
        summary: { bookingId: 'BK-9001', applications: [] } as unknown as CaseSummary,
        onChanged: async () => {}
      }}
      reviewRequest={0}
      onHistory={onHistory}
      onPaste={() => {}}
      onRetry={() => {}}
    />
  )
  return { onHistory }
}
const list = () => screen.getByRole('list', { name: 'Key Events' })
const rows = () => [...list().children] as HTMLElement[]
const titles = () => rows().map((li) => li.querySelector('strong')?.textContent)

beforeEach(() => {
  vi.mocked(fetchBookingDocuments).mockReset()
  vi.mocked(fetchBookingDocuments).mockResolvedValue({ documents: [] })
})

describe('Key Events (#641)', () => {
  it('is a Key Events card with a key, and no plain Timeline list', () => {
    show([ev('booked', '2026-09-02T09:00:00+08:00')])
    expect(screen.getByRole('heading', { name: 'Key Events' })).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Timeline' })).toBeNull()
    expect(screen.getByRole('list', { name: 'Key' })).toBeTruthy()
  })

  it('AC1: messages, suggestions and no-update lines are not listed', () => {
    const messages = [
      message('MSG-A', 'Please send the latest payslip, thank you.'),
      message('MSG-B', 'Just checking in.')
    ]
    show([ev('booked', '2026-09-02T09:00:00+08:00')], messages, new Map([['MSG-A', noUpdate('MSG-A')]]))
    expect(screen.queryByText(/Please send the latest payslip/)).toBeNull()
    expect(screen.queryByText(/Just checking in/)).toBeNull()
    expect(screen.queryByText('No Case Update In This Message.')).toBeNull()
    expect(screen.queryByText('Mortar AI Has Not Checked This Message Yet.')).toBeNull()
    expect(titles()).toEqual(['Booked'])
  })

  it('lists only confirmed key events, each with its title and a tone word, newest first', () => {
    show([
      ev('booked', '2026-09-02T09:00:00+08:00'),
      ev('documents_received', '2026-09-05T10:00:00+08:00', { document: 'payslip' }),
      ev('loan_submitted', '2026-09-06T10:00:00+08:00', { applicationId: 'APP-1' }),
      ev('loan_rejected', '2026-09-08T10:00:00+08:00', { applicationId: 'APP-2' }),
      ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-1' }),
      ev('spa_appointment_set', '2026-09-12T10:00:00+08:00', { track: 'legal' }),
      ev('spa_signed', '2026-09-16T10:00:00+08:00', { track: 'legal' }),
      ev('cancelled', '2026-09-17T10:00:00+08:00', { track: 'sales' }),
      // not key events, or not confirmed
      ev('buyer_contacted', '2026-09-11T10:00:00+08:00', { track: 'sales' }),
      ev('documents_requested', '2026-09-04T10:00:00+08:00'),
      ev('passed_to', '2026-09-13T10:00:00+08:00', { track: 'sales' }),
      ev('loan_approved', '2026-09-14T10:00:00+08:00', { applicationId: 'APP-2', status: 'provisional', source: 'jev' })
    ])
    expect(titles()).toEqual([
      'Case Closed',
      'SPA Signed',
      'SPA Appointment Set',
      'Loan Approved',
      'Loan Rejected',
      'Loan Application Sent To Bank',
      'Documents Received',
      'Booked'
    ])
    // A tone always carries a word (decision 0022): each of the 8 kinds has its own word, as screen-reader text on the
    // row and as the label in the key. The date is not a word.
    const WORD: Record<string, string> = {
      'Case Closed': 'Closed',
      'SPA Signed': 'SPA Signed',
      'SPA Appointment Set': 'SPA Appointment',
      'Loan Approved': 'Approved',
      'Loan Rejected': 'Rejected',
      'Loan Application Sent To Bank': 'Sent To Bank',
      'Documents Received': 'Papers',
      Booked: 'Booked'
    }
    expect(Object.keys(WORD)).toHaveLength(8)
    for (const li of rows()) {
      const title = li.querySelector('strong')!.textContent!
      expect(li.querySelector(':scope > div .sr-only, .sr-only')?.textContent).toBe(WORD[title])
    }
    const key = within(screen.getByRole('list', { name: 'Key' }))
    for (const word of Object.values(WORD)) expect(key.getByText(word)).toBeTruthy()
  })

  it('shows several approvals as several rows', () => {
    show([
      ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-1' }),
      ev('loan_approved', '2026-09-10T10:00:00+08:00', { applicationId: 'APP-2' })
    ])
    expect(titles()).toEqual(['Loan Approved', 'Loan Approved'])
  })

  it('a case with only Booked shows one row', () => {
    show([ev('booked', '2026-09-02T09:00:00+08:00')])
    expect(rows()).toHaveLength(1)
  })

  it('the key lists only the kinds this case has', () => {
    show([
      ev('booked', '2026-09-02T09:00:00+08:00'),
      ev('loan_submitted', '2026-09-06T10:00:00+08:00', { applicationId: 'APP-1' })
    ])
    const key = screen.getByRole('list', { name: 'Key' })
    expect(
      within(key)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    ).toEqual(['Booked', 'Sent To Bank'])
  })

  it('Documents Received folds open to which papers and when', () => {
    show([
      ev('documents_received', '2026-09-05T10:00:00+08:00', { document: 'payslip' }),
      ev('documents_received', '2026-09-05T10:01:00+08:00', { document: 'ic_copy' })
    ])
    const row = rows()[0]
    const fold = row.querySelector('details') as HTMLDetailsElement
    expect(fold.open).toBe(false)
    fireEvent.click(fold.querySelector('summary')!)
    expect(fold.open).toBe(true)
    expect(within(fold).getByText('Payslip')).toBeTruthy()
    expect(within(fold).getByText('IC Copy')).toBeTruthy()
    expect(fold.textContent).toMatch(/5 Sep 2026/)
  })

  it('Loan Approved folds open to the bank', () => {
    show([ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-2' })])
    const fold = rows()[0].querySelector('details') as HTMLDetailsElement
    fireEvent.click(fold.querySelector('summary')!)
    expect(fold.open).toBe(true)
    expect(within(fold).getAllByText('Crestline Bank').length).toBeGreaterThan(0)
  })

  it('AC3: View Document opens the offer letter linked to the approval, and is absent without one', async () => {
    const approved = ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-1' })
    vi.mocked(fetchBookingDocuments).mockResolvedValue({
      documents: [
        {
          id: 'DOC-1',
          fileName: 'offer.pdf',
          mime: 'application/pdf',
          size: 1,
          docType: 'letter_of_offer',
          uploadedBy: 'Nurul Aina',
          uploadedAt: '2026-09-09T10:00:00+08:00',
          outcome: 'linked',
          eventId: approved.id,
          undoUntil: null,
          undoneAt: null,
          canOpen: true
        }
      ]
    })
    show([approved])
    const link = await screen.findByRole('link', { name: 'View Document' })
    expect(link.getAttribute('href')).toBe('/api/documents/DOC-1/file')
  })

  it('a paper with no file shows no View Document link, and a document that cannot be opened is not linked', async () => {
    const approved = ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-1' })
    vi.mocked(fetchBookingDocuments).mockResolvedValue({
      documents: [
        {
          id: 'DOC-2',
          fileName: 'x.pdf',
          mime: 'application/pdf',
          size: 1,
          docType: null,
          uploadedBy: 'x',
          uploadedAt: '2026-09-09T10:00:00+08:00',
          outcome: 'linked',
          eventId: approved.id,
          undoUntil: null,
          undoneAt: null,
          canOpen: false
        }
      ]
    })
    show([approved])
    await waitFor(() => expect(fetchBookingDocuments).toHaveBeenCalledWith('BK-9001'))
    expect(screen.queryByRole('link', { name: 'View Document' })).toBeNull()
  })

  it('survives a failed document read: the event still shows', async () => {
    vi.mocked(fetchBookingDocuments).mockRejectedValue(new Error('down'))
    show([ev('loan_approved', '2026-09-09T10:00:00+08:00', { applicationId: 'APP-1' })])
    await waitFor(() => expect(fetchBookingDocuments).toHaveBeenCalled())
    expect(titles()).toEqual(['Loan Approved'])
  })

  it('AC4: one quiet See All Messages And Updates button reaches the full history', () => {
    const { onHistory } = show([ev('booked', '2026-09-02T09:00:00+08:00')], [message('MSG-A', 'Hello.')])
    fireEvent.click(screen.getByRole('button', { name: 'See All Messages And Updates' }))
    expect(onHistory).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'View History' })).toBeNull()
  })

  it('a reading or kept paper that still waits for a person stays reachable (Needs Your Check)', () => {
    const kept = ev('loan_approved', '2026-09-17T21:05:00+08:00', {
      applicationId: 'APP-1',
      status: 'provisional',
      source: 'document',
      note: 'Read from approval-letter.pdf.'
    })
    show([kept])
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Dismiss/ })).toBeTruthy()
    // ...but it is not yet a key event.
    expect(screen.queryByRole('list', { name: 'Key Events' })).toBeNull()
  })
})

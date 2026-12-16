/** #583: a loan update is proposed only for the bank the message is about. Made-up data only. */
import { describe, expect, test } from 'vitest'
import { proposalFromExtraction } from './jev'
import type { ApplicationStatus, CaseSummary, ExtractedEvent, Extraction, LoanApplication, Message } from './types'

const BANKS = [
  { id: 'APP-1', bank: 'Malayan Trust Bank', banker: 'Faridah Osman' },
  { id: 'APP-2', bank: 'Crestline Bank', banker: 'Bernard Lim' }
]
/** What is proposed on a booking whose banks stand at `statuses`, in the order above. */
const propose = (
  statuses: ApplicationStatus[],
  over: Partial<Message>,
  event: ExtractedEvent = 'loan_approved',
  document = 'none'
) => {
  const applications: LoanApplication[] = BANKS.slice(0, statuses.length).map((b) => ({ ...b, bookingId: 'BK-9002' }))
  const summary = {
    bookingId: 'BK-9002',
    applications: applications.map((a, i) => ({ id: a.id, bank: a.bank, status: statuses[i] }))
  } as CaseSummary
  const message: Message = {
    id: 'MSG-1',
    bookingId: 'BK-9002',
    senderRole: 'banker',
    senderName: 'Loan Desk',
    language: 'en',
    sentAt: '2026-09-17T14:00:00+08:00',
    body: 'The loan is approved.',
    origin: 'fixture',
    ...over
  }
  const extraction = {
    messageId: 'MSG-1',
    event: { value: event, probabilities: { [event]: 0.9 }, confidence: 0.9 },
    document: { value: document, probabilities: {}, confidence: 0.9 }
  } as unknown as Extraction
  return proposalFromExtraction(extraction, message, summary, applications)
}
const deciding: ApplicationStatus[] = ['submitted', 'submitted']
/** One bank could still take an update, so a guess would land on it. */
const oneLeft: ApplicationStatus[] = ['rejected', 'submitted']

describe('two banks still deciding', () => {
  test.each([
    ['Malayan Trust Bank has approved the loan.', 'APP-1'],
    ['Crestline Bank has approved the loan.', 'APP-2'],
    ['Good news from MALAYAN TRUST: approved.', 'APP-1']
  ])('the bank the message names: %s', (body, id) => {
    expect(propose(deciding, { body })?.applicationId).toBe(id)
  })
  test.each([
    ['Faridah Osman', 'APP-1'],
    ['bernard  lim', 'APP-2']
  ])('no bank named, so the banker who sent it: %s', (senderName, id) => {
    expect(propose(deciding, { senderName })?.applicationId).toBe(id)
  })
  test('the name and the sender disagree: nothing', () => {
    expect(propose(deciding, { senderName: 'Faridah Osman', body: 'Crestline Bank has approved it.' })).toBeNull()
  })
  test('both banks named: nothing', () => {
    const body = 'Malayan Trust Bank and Crestline Bank have replied.'
    for (const statuses of [deciding, oneLeft]) expect(propose(statuses, { body })).toBeNull()
  })
  test('no bank named and an unknown sender: nothing', () => {
    expect(propose(deciding, {})).toBeNull()
  })
  test('a bank that is not on the booking: nothing', () => {
    const body = 'Nusantara Bank has approved the loan.'
    for (const statuses of [deciding, oneLeft]) expect(propose(statuses, { body })).toBeNull()
  })
  test('an update off the loan track needs no bank', () => {
    expect(propose(deciding, {}, 'buyer_hesitant')).toMatchObject({ kind: 'buyer_hesitant', applicationId: null })
  })
})

describe('a bank that already decided', () => {
  test.each([{ body: 'Malayan Trust Bank has approved the loan.' }, { senderName: 'Faridah Osman' }])(
    'its update never moves to the bank still deciding: %o',
    (over) => {
      expect(propose(oneLeft, over)).toBeNull()
    }
  )
  test('a document receipt still reaches the bank that approved, even while another decides', () => {
    const body = 'Malayan Trust Bank received the payslip.'
    expect(propose(['approved', 'submitted'], { body }, 'documents_received', 'payslip')?.applicationId).toBe('APP-1')
  })
  test('a document receipt that names no bank reaches the only bank, which approved', () => {
    expect(propose(['approved'], {}, 'documents_received', 'payslip')?.applicationId).toBe('APP-1')
  })
})

test('one bank on the booking and none named: that bank, as today', () => {
  expect(propose(['submitted'], {})?.applicationId).toBe('APP-1')
})

test('with one bank left deciding, a message that gives no clue goes to that bank', () => {
  expect(propose(oneLeft, {})?.applicationId).toBe('APP-2')
})

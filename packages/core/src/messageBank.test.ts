/** #583: a loan update is proposed only for the bank the message is about. Made-up data only. */
import { describe, expect, test } from 'vitest'
import { proposalFromExtraction } from './jev'
import { bankOfMessage, noBankReason } from './messageBank'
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

describe('no bank can take the update (#614)', () => {
  test.each(['loan_approved', 'loan_rejected', 'valuation_shortfall'] as const)('%s is not proposed', (event) => {
    for (const statuses of [[], ['withdrawn'], ['withdrawn', 'withdrawn'], ['rejected', 'approved']])
      expect(propose(statuses as ApplicationStatus[], {}, event)).toBeNull()
  })
  test('a document or an update off the loan track still is', () => {
    expect(propose(['withdrawn'], {}, 'documents_received', 'payslip')).toMatchObject({ applicationId: null })
    expect(propose(['withdrawn'], {}, 'buyer_hesitant')).toMatchObject({ kind: 'buyer_hesitant' })
  })
  test('the reason says no bank is deciding, not that the bank is unclear', () => {
    const message = { body: 'The loan is approved.', senderName: 'Loan Desk', senderRole: 'banker' as const }
    const applications = BANKS.map((b) => ({ ...b, bookingId: 'BK-9002' }))
    const reason = (statuses: ApplicationStatus[], event: ExtractedEvent = 'loan_approved') =>
      noBankReason(
        message,
        applications,
        {
          applications: BANKS.map(({ id, bank }, i) => ({ id, bank, status: statuses[i] }))
        } as CaseSummary,
        event
      )
    const unclear = reason(deciding)
    expect(reason(['withdrawn', 'withdrawn'])).not.toBe(unclear)
    // A document could be for either bank that approved, so there the bank is what is unclear.
    expect(propose(['approved', 'approved'], {}, 'documents_received', 'payslip')).toBeNull()
    expect(reason(['approved', 'approved'], 'documents_received')).toBe(unclear)
  })
})

test('with one bank left deciding, a message that gives no clue goes to that bank', () => {
  expect(propose(oneLeft, {})?.applicationId).toBe('APP-2')
})

describe('a wording that could point at the wrong bank', () => {
  const on = (names: string[], body: string, over: Partial<Message> = {}) =>
    bankOfMessage(
      { body, senderName: 'Test Buyer', senderRole: 'buyer', ...over },
      names.map((bank, i) => ({ id: `A-${i}`, bookingId: 'BK-9002', bank, banker: `Banker ${i}` }))
    )
  test.each([
    [['Public Bank', 'RHB'], 'Loan approved before the public holiday.', 'none'],
    [['Maybank', 'CIMB'], 'Yang luluskan pinjaman saya bukan Maybank.', 'unclear'],
    [['Maybank', 'CIMB'], 'The approval is not from CIMB.', 'unclear'],
    [['Apex Bank', 'RHB'], 'Crestline dah approve, Apex belum reply.', 'unclear'],
    [['Apex Bank', 'RHB'], 'Bumi Bank dah luluskan pinjaman saya.', 'unclear'],
    [['Maybank', 'CIMB'], 'Maybank belum reply, bank satu lagi dah approve.', 'unclear'],
    [['Maybank', 'CIMB'], "It wasn't Maybank that approved the loan.", 'unclear'],
    [['Maybank', 'CIMB'], 'I sent my Maybank statements to the other bank.', 'unclear'],
    [['Alliance Bank', 'RHB'], 'Alliance dah reject loan saya.', 'unclear'],
    [['Alliance Bank', 'RHB'], 'ALLIANCE dah reject loan saya.', 'unclear'],
    [['Alliance Bank', 'RHB'], 'alliance dah reject loan saya.', 'unclear'],
    [['Public Bank', 'RHB'], 'public dah approve.', 'unclear'],
    [['Bank Islam', 'RHB'], 'Islam dah reject loan saya.', 'unclear'],
    [['Apex Bank', 'RHB'], 'HongLeongBank dah reject loan saya.', 'unclear'],
    [['Hong Leong Bank', 'RHB'], 'HLB dah reject loan saya.', 'unclear'],
    [['Public Bank', 'RHB'], 'PBB dah reject loan saya.', 'unclear'],
    [['Apex Bank', 'RHB'], 'BankIslam dah reject loan saya.', 'unclear'],
    [['Apex Bank'], 'Bank of China has approved my loan.', 'unclear'],
    [['Apex Bank', 'RHB'], 'Latest Bank Statement attached.', 'none'],
    [['Apex Bank', 'RHB'], 'The Bank has approved the loan.', 'none'],
    [['Public Bank Berhad', 'RHB'], 'Loan approved before the public holiday.', 'none']
  ])('%j: %s is %s', (names, body, kind) => {
    expect(on(names, body).kind).toBe(kind)
  })
  test.each([
    [['Public Bank', 'RHB'], 'Public Bank has approved the loan.', 'Public Bank'],
    [['CIMB Bank', 'RHB'], 'CIMB Bank received the payslip.', 'CIMB Bank'],
    [['Apex Bank', 'RHB'], 'Apex dah approve.', 'Apex Bank'],
    [['Bank Islam', 'RHB'], 'BankIslam dah reject loan saya.', 'Bank Islam'],
    [['Public Bank', 'RHB'], 'PublicBank dah approve.', 'Public Bank'],
    [['MBSB Bank Berhad', 'RHB'], 'MBSB dah reject loan saya.', 'MBSB Bank Berhad'],
    [['Hong Leong', 'CIMB'], 'HongLeongBank dah reject loan saya.', 'Hong Leong'],
    [['RHB', 'CIMB'], 'RHBBank dah reject loan saya.', 'RHB'],
    [['MBSB Bank Bhd', 'CIMB'], 'MBSB dah reject loan saya.', 'MBSB Bank Bhd'],
    [['MBSB Bank Bhd.', 'CIMB'], 'mbsb dah reject loan saya.', 'MBSB Bank Bhd.'],
    [['HSBC Bank Malaysia Berhad', 'CIMB'], 'HSBC dah reject loan saya.', 'HSBC Bank Malaysia Berhad'],
    [['OCBC Bank (M) Bhd', 'CIMB'], 'OCBC dah reject loan saya.', 'OCBC Bank (M) Bhd'],
    [['Public Bank Berhad', 'RHB'], 'Public Bank has approved the loan.', 'Public Bank Berhad']
  ])('%j: %s is %s', (names, body, bank) => {
    expect(on(names, body)).toEqual({ kind: 'bank', bank })
  })
  test('a bank sent the case twice, spelled two ways, still knows its first banker', () => {
    const about = on(['Apex Bank', 'Crestline Bank', 'APEX BANK'], 'We have approved it.', {
      senderRole: 'banker',
      senderName: 'Banker 0'
    })
    expect(about.kind === 'bank' && about.bank.toLowerCase()).toBe('apex bank')
  })
})

test('the only bank, named, has already decided: nothing', () => {
  expect(propose(['rejected'], { body: 'Malayan Trust Bank rejected my loan.' }, 'loan_rejected')).toBeNull()
})

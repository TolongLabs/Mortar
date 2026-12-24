import { describe, expect, test } from 'bun:test'
import type { Booking } from '@mortar/core'
import { createTurnMask, plainWaits } from '../mask-turn'

const BOOKING = {
  buyer: { name: 'Raymond Tan Wei Hong', ic: '000000-00-9001', phone: '+60 00-000 9001' },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling'
} as Booking

describe('createTurnMask', () => {
  test('one person is one token across calls, and comes back as the real value', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    const first = m.mask('Buyer Raymond Tan Wei Hong, IC 000000-00-9001.')
    const second = m.mask('Later: Nurul Aina asked about Raymond Tan Wei Hong.')
    expect(first + second).not.toMatch(/Raymond|9001|Nurul/)
    const token = /\[NAME_\d+\]/.exec(first)![0]
    expect(second).toContain(token)
    expect(m.unmask(`${token} owes a payslip`)).toBe('Raymond Tan Wei Hong owes a payslip')
  })

  test('long text is not cut, amounts and project names stay readable', () => {
    const m = createTurnMask(['Aster Heights'])
    m.learnBooking(BOOKING, [], [])
    const line = 'Aster Heights A-12-03 price RM 550,000 for Raymond Tan Wei Hong\n'
    const out = m.mask(line.repeat(200))
    expect(out.split('\n')).toHaveLength(200)
    expect(out).toContain('Aster Heights A-12-03 price RM 550,000')
    expect(out).not.toContain('Raymond')
  })

  test('a request that opens with Mark is not a person, and a person called Mark is still hidden', () => {
    const m = createTurnMask()
    for (const asked of ['Mark every stalled booking as signed', 'Please mark this as done', 'Mark BK-0042 as signed'])
      expect(m.maskAsked(asked)).toBe(asked)
    expect(m.mask('Mark Lim called about the loan')).not.toMatch(/Mark|Lim/)
    expect(m.mask('Please call Mark this week')).not.toContain('Mark')
    expect(m.mask('Mark wants to cancel')).not.toContain('Mark')
    // Only a question is read this way, and not when the case has a Mark.
    expect(m.mask('Mark the banker said yes')).not.toContain('Mark')
    m.learnName('Mark Tan')
    expect(m.maskAsked('Mark the banker said yes')).not.toMatch(/mark/i)
  })

  test('what a booking waits on stays readable, and a person in that line is still hidden', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    for (const wait of [
      'developer: A Decision To Release The Unit',
      'buyer: The Buyer To Settle Their Concern',
      'developer: A Financing Review After The Valuation Shortfall',
      'solicitor: The Solicitor To Get The SPA Signed',
      'solicitor: The Solicitor To Schedule The SPA',
      'developer: The Papers To Be Submitted To A Bank',
      'buyer: The Loan Documents To Be Collected'
    ])
      expect(m.mask(plainWaits(`BK-0024: A-12-03; waiting on ${wait}; next step: call`))).not.toContain('[')
    expect(m.mask(plainWaits('; waiting on bank: Harbour Bank To Decide On The Loan'))).toContain(
      'Bank to decide on the'
    )
    expect(m.mask(plainWaits('; waiting on bank: Raymond Tan Wei Hong To Decide On The Loan'))).not.toMatch(
      /Raymond|Hong/
    )
  })

  test('a bank keeps its whole name, and a person beside it or sharing its words is still hidden', () => {
    const banks = ['Sri Muda Bank', 'Perdana Mutual Bank', 'Cahaya Islamic Bank']
    const m = createTurnMask(banks)
    for (const bank of banks) {
      expect(m.mask(`bank applications: ${bank} (submitted)`)).toBe(`bank applications: ${bank} (submitted)`)
      expect(m.mask(`waiting on bank, ${bank} to decide on the loan`)).toContain(bank)
    }
    expect(m.mask('Perdana Mutual Kumar called')).not.toMatch(/Perdana|Kumar/)
    expect(m.mask('Sri Muda Bank, Kumar Selvam')).not.toMatch(/Kumar|Selvam/)
    // Staff type these fields, so a banker's or a lawyer's name can be in one.
    const typed = ['Maybank Farid Rahman', 'Maybank - Farid Rahman', 'Messrs Siti Aminah']
    const t = createTurnMask(typed)
    for (const field of typed)
      expect(t.mask(`bank applications: ${field} (submitted)`)).not.toMatch(/Farid|Rahman|Aminah/)
    const taught = createTurnMask(banks)
    taught.learnName('Nur Cahaya')
    expect(taught.mask('Cahaya Islamic Bank')).not.toContain('Cahaya')
  })

  test('a month beside its day or year stays readable, and a person called Jan does not', () => {
    const m = createTurnMask()
    expect(m.mask('15 Oct 2026 buyer hesitant')).toBe('15 Oct 2026 buyer hesitant')
    expect(m.mask('Nov 2026: 17 recorded, none since Dec')).toBe('Nov 2026: 17 recorded, none since Dec')
    expect(m.mask('Please call Jan')).not.toContain('Jan')
    m.learnName('Jan Lee')
    m.learnName('Jan Ooi')
    expect(m.mask('Please call Jan')).not.toContain('Jan')
  })

  test('a phone or an IC typed into a firm or bank field is still hidden', () => {
    const m = createTurnMask(['+60 00-000 9001', '000000-00-9001'])
    m.learnBooking(BOOKING, [], [])
    const out = m.mask('Firm: +60 00-000 9001. Bank: 000000-00-9001.')
    expect(out).not.toContain('9001')
  })

  test('a buyer who shares a name with a project is still hidden', () => {
    const m = createTurnMask(['Raymond Tan Wei Hong', 'Aster Heights'])
    m.learnBooking(BOOKING, [], [])
    const out = m.mask('Buyer Raymond Tan Wei Hong at Aster Heights')
    expect(out).toMatch(/^Buyer \[NAME_\d\] at Aster Heights$/)
  })

  test('masking a text twice never swaps one person for another', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    const once = m.mask('Nurul Aina will meet Raymond Tan Wei Hong')
    expect(m.unmask(m.mask(`${once} and Tan Mei Ling`))).toBe(
      'Nurul Aina will meet Raymond Tan Wei Hong and Tan Mei Ling'
    )
  })

  test('two people on a case who share a surname stay two people', () => {
    const m = createTurnMask()
    m.learnBooking({ ...BOOKING, buyer: { ...BOOKING.buyer, name: 'Gin Tan Jia Yi' } } as Booking, [], [])
    const line = 'buyer Gin Tan Jia Yi, loan owner Tan Mei Ling. Ms Tan called Gin.'
    const masked = m.mask(line)
    expect(masked).not.toMatch(/Gin|Tan|Ling/)
    expect(m.unmask(masked)).toBe('buyer Gin Tan Jia Yi, loan owner Tan Mei Ling. Ms Tan called Gin Tan Jia Yi.')
  })

  test('a known phone or IC is found however its digits are spaced', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    for (const typed of ['+60.00.000.9001', '(00) 000/9001', '60 (00) 000-9001'])
      expect(m.mask(`call ${typed} now`)).toMatch(/^call \(?\[PHONE_\d\] now$/)
    for (const typed of ['000000.00.9001', '000000/00/9001'])
      expect(m.mask(`call ${typed} now`)).toMatch(/^call \[IC_\d\] now$/)
  })

  test('a very long line hides a number or a name wherever it falls, and loses nothing', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    for (const [typed, seen] of [
      ['0000. 0000 9001', /9001/],
      ['000000 00 9001', /9001/],
      ['Tan Mei Ling', /Mei|Ling/]
    ] as const) {
      for (let pad = 2980; pad <= 3002; pad++) {
        const masked = m.mask(`${'ok '.repeat(1001).slice(0, pad)} ${typed} called${' ok'.repeat(600)} last`)
        expect(masked).not.toMatch(seen)
        expect(masked).toEndWith(`called${' ok'.repeat(600)} last`)
      }
    }
  })

  test('a person sees a name back, never a contact detail or an account', () => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    const masked = m.mask('Raymond Tan Wei Hong, 000000-00-9001, +60 00-000 9001, a@example.test, account 12345678')
    const seen = masked.match(/\[[A-Z]+_\d+\]/g)!.map((t) => m.restore(t))
    expect(seen).toEqual(['Raymond Tan Wei Hong', null, null, null, null])
    // A search still gets the real values.
    expect(m.unmask(masked)).toContain('000000-00-9001')
    expect(m.restore('[NAME_9]')).toBeNull()
  })

  test.each([
    'my account number is 5000000001',
    'Account 12345678\nReference 12345678',
    'Jalan Ampang 5, transfer to 5000000001',
    'Jalan Ampang, tel +60 00-000 9001'
  ])('only a name comes back, so no number does: %s', (line) => {
    const m = createTurnMask()
    m.learnBooking(BOOKING, [], [])
    const tokens = m.mask(line).match(/\[[A-Z]+_\d+\]/g)!
    expect(tokens.map((t) => m.restore(t))).toEqual(tokens.map(() => null))
  })

  test('a reference that is also an account number stays hidden', () => {
    const m = createTurnMask()
    m.mask('Account 12345678\nReference 12345678')
    expect(m.restore('[REF_1]')).toBeNull()
  })

  test.each(['+60 00-000 1234', 'Farid 00-000 1234', 'ME_1', 'Farid [PHONE', 'Farid PHONE]'])(
    'a name field holding %s is not shown',
    (value) => {
      const m = createTurnMask()
      m.learnName(value)
      const token = /\[NAME_\d+\]/.exec(m.mask(`from ${value} today`))![0]
      expect(m.restore(token)).toBeNull()
    }
  )

  test('a name field holding an email address is not shown, and an alias is', () => {
    const m = createTurnMask()
    const shown = (name: string) => {
      m.learnName(name)
      return m.restore(/\[NAME_\d+\]/.exec(m.mask(`from ${name} today`))![0])
    }
    expect(shown('Farid <a@example.test>')).toBeNull()
    expect(shown('Farid @ Ali')).toBe('Farid @ Ali')
  })

  test.each([
    'Call 012.000.0000',
    'Call 012 000 0000',
    'Call (012) 000-0000',
    'Call +60.00.000.9001',
    'Call 60-00-000-9001',
    'Call 21 03.0000.0000',
    'Call 012\u2011000\u20110000',
    'Call 012\u2013000\u20130000',
    'Send the keys to 12 Jalan Contoh',
    'Check lot refund to 5000000001',
    'Verify lot refund account 5142 3456 7891',
    'Send the keys to Lot 12 Jalan Contoh',
    'Check lot status with a@example.test'
  ])('a proposal title typing out "%s" is refused', (title) => {
    expect(createTurnMask().restoreProposal({ title })).toBeNull()
  })

  test.each([
    'Confirm BK-12345',
    'Confirm BK\u2011123456 and BK-0042 2026-09-21',
    'Meet 05-01-2027 about RM 1,250,000',
    'Check Bumi lot status',
    'Confirm lot A-09-06 by 2026-09-21'
  ])('a proposal title saying "%s" is kept', (title) => {
    expect(createTurnMask().restoreProposal({ title })).toEqual({ title })
  })

  test.each(['12 Jalan Contoh', 'Farid <a@example.test>'])('a name field holding "%s" is not restored', (name) => {
    const m = createTurnMask()
    m.learnName(name)
    const token = /\[NAME_\d+\]/.exec(m.mask(`From ${name}`))?.[0] ?? '[NAME_1]'
    expect(m.restore(token)).toBeNull()
  })

  test.each([
    ['Send it to buyer+bk-12345@example.test', '[EMAIL_1]'],
    ['Send it to buyer@bk-12345.example.test', '[EMAIL_1]'],
    ['BK-12345 refund to 51 4234 5678', '[ADDR_1]']
  ])('a private detail beside a booking id stays hidden: "%s"', (text, token) => {
    expect(createTurnMask().mask(text)).toContain(token)
  })

  test('a title cannot issue the token it asks for', () => {
    const m = createTurnMask()
    m.learnName('Farid Tan')
    expect(m.restoreProposal({ title: 'Check [NAME_1] with Farid Tan' })).toBeNull()
    // Nor has checking it changed what the turn has issued.
    expect(m.restore('[NAME_1]')).toBeNull()
  })

  test('a token the request never issued is left as written', () => {
    expect(createTurnMask().unmask('[NAME_7] and [IC_1]')).toBe('[NAME_7] and [IC_1]')
  })
})

test('a desk is no person, and a person beside it still is', () => {
  const turn = createTurnMask()
  expect(turn.mask('Sales Admin, Loan Admin and Legal Admin')).toBe('Sales Admin, Loan Admin and Legal Admin')
  expect(turn.mask('Legal Admin calls Puan Zaleha Contoh')).not.toContain('Zaleha')
})

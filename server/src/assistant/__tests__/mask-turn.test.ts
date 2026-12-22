import { describe, expect, test } from 'bun:test'
import type { Booking } from '@mortar/core'
import { createTurnMask } from '../mask-turn'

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

describe('record ids', () => {
  const TASK = 'TSK-4e26d638-16fe-403d-9e99-c09707445456'

  test('reach the model whole, beside a date or a phone number', () => {
    // The digits an id ends in used to run into the due date after it, and the task could not be found again.
    const ids = Array.from({ length: 1000 }, () => `TSK-${crypto.randomUUID()}`).concat(TASK)
    const mask = createTurnMask([], ids)
    for (const id of ids) {
      const line = `${id} 2026-12-23 call buyer: Call about the payslip (sales-admin)`
      expect(mask.mask(line, true)).toBe(line)
    }
    const phone = mask.mask(`${TASK} 012-000 0001 IC 000000-00-0001`)
    expect(phone).toStartWith(`${TASK} [`)
    expect(phone).not.toMatch(/000 0001|000000-00/)
  })

  test.each([
    ['joined to a real id', `${TASK}000000-00-0001`],
    ['joined with a hyphen', `${TASK}-000000-00-0001`],
    ['inside a made-up id', 'TSK-4e26d638-16fe-403d-9e99-abcdef000000-00-0001'],
    ['as the end of a made-up id', 'TSK-4e26d638-16fe-403d-9e99-000000000001'],
    ['with spaces after a short id', 'EV-000000 00 0001']
  ])('hide no number that a person types %s', (_how, typed) => {
    expect(createTurnMask([], [TASK, 'EV-000000']).mask(typed)).not.toMatch(/000000[- ]?00[- ]?0001/)
  })

  test.each([`buyer.contoh+${TASK}@example.test`, `buyer.contoh@${TASK}.example.test`, `${TASK}.b@example.test`])(
    'hide an email address that holds one: %s',
    (email) => expect(createTurnMask([], [TASK]).mask(`Write to ${email} today`)).toBe('Write to [EMAIL_1] today')
  )

  test('stay right when a line holds more of them than the masker can set aside', () => {
    const line = Array.from({ length: 6500 }, () => TASK).join(' ')
    const masked = createTurnMask([], [TASK]).mask(line, true)
    expect(masked).toStartWith(`${TASK} ${TASK} `)
    expect(masked).not.toMatch(/[^\x20-\x7e]/)
    expect(createTurnMask([], [TASK]).mask(`${TASK} \ue000 after`, true)).not.toContain(`${TASK} ${TASK}`)
  })
})

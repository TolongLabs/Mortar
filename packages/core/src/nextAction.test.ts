import { describe, expect, it } from 'vitest'
import { callName, inQueue, nextAction, pickOffer, rankQueue } from './nextAction'
import { USUAL_PAPERS } from './usualPapers'
import type { Booking, CaseSummary, DocumentKind, Task } from './types'

// #650: one plain next action per case, ranked by fixed rules (offer expiring, doubting buyer, papers missing,
// silent bank, signing not set, then unit value). Rules rank; wording never decides order.
const TODAY = '2026-12-17' // a Thursday
const booking = (id = 'BK-T001', priceRm = 500000, over: Partial<Booking['buyer']> = {}): Booking => ({
  id,
  project: 'Sample Project',
  unit: 'A-01-01',
  priceRm,
  bookingDate: '2026-11-20',
  buyer: {
    name: 'Dinesh Kumar a/l Raj',
    ic: '000000-00-9500',
    phone: '+60 00-000 9500',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0,
    ...over
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Test Loan',
  legalFirm: 'Test Chambers'
})
const onFile = (docs: readonly DocumentKind[]) => docs.map((document) => ({ document, receivedOn: '2026-12-01' }))
function summary(over: Partial<CaseSummary> = {}): CaseSummary {
  return {
    bookingId: 'BK-T001',
    stage: 'loan_applied',
    spaSigned: false,
    unknown: false,
    bookingAgeDays: 27,
    daysSinceEvidence: 2,
    daysSinceLoIssued: null,
    daysSinceSpaSet: null,
    applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 2 }],
    outstandingDocuments: [],
    papersOnFile: onFile(USUAL_PAPERS),
    buyerWithdrew: false,
    buyerConcern: false,
    valuationShortfall: false,
    risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
    stallReasons: [],
    openTasks: 0,
    ...over
  }
}

const OFFER = { offerAcceptBy: '2026-12-21' } // Mon 21 Dec, four days on
const cases = {
  offer: () => nextAction(summary(), booking(), TODAY, OFFER),
  doubt: () => nextAction(summary({ buyerConcern: true }), booking(), TODAY),
  papers: () => nextAction(summary({ papersOnFile: onFile(['ic_copy', 'tax_form']) }), booking(), TODAY),
  bank: () =>
    nextAction(
      summary({
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 9 }]
      }),
      booking(),
      TODAY
    ),
  signing: () =>
    nextAction(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 3,
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'approved' }]
      }),
      booking(),
      TODAY
    ),
  value: () => nextAction(summary(), booking(), TODAY)
}

describe('each rule gives its action and its why (AC1)', () => {
  it('an offer ending within a week: call the buyer, naming the day', () => {
    const a = cases.offer()
    expect(a).toMatchObject({
      kind: 'call',
      channel: 'call',
      whyKind: 'offer_expiring',
      bookingId: 'BK-T001',
      valueRm: 500000
    })
    expect(a.sentence).toContain('Dinesh')
    expect(a.sentence).toMatch(/Mon 21 Dec/)
    expect(a.why.length).toBeGreaterThan(3)
    expect(a.say).toBeTruthy()
  })
  it('an offer far away or already past does not count', () => {
    expect(nextAction(summary(), booking(), TODAY, { offerAcceptBy: '2027-02-01' }).whyKind).not.toBe('offer_expiring')
    expect(nextAction(summary(), booking(), TODAY, { offerAcceptBy: '2026-12-10' }).whyKind).not.toBe('offer_expiring')
    expect(nextAction(summary(), booking(), TODAY, { offerAcceptBy: null }).whyKind).not.toBe('offer_expiring')
  })
  it('an offer ending today still counts, and so does one a week away', () => {
    expect(nextAction(summary(), booking(), TODAY, { offerAcceptBy: TODAY }).whyKind).toBe('offer_expiring')
    expect(nextAction(summary(), booking(), TODAY, { offerAcceptBy: '2026-12-24' }).whyKind).toBe('offer_expiring')
  })
  it('a buyer with a concern: call him', () => {
    expect(cases.doubt()).toMatchObject({ kind: 'call', channel: 'call', whyKind: 'buyer_doubt' })
  })
  it('missing papers: ask the buyer for them on WhatsApp', () => {
    const a = cases.papers()
    expect(a).toMatchObject({ kind: 'documents', channel: 'whatsapp', whyKind: 'papers_missing' })
    expect(a.sentence).toMatch(/Payslip|EPF|Bank Statement|Employment Letter/i)
  })
  it('papers a bank asked for: name each one and the bank (#705)', () => {
    const papersToSend = [
      { applicationId: 'A', bank: 'Perdana Commercial Bank', document: 'payslip' as const },
      { applicationId: 'A', bank: 'Perdana Commercial Bank', document: 'epf_statement' as const }
    ]
    const a = nextAction(summary({ papersToSend }), booking(), TODAY)
    for (const part of ['Payslip', 'EPF Statement', 'Perdana Commercial Bank']) expect(a.sentence).toContain(part)
  })

  it('papers for two banks: each bank gets only its own papers (#705)', () => {
    const papersToSend = [
      { applicationId: 'A', bank: 'Bank A', document: 'payslip' as const },
      { applicationId: 'B', bank: 'Bank B', document: 'tax_form' as const }
    ]
    const a = nextAction(summary({ papersToSend }), booking(), TODAY)
    expect(a.sentence).toMatch(/Payslip to Bank A/)
    expect(a.sentence).toMatch(/Tax Form to Bank B/)
  })

  it('a bank silent for 9 working days: call the banker', () => {
    expect(cases.bank()).toMatchObject({ kind: 'bank', channel: 'call', whyKind: 'bank_silent' })
    expect(cases.bank().sentence).toContain('Perdana')
  })
  it('a bank that has had the case 8 working days is not silent yet', () => {
    const a = nextAction(
      summary({
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 8 }]
      }),
      booking(),
      TODAY
    )
    expect(['value', 'other']).toContain(a.whyKind)
    expect(a.whyKind).not.toBe('bank_silent')
  })
  it('an approved loan with no signing date: get the SPA signing set', () => {
    expect(cases.signing()).toMatchObject({ kind: 'signing', whyKind: 'signing_not_set' })
  })
  it('an approved loan with a signing date set is no longer a signing action', () => {
    const a = nextAction(
      summary({
        stage: 'lo_issued',
        daysSinceLoIssued: 3,
        daysSinceSpaSet: 1,
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'approved' }]
      }),
      booking(),
      TODAY
    )
    expect(a.whyKind).not.toBe('signing_not_set')
  })
  it('a case with nothing urgent keeps its place by value', () => {
    const a = cases.value()
    expect(['value', 'other']).toContain(a.whyKind)
    expect(a.valueRm).toBe(500000)
    expect(['bank', 'call', 'whatsapp', 'documents', 'signing', 'decide', 'none']).toContain(a.kind)
  })
  it('papers come before the banker, as the next step rules say (#642)', () => {
    const a = nextAction(
      summary({
        papersOnFile: onFile(['ic_copy']),
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 12 }]
      }),
      booking(),
      TODAY
    )
    expect(a.whyKind).toBe('papers_missing')
  })
  it('a signed or closed case has nothing to do', () => {
    for (const s of [
      summary({ stage: 'spa_signed', spaSigned: true }),
      summary({ stage: 'cancelled' }),
      summary({ stage: 'lapsed' })
    ]) {
      const a = nextAction(s, booking(), TODAY, OFFER)
      expect(a).toMatchObject({ kind: 'none', channel: null, say: null, urgency: 0 })
    }
  })
})

describe('urgency and ranking (AC2)', () => {
  it('urgency falls strictly along the rule order', () => {
    const u = [cases.offer(), cases.doubt(), cases.papers(), cases.bank(), cases.signing(), cases.value()].map(
      (a) => a.urgency
    )
    for (let i = 1; i < u.length; i++) expect(u[i - 1], `rule ${i}`).toBeGreaterThan(u[i])
  })
  it('rankQueue puts an expiring offer above a doubting buyer above missing papers above a silent bank above signing above value', () => {
    const shuffled = [cases.value(), cases.signing(), cases.papers(), cases.offer(), cases.bank(), cases.doubt()]
    // The last one is the calm case, kept in its place by unit value ('value', or 'other' when the value is not high).
    const order = rankQueue(shuffled).map((a) => (a.whyKind === 'other' ? 'value' : a.whyKind))
    expect(order).toEqual([
      'offer_expiring',
      'buyer_doubt',
      'papers_missing',
      'bank_silent',
      'signing_not_set',
      'value'
    ])
  })
  it('equal urgency: the higher unit value first, then the booking id', () => {
    const mk = (id: string, price: number) =>
      nextAction(summary({ bookingId: id, buyerConcern: true }), booking(id, price), TODAY)
    const ranked = rankQueue([
      mk('BK-T003', 400000),
      mk('BK-T002', 900000),
      mk('BK-T001', 900000),
      mk('BK-T004', 400000)
    ])
    expect(ranked.map((a) => a.bookingId)).toEqual(['BK-T001', 'BK-T002', 'BK-T003', 'BK-T004'])
  })
  it('a cheap urgent case outranks a dear calm one: wording and value never beat the rules', () => {
    const cheap = nextAction(summary({ bookingId: 'BK-T010', buyerConcern: true }), booking('BK-T010', 100000), TODAY)
    const dear = nextAction(summary({ bookingId: 'BK-T011' }), booking('BK-T011', 9000000), TODAY)
    expect(rankQueue([dear, cheap]).map((a) => a.bookingId)).toEqual(['BK-T010', 'BK-T011'])
  })
  it('does not change the list it is given', () => {
    const list = [cases.value(), cases.offer()]
    const copy = [...list]
    rankQueue(list)
    expect(list).toEqual(copy)
  })
  it('the same input always gives the same action and order', () => {
    expect(cases.offer()).toEqual(cases.offer())
    const a = [cases.value(), cases.doubt(), cases.bank()]
    expect(rankQueue(a)).toEqual(rankQueue([...a].reverse()))
  })
})

describe('the say line names no personal number (AC3)', () => {
  const buyer = {
    name: 'Dinesh Kumar a/l Raj',
    ic: '000000-00-9500',
    phone: '+60 00-000 9500'
  }
  const ACCOUNT = '1234567890123'
  // The account number sits where a note can carry it: the concern note and a bank's note.
  const loaded = summary({
    buyerConcern: true,
    buyerConcernNote: `Doubts the price, asked to pay into account ${ACCOUNT}, phone ${buyer.phone}, IC ${buyer.ic}`,
    applications: [
      {
        id: 'A',
        bank: 'Perdana Commercial Bank',
        status: 'submitted',
        pendingWorkDays: 10,
        note: `Account ${ACCOUNT} for ${buyer.name}`
      }
    ],
    stallReasons: [`Dinesh Kumar a/l Raj ${buyer.ic} Has Not Decided`]
  })
  const all = (a: ReturnType<typeof nextAction>) => `${a.sentence}\n${a.why}\n${a.say ?? ''}\n${a.who}`

  it.each([
    ['a concern', { buyerConcern: true }],
    ['an offer', {}],
    ['missing papers', { buyerConcern: false, papersOnFile: [] }],
    ['a silent bank', { buyerConcern: false }]
  ])('holds none of the four fields for %s, and the say line only the call name', (_name, over) => {
    const a = nextAction({ ...loaded, ...over }, booking('BK-T001', 500000, buyer), TODAY, OFFER)
    const text = all(a)
    expect(a.say, 'a call or a message has a say line').toBeTruthy()
    expect(a.say).toContain('Dinesh Kumar')
    for (const part of ['a/l', 'Raj']) expect(a.say, `say must not hold ${part}`).not.toContain(part)
    for (const secret of [buyer.ic, '9500', buyer.phone, ACCOUNT, '1234567890'])
      expect(text, `${_name} must not hold ${secret}`).not.toContain(secret)
    expect(text).not.toMatch(/\d{9,}/)
  })
  it('holds no sixteen-digit or twelve-digit number whatever the notes say', () => {
    const a = nextAction(
      { ...loaded, buyerConcernNote: 'card 4111 1111 1111 1111 and 000000-00-5678' },
      booking('BK-T001', 500000, buyer),
      TODAY
    )
    expect(all(a)).not.toMatch(/\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}|\d{6}-\d{2}-\d{4}/)
  })
  it('works for a buyer with no phone', () => {
    const a = nextAction(summary({ buyerConcern: true }), booking('BK-T001', 500000, { phone: '' }), TODAY)
    expect(a.sentence.length).toBeGreaterThan(5)
    expect(a.kind).not.toBe('none')
  })
  it('works for a one-word name', () => {
    const a = nextAction(summary({ buyerConcern: true }), booking('BK-T001', 500000, { name: 'Dinesh' }), TODAY)
    expect(a.sentence).toContain('Dinesh')
  })
})

describe('snooze keeps a case out of the queue until its day (inQueue)', () => {
  const task = (over: Partial<Task> = {}): Task => ({
    id: 'TSK-1',
    bookingId: 'BK-T001',
    action: 'chase_banker',
    title: 'Snoozed: waiting for the bank',
    ownerRole: 'sales_admin',
    ownerName: 'Test Agent',
    dueOn: '2026-12-21',
    status: 'open',
    origin: 'staff',
    createdAt: '2026-12-17T09:00:00+08:00',
    completedAt: null,
    ...over
  })
  const s = summary()
  it('an open task due after today takes the case out', () => {
    expect(inQueue(s, [task()], TODAY)).toBe(false)
  })
  it('it comes back on the due day, and stays in after it', () => {
    expect(inQueue(s, [task({ dueOn: TODAY })], TODAY)).toBe(true)
    expect(inQueue(s, [task()], '2026-12-21')).toBe(true)
    expect(inQueue(s, [task()], '2026-12-22')).toBe(true)
  })
  it('the day before the due day it is still out', () => {
    expect(inQueue(s, [task()], '2026-12-20')).toBe(false)
  })
  it('a done or cancelled task does not hide the case', () => {
    expect(inQueue(s, [task({ status: 'done', completedAt: '2026-12-17T10:00:00+08:00' })], TODAY)).toBe(true)
    expect(inQueue(s, [task({ status: 'cancelled' })], TODAY)).toBe(true)
  })
  it("another booking's task does not hide this case", () => {
    expect(inQueue(s, [task({ bookingId: 'BK-T999' })], TODAY)).toBe(true)
  })
  it('no tasks: in the queue', () => {
    expect(inQueue(s, [], TODAY)).toBe(true)
  })
})

describe('never throws', () => {
  it('gives a plain action for a case with no applications and no papers', () => {
    const a = nextAction(summary({ applications: [], papersOnFile: undefined, stage: 'booked' }), booking(), TODAY)
    expect(a.sentence.length).toBeGreaterThan(5)
    expect(a.bookingId).toBe('BK-T001')
  })
})

describe('a cash buyer is never told about a loan', () => {
  const cash = (): Booking => ({ ...booking(), financing: 'cash' })

  it('asking for a paper says "move your booking forward", not "your loan"', () => {
    const action = nextAction(
      summary({ applications: [], outstandingDocuments: ['ic_copy'], papersOnFile: [] }),
      cash(),
      TODAY
    )
    expect(action.kind).toBe('documents')
    expect(action.say).toMatch(/IC/i)
    expect(action.say).not.toMatch(/loan/i)
  })

  it('offering signing dates says the booking is ready, not that a loan is approved', () => {
    const action = nextAction(summary({ stage: 'lo_issued', daysSinceLoIssued: 3, applications: [] }), cash(), TODAY)
    expect(action.kind).toBe('signing')
    expect(action.say).not.toMatch(/loan/i)
  })
})

describe('how a buyer is addressed', () => {
  it.each([
    ['Dinesh Kumar a/l Selvam', 'Dinesh Kumar'],
    ['Siti Nurhaliza binti Osman', 'Siti Nurhaliza'],
    ['Encik Ahmad bin Ali', 'Ahmad'],
    ['Wong Zhi Xuan', 'Wong Zhi Xuan'],
    ['Dr. Tan Wei', 'Tan Wei'],
    ["Dato' Sri Lim", 'Lim'],
    ['Tan Sri Lim Kok', 'Lim Kok'],
    ['Mohd Ali B. Hassan', 'Mohd Ali'],
    ['Nur bt Ali', 'Nur'],
    ['Bin Laden', 'Bin Laden'],
    ['  Wong   Zhi  Xuan ', 'Wong Zhi Xuan'],
    ['Nur Aisyah bt. Rahman', 'Nur Aisyah'],
    ['Muthu s/o Raman', 'Muthu'],
    ['Nur d/o Ali', 'Nur'],
    ['Abdul bin', 'Abdul'],
    ['Encik', ''],
    ['Dr', ''],
    ['Tan Sri', ''],
    ['bin', ''],
    ['', ''],
    ['   ', '']
  ])('callName(%j) is %j', (name, called) => {
    expect(callName(name)).toBe(called)
  })

  it('the sentence and the say line use the call name, and who keeps the full name', () => {
    const a = nextAction(summary({ buyerConcern: true }), booking('BK-T001', 500000, { name: 'Wong Zhi Xuan' }), TODAY)
    expect(a.sentence).toContain('Call Wong Zhi Xuan:')
    expect(a.say).toMatch(/^Hi Wong Zhi Xuan,/)
    expect(a.who).toBe('Wong Zhi Xuan')
  })

  it('a blank name reads "the buyer" in the sentence and no name in the say line', () => {
    const a = nextAction(summary({ buyerConcern: true }), booking('BK-T001', 500000, { name: '  ' }), TODAY)
    expect(a.sentence).toContain('Call the buyer:')
    expect(a.say).toMatch(/^Hi,/)
    expect(a.who).toBe('the buyer')
  })
})

describe('the sentence of a case with nothing to do keeps names as stored', () => {
  const none = (over: Partial<CaseSummary>) => nextAction(summary(over), booking(), TODAY)

  it('signed and closed cases', () => {
    expect(none({ spaSigned: true, stage: 'spa_signed' }).sentence).toBe('The SPA is signed.')
    expect(none({ stage: 'cancelled' }).sentence).toBe('This booking is closed.')
  })

  it('a bank holds the case: its name is not lower-cased and no sentence starts with Nothing to do', () => {
    const a = none({
      applications: [
        { id: 'A', bank: 'Apex Bank', status: 'submitted', pendingWorkDays: 1 },
        { id: 'B', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 1 }
      ]
    })
    expect(a.kind).toBe('none')
    expect(a.sentence).toBe('Waiting for Apex Bank and Perdana Commercial Bank to decide.')
    expect(a.why).toBe('Nothing to do')
  })

  it('the solicitor holds the case', () => {
    const a = none({
      stage: 'lo_issued',
      daysSinceLoIssued: 3,
      daysSinceSpaSet: 1,
      applications: [{ id: 'A', bank: 'Apex Bank', status: 'approved' }]
    })
    expect(a.kind).toBe('none')
    expect(a.sentence).toBe('Waiting for the solicitor to get the SPA signed.')
  })
})

describe('pickOffer chooses the offer to chase', () => {
  const o = (bank: string, acceptBy: string | null) => ({ bank, acceptBy })
  const TODAY_ = '2026-12-17'

  it('ignores ended offers, takes the earliest date, and breaks a tie by bank name', () => {
    expect(pickOffer([o('B', '2026-12-20'), o('A', '2026-12-20'), o('C', null), o('D', '2026-12-10')], TODAY_)).toEqual(
      o('A', '2026-12-20')
    )
  })

  it('an offer ending today counts', () => {
    expect(pickOffer([o('T', '2026-12-17')], TODAY_)).toEqual(o('T', '2026-12-17'))
  })

  it('undated offers come last but are not dropped', () => {
    expect(pickOffer([o('C', null), o('A', '2026-12-18')], TODAY_)).toEqual(o('A', '2026-12-18'))
    expect(pickOffer([o('C', null)], TODAY_)).toEqual(o('C', null))
  })

  it('nothing, or only ended offers, gives null', () => {
    expect(pickOffer([], TODAY_)).toBeNull()
    expect(pickOffer([o('D', '2026-12-10')], TODAY_)).toBeNull()
  })

  it('does not change its input and returns only bank and acceptBy', () => {
    const input = [{ ...o('B', '2026-12-20'), extra: 1 }, o('A', '2026-12-19')]
    const copy = JSON.stringify(input)
    const picked = pickOffer(input, TODAY_)
    expect(JSON.stringify(input)).toBe(copy)
    expect(Object.keys(picked!).sort()).toEqual(['acceptBy', 'bank'])
  })
})

describe('a silent bank names its banker by call name', () => {
  it('drops the patronym, as the buyer rules do', () => {
    const a = nextAction(
      summary({
        applications: [{ id: 'A', bank: 'Perdana Commercial Bank', status: 'submitted', pendingWorkDays: 9 }]
      }),
      booking(),
      TODAY,
      { bankers: { 'Perdana Commercial Bank': 'Sample Banker bin Sample Father' } }
    )
    expect(a.sentence).toContain('Call Sample Banker at Perdana Commercial Bank')
    expect(a.sentence).not.toContain('bin Sample Father')
  })
})

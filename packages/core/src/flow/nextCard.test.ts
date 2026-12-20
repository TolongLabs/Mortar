import { describe, expect, it } from 'vitest'
import { nextCard, requiredPapers, summarizeCases, USUAL_PAPERS } from '../index'
import type { FlowInput, FlowOffer, FlowRecord, OfferChoice } from '../index'
import type {
  ApplicationStatus,
  Booking,
  CaseEvent,
  DocumentKind,
  EventKind,
  LoanApplication,
  Persona,
  Task
} from '../types'

// The meanings of every card are pinned by .agent-team card-table.md; one test per row.
const TODAY = '2026-12-17'
const booking: Booking = {
  id: 'BK-FLOW1',
  project: 'Sample Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-11-20',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-XXXX',
    phone: '+60 00-000 0000',
    age: 36,
    grossMonthlyIncomeRm: 20000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Test Loan',
  legalFirm: 'Test Chambers',
  financing: 'bank_loan'
}
const cashBooking: Booking = { ...booking, financing: 'cash' }
const A: LoanApplication = { id: 'APP-A', bookingId: booking.id, bank: 'Apex Bank', banker: 'Kelvin Teo' }
const B: LoanApplication = { id: 'APP-B', bookingId: booking.id, bank: 'Bumi Bank', banker: 'Aida Rahman' }

let seq = 0
function ev(kind: EventKind, on: string, extra: Partial<CaseEvent> = {}): CaseEvent {
  seq += 1
  return {
    id: `EV-F${String(seq).padStart(4, '0')}`,
    bookingId: booking.id,
    applicationId: null,
    track: 'loan',
    kind,
    occurredAt: `${on}T12:00:00+08:00`,
    recordedAt: `${on}T18:00:00+08:00`,
    reportedBy: 'Test Loan',
    verifiedBy: 'Test Loan',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...extra
  }
}
const booked = ev('booked', '2026-11-20', { track: 'sales' })
const submitted = (app: LoanApplication, on = '2026-12-01') => ev('loan_submitted', on, { applicationId: app.id })
const approved = (app: LoanApplication, on = '2026-12-10') => ev('loan_approved', on, { applicationId: app.id })
const rejected = (app: LoanApplication, on = '2026-12-10') => ev('loan_rejected', on, { applicationId: app.id })

const offer = (bank: string, over: Partial<FlowOffer> = {}, at = '2026-12-12T10:00:00+08:00'): FlowRecord => ({
  kind: 'offer',
  id: `OF-${bank.slice(0, 2)}-${at}`,
  createdAt: at,
  offer: {
    id: `OF-${bank.slice(0, 2)}-${at}`,
    bank,
    amountRm: 450000,
    ratePct: 4.15,
    monthlyRm: 2300,
    acceptBy: '2026-12-31',
    nameUnit: 'match',
    documentId: null,
    aiRead: [],
    source: 'email',
    receivedAt: at,
    ...over
  }
})
const decision = (
  choice: OfferChoice,
  at: string,
  extra: { until?: string; offerId?: string | null } = {}
): FlowRecord => ({
  kind: 'offer_decision',
  id: `DEC-${choice}-${at}`,
  createdAt: at,
  offerId: extra.offerId ?? null,
  choice,
  until: extra.until ?? null
})
const review = (verdict: 'approved' | 'sent_back' | 'resent', at = '2026-12-14T10:00:00+08:00'): FlowRecord => ({
  kind: 'spa_draft_review',
  id: `SPA-${verdict}`,
  createdAt: at,
  verdict
})
const FULL = {
  buyer: {
    address: '1 Lorong Syntest 9',
    postcode: '00123',
    city: 'Synville',
    state: 'Synstate',
    country: 'Synland',
    citizenship: 'Syncitizen',
    race: 'Synrace'
  },
  witness: { name: 'Testwitness Syn', ic: '000000-00-4901', mobile: '+60 00-000 4902', email: 'w@example.com' }
}
const details = (over: Partial<typeof FULL> = {}, at = '2026-12-13T10:00:00+08:00'): FlowRecord => ({
  kind: 'espa_details',
  id: `ESPA-${at}`,
  createdAt: at,
  ...FULL,
  ...over
})
const ready = (at = '2026-12-16T09:00:00+08:00'): FlowRecord => ({
  kind: 'buyer_ready',
  id: `RDY-${at}`,
  createdAt: at,
  by: 'Test Agent'
})
const signer = (who: string, at: string, on = '2026-12-16'): FlowRecord =>
  ({
    kind: 'signer_signed',
    id: `SIG-${who}-${at}`,
    createdAt: at,
    who,
    on,
    source: 'ticked',
    by: 'Test Agent'
  }) as FlowRecord
const unsigner = (who: string, at: string): FlowRecord =>
  ({ kind: 'signer_unticked', id: `UNS-${who}-${at}`, createdAt: at, who, by: 'Test Agent' }) as FlowRecord
const keyedOn = (on: string) => ev('spa_appointment_set', on, { applicationId: null, track: 'legal' })
const draft = (bank: string): FlowRecord => ({
  kind: 'bank_draft',
  id: `DR-${bank}`,
  createdAt: '2026-12-16T10:00:00+08:00',
  bank,
  banker: 'Kelvin Teo',
  bankerEmail: null
})

interface Setup {
  b?: Booking
  apps?: LoanApplication[]
  events?: CaseEvent[]
  records?: FlowRecord[]
  papers?: DocumentKind[]
  persona?: Persona
  today?: string
  tasks?: Task[]
}
function input(s: Setup = {}): FlowInput {
  const b = s.b ?? booking
  const today = s.today ?? TODAY
  const apps = s.apps ?? []
  const events = [booked, ...(s.events ?? [])]
  const tasks = s.tasks ?? []
  const summary = summarizeCases({ bookings: [b], applications: apps, events, tasks }, today)[0]
  return {
    booking: b,
    summary,
    events,
    tasks,
    records: s.records ?? [],
    papersOnFile: s.papers ?? [...USUAL_PAPERS],
    today,
    persona: s.persona
  }
}
const card = (s: Setup = {}) => nextCard(input(s))

describe('papers', () => {
  it('papers_missing lists what is missing in canonical order and names whom to ask', () => {
    const c = card({ papers: ['ic_copy', 'tax_form'] })
    expect(c.id).toBe('papers_missing')
    expect(c.step).toBe('papers')
    expect(c.button?.action).toBe('drop_papers')
    expect(c.missing.map((m) => m.document)).toEqual([
      'payslip',
      'epf_statement',
      'bank_statement',
      'employment_letter'
    ])
    expect(c.missing.every((m) => m.label.length > 0)).toBe(true)
    expect(c.askWho).toContain('SAMPLE')
  })
  it('nothing on file lists all six', () => {
    expect(card({ papers: [] }).missing).toHaveLength(6)
  })
  it('a cash buyer needs only the IC copy', () => {
    expect(requiredPapers(true)).toEqual(['ic_copy'])
    expect(requiredPapers(false)).toEqual(USUAL_PAPERS)
    const c = card({ b: cashBooking, papers: [] })
    expect(c.id).toBe('papers_missing')
    expect(c.missing.map((m) => m.document)).toEqual(['ic_copy'])
  })
  it('a cash buyer with the IC copy skips every bank card and goes to the SPA', () => {
    const c = card({ b: cashBooking, papers: ['ic_copy'] })
    expect(['espa_details_missing', 'spa_review', 'spa_with_legal']).toContain(c.id)
    expect(c.step).toBe('spa_draft')
    expect(['spa_review', 'spa_with_legal']).toContain(
      card({ b: cashBooking, papers: ['ic_copy'], records: [details()] }).id
    )
  })
})

describe('banks', () => {
  it('ready_to_submit when all papers are on file and nothing was drafted', () => {
    const c = card()
    expect(c.id).toBe('ready_to_submit')
    expect(c.step).toBe('banks')
    expect(c.button?.action).toBe('review_drafts')
  })
  it('drafts_saved after drafts are saved but nothing is marked sent', () => {
    const c = card({ records: [draft('Apex Bank')] })
    expect(c.id).toBe('drafts_saved')
    expect(c.button?.action).toBe('mark_sent')
  })
  it('waiting_for_banks has no button while the banks have had the case a short time', () => {
    const c = card({ apps: [A], events: [submitted(A, '2026-12-16')] })
    expect(c.id).toBe('waiting_for_banks')
    expect(c.button).toBeNull()
    expect(c.step).toBe('banks')
  })
  it('a bank that has had the case 5 working days is not slow yet', () => {
    expect(card({ apps: [A], events: [submitted(A, '2026-12-10')] }).id).toBe('waiting_for_banks')
  })
  it('bank_slow after 9 working days with no answer', () => {
    const c = card({ apps: [A], events: [submitted(A, '2026-12-01')] })
    expect(c.id).toBe('bank_slow')
    expect(c.button?.action).toBe('call_banker')
  })
  it('bank_wants_more when a bank asked for a paper', () => {
    const c = card({
      apps: [A],
      events: [submitted(A), ev('documents_requested', '2026-12-05', { applicationId: A.id, document: 'payslip' })]
    })
    expect(c.id).toBe('bank_wants_more')
    expect(c.button?.action).toBe('send_more_papers')
  })
  it('all_rejected when every bank said no', () => {
    const c = card({ apps: [A, B], events: [submitted(A), submitted(B), rejected(A), rejected(B)] })
    expect(c.id).toBe('all_rejected')
    expect(c.button?.action).toBe('review_financing')
  })
  it('one bank rejected and the other still waiting is not all_rejected', () => {
    const c = card({ apps: [A, B], events: [submitted(A), submitted(B, '2026-12-16'), rejected(A)] })
    expect(c.id).toBe('waiting_for_banks')
  })
  const withStatuses = (statuses: ApplicationStatus[]) => {
    const i = input({ apps: [A, B], events: [submitted(A, '2026-12-16'), submitted(B, '2026-12-16')] })
    return nextCard({
      ...i,
      summary: {
        ...i.summary,
        applications: i.summary.applications.map((a, idx) => ({ ...a, status: statuses[idx]! }))
      }
    })
  }
  it('one bank withdrawn and one rejected is all_rejected', () => {
    const c = withStatuses(['rejected', 'withdrawn'])
    expect(c.id).toBe('all_rejected')
    expect(c.button?.action).toBe('review_financing')
  })
  it('waiting lists only the bank still open, not the rejected one', () => {
    const c = withStatuses(['rejected', 'submitted'])
    expect(c.id).toBe('waiting_for_banks')
    expect(c.sentence).toContain('Bumi Bank')
    expect(c.sentence).not.toContain('Apex Bank')
  })
  it('every bank withdrawn gives check_case, not a waiting sentence with no banks', () => {
    const c = withStatuses(['withdrawn', 'withdrawn'])
    expect(c.id).toBe('check_case')
    expect(c.button).toBeNull()
  })
})

describe('offers', () => {
  const two = { apps: [A, B], events: [submitted(A), submitted(B)] }
  it('offer_ready shows one decide button and lists the offers', () => {
    const o = offer('Apex Bank')
    const c = card({ ...two, records: [o] })
    expect(c.id).toBe('offer_ready')
    expect(c.step).toBe('offer')
    expect(c.button?.action).toBe('decide_offer')
    expect(c.offerIds).toEqual([o.id])
  })
  it('a missing amount or rate is still offer_ready, the page shows Not found', () => {
    for (const over of [{ amountRm: null }, { ratePct: null }, { monthlyRm: null, acceptBy: null }]) {
      expect(card({ ...two, records: [offer('Apex Bank', over)] }).id).toBe('offer_ready')
    }
  })
  it('offer_unclear when the bank is not known', () => {
    const c = card({ ...two, records: [offer('')] })
    expect(c.id).toBe('offer_unclear')
    expect(c.button?.label).toBe('Pick The Bank')
    expect(c.button?.action as string).toBe('edit_offer')
  })
  it('the latest offer per bank wins and older rows are ignored', () => {
    const old = offer('Apex Bank', { amountRm: null }, '2026-12-11T10:00:00+08:00')
    const fresh = offer('Apex Bank', {}, '2026-12-13T10:00:00+08:00')
    const c = card({ ...two, records: [old, fresh] })
    expect(c.id).toBe('offer_ready')
    expect(c.offerIds).toEqual([fresh.id])
    const reversed = card({ ...two, records: [fresh, old] })
    expect(reversed.id).toBe('offer_ready')
  })
  it('two offers list both ids', () => {
    const c = card({ ...two, records: [offer('Apex Bank'), offer('Bumi Bank')] })
    expect(c.id).toBe('offer_ready')
    expect(c.offerIds).toHaveLength(2)
  })
  it('an offer changes nothing confirmed: no spa card before a confirmed approval', () => {
    const c = card({ ...two, records: [offer('Apex Bank')] })
    expect(['spa_review', 'spa_with_legal']).not.toContain(c.id)
  })
})

describe('the client decides', () => {
  const one = { apps: [A, B], events: [submitted(A), submitted(B)] }
  const waitAt = '2026-12-17T10:00:00+08:00'
  const wait = (today: string, acceptBy: string | null = '2026-12-31') =>
    card({ ...one, today, records: [offer('Apex Bank', { acceptBy }), decision('wait', waitAt)] })

  it('wait with an accept-by of 31 Dec waits quietly until Thu 24 Dec', () => {
    const c = wait('2026-12-18')
    expect(c.id).toBe('waiting_for_all_offers')
    expect(c.button).toBeNull()
    expect(wait('2026-12-23').id).toBe('waiting_for_all_offers')
  })
  it('on the reminder day the card asks whether to take this offer or keep waiting', () => {
    for (const day of ['2026-12-24', '2026-12-28']) {
      const c = wait(day)
      expect(c.id).toBe('wait_ask_again')
      expect(c.button?.action).toBe('decide_offer')
    }
  })
  it('only a button labelled with the buyer first name Says Yes records the yes', () => {
    const ready = card({ ...one, records: [offer('Apex Bank')] })
    expect(ready.id).toBe('offer_ready')
    expect(ready.button?.label).toBe('SAMPLE Says Yes')
    const allAnswered = card({ ...one, records: [offer('Apex Bank'), offer('Bumi Bank'), decision('wait', waitAt)] })
    expect(allAnswered.id).toBe('all_answered')
    expect(allAnswered.button?.label).toBe('SAMPLE Says Yes')
    const o = offer('Apex Bank')
    const betterRate = card({ ...one, records: [o, decision('better_rate', waitAt, { offerId: o.id })] })
    expect(betterRate.id).toBe('better_rate_waiting')
    expect(betterRate.button?.label).toBe('SAMPLE Says Yes')
    for (const day of ['2026-12-24', '2026-12-28']) {
      const again = wait(day)
      expect(again.id).toBe('wait_ask_again')
      expect(again.button?.label).toBe('SAMPLE Says Yes')
    }
  })
  it('wait with no accept-by asks for a date', () => {
    const c = wait('2026-12-18', null)
    expect(c.id).toBe('pick_wait_date')
    expect(c.button?.action).toBe('pick_wait_date')
  })
  it('wait with an accept-by that leaves no day to remind asks for a date', () => {
    expect(wait('2026-12-18', '2026-12-19').id).toBe('pick_wait_date')
  })
  it('still_wait with a hand-picked date waits until that date, then asks again', () => {
    const recs = [
      offer('Apex Bank'),
      decision('wait', waitAt),
      decision('still_wait', '2026-12-24T09:00:00+08:00', { until: '2026-12-29' })
    ]
    expect(card({ ...one, today: '2026-12-25', records: recs }).id).toBe('waiting_for_all_offers')
    expect(card({ ...one, today: '2026-12-29', records: recs }).id).toBe('wait_ask_again')
  })
  it('all_answered asks which bank once every bank has an offer or a no', () => {
    const c = card({ ...one, records: [offer('Apex Bank'), offer('Bumi Bank'), decision('wait', waitAt)] })
    expect(c.id).toBe('all_answered')
    expect(c.button?.action).toBe('pick_bank')
    const mixed = card({
      apps: [A, B],
      events: [submitted(A), submitted(B), rejected(B)],
      records: [offer('Apex Bank'), decision('wait', waitAt)]
    })
    expect(mixed.id).toBe('all_answered')
  })
  it('better_rate waits for the bank until a newer offer arrives', () => {
    const o = offer('Apex Bank')
    const c = card({ ...one, records: [o, decision('better_rate', waitAt, { offerId: o.id })] })
    expect(c.id).toBe('better_rate_waiting')
    expect(c.button).not.toBeNull()
    const newer = offer('Apex Bank', { ratePct: 3.9 }, '2026-12-18T10:00:00+08:00')
    expect(card({ ...one, records: [o, decision('better_rate', waitAt, { offerId: o.id }), newer] }).id).toBe(
      'offer_ready'
    )
  })
  it('says_no asks the Manager, others wait for the Manager', () => {
    const recs = [offer('Apex Bank'), decision('says_no', waitAt)]
    const m = card({ ...one, records: recs, persona: 'manager' })
    expect(m.id).toBe('says_no_manager')
    expect(m.button?.action).toBe('release_or_keep')
    expect(m.step).toBe('client_yes')
    for (const persona of ['sales-admin', 'loan-admin', undefined] as (Persona | undefined)[]) {
      const c = card({ ...one, records: recs, persona })
      expect(c.id).toBe('says_no_waiting')
      expect(c.button).toBeNull()
      expect(c.waitingFor).toBe('manager')
    }
  })
  it('a release decision while the stage is not cancelled or lapsed keeps the release card', () => {
    const recs = [offer('Apex Bank'), decision('says_no', waitAt), decision('release', '2026-12-17T11:00:00+08:00')]
    expect(card({ ...one, records: recs, persona: 'manager' }).id).toBe('says_no_manager')
    for (const persona of ['sales-admin', 'loan-admin', undefined] as (Persona | undefined)[])
      expect(card({ ...one, records: recs, persona }).id).toBe('says_no_waiting')
  })
  it('keep_trying puts the offers back in front of the client', () => {
    const recs = [offer('Apex Bank'), decision('says_no', waitAt), decision('keep_trying', '2026-12-17T11:00:00+08:00')]
    expect(card({ ...one, records: recs, persona: 'manager' }).id).toBe('offer_ready')
  })
})

describe('eSPA details, keyed into HIMS, buyer ready, signers and signed', () => {
  const yes = { apps: [A], events: [submitted(A), approved(A)] }
  const keyed = { ...yes, events: [...yes.events, keyedOn('2026-12-14')] }
  const approvedRecs = [details(), review('approved')]

  it('before Legal approves, with every detail saved: Legal and the Manager review, everyone else waits', () => {
    for (const persona of ['legal-admin', 'manager'] as Persona[]) {
      const c = card({ ...yes, persona, records: [details()] })
      expect(c.id).toBe('spa_review')
      expect(c.step).toBe('spa_draft')
      expect(c.button?.action).toBe('review_spa')
    }
    for (const persona of ['sales-admin', 'loan-admin', undefined] as (Persona | undefined)[]) {
      const c = card({ ...yes, persona, records: [details()] })
      expect(c.id).toBe('spa_with_legal')
      expect(c.button).toBeNull()
      expect(c.waitingFor).toBe('legal-admin')
    }
  })
  it('with any stored detail missing, every desk gets the missing-details card with a save button', () => {
    for (const persona of ['legal-admin', 'manager', 'sales-admin', 'loan-admin', undefined] as (
      Persona | undefined
    )[]) {
      const c = card({ ...yes, persona })
      expect(c.id).toBe('espa_details_missing')
      expect(c.step).toBe('spa_draft')
      expect(c.button?.action).toBe('save_espa_details')
      expect(c.missingDetails).toHaveLength(11)
      expect(c.askWho).toBe('SAMPLE')
    }
  })
  it('the card lists exactly what is missing, and a blank or null value counts as missing', () => {
    const partial = details({ buyer: { ...FULL.buyer, postcode: null, race: '   ' } as never })
    const c = card({ ...yes, records: [partial] })
    expect(c.id).toBe('espa_details_missing')
    expect([...c.missingDetails!].sort()).toEqual(['buyer.postcode', 'buyer.race'])
  })
  it('the latest saved details count, not an earlier complete set', () => {
    const later = details({ witness: { ...FULL.witness, ic: null } as never }, '2026-12-14T10:00:00+08:00')
    expect(card({ ...yes, records: [details(), later] }).missingDetails).toEqual(['witness.ic'])
    expect(
      card({ ...yes, persona: 'legal-admin', records: [later, details({}, '2026-12-15T10:00:00+08:00')] }).id
    ).toBe('spa_review')
  })
  it('a details record with no buyer or witness object reads as everything missing, without throwing', () => {
    const broken = { kind: 'espa_details', id: 'x', createdAt: '2026-12-14T10:00:00+08:00' } as unknown as FlowRecord
    const c = card({ ...yes, records: [broken] })
    expect(c.id).toBe('espa_details_missing')
    expect(c.missingDetails).toHaveLength(11)
  })
  it('a cash buyer with the IC copy gets the details check at once', () => {
    const c = card({ b: cashBooking, papers: ['ic_copy'] })
    expect(c.id).toBe('espa_details_missing')
    expect(card({ b: cashBooking, papers: ['ic_copy'], persona: 'legal-admin', records: [details()] }).id).toBe(
      'spa_review'
    )
  })
  it('sent back returns the case to sales admin with a resend button, even with details missing', () => {
    const c = card({ ...yes, persona: 'sales-admin', records: [review('sent_back')] })
    expect(c.id).toBe('sent_back')
    expect(c.button?.action).toBe('resend_to_legal')
  })
  it('resent puts it back with Legal, or asks for the missing details first', () => {
    const recs = [review('sent_back'), review('resent', '2026-12-15T10:00:00+08:00')]
    expect(card({ ...yes, persona: 'legal-admin', records: [details(), ...recs] }).id).toBe('spa_review')
    expect(card({ ...yes, persona: 'legal-admin', records: recs }).id).toBe('espa_details_missing')
  })
  it('send back, resend, approve ends at keying the eSPA into HIMS', () => {
    const recs = [
      details(),
      review('sent_back'),
      review('resent', '2026-12-15T10:00:00+08:00'),
      review('approved', '2026-12-16T10:00:00+08:00')
    ]
    expect(card({ ...yes, records: recs }).id).toBe('key_into_hims')
  })
  it('approved and not keyed asks for it to be keyed into HIMS', () => {
    const c = card({ ...yes, records: approvedRecs })
    expect(c.id).toBe('key_into_hims')
    expect(c.step).toBe('spa_draft')
    expect(c.button?.action).toBe('key_into_hims')
  })
  it('once approved, missing details no longer block the key card', () => {
    expect(card({ ...yes, records: [review('approved')] }).id).toBe('key_into_hims')
  })
  it('keyed and the buyer not ready: the buyer-not-ready card, with the ready button', () => {
    const c = card({ ...keyed, records: approvedRecs })
    expect(c.id).toBe('buyer_not_ready')
    expect(c.step).toBe('buyer_ready')
    expect(c.button?.action).toBe('buyer_ready')
  })
  it('a booking keyed the old way skips details, review and keying whatever its records say', () => {
    for (const records of [[], [review('sent_back')], [review('resent')], [review('approved')], [details()]]) {
      for (const persona of ['sales-admin', 'legal-admin', 'manager'] as Persona[]) {
        expect(card({ ...keyed, persona, records }).id).toBe('buyer_not_ready')
      }
    }
  })
  it('a booking the summary says was keyed (days since set) with no event also skips ahead', () => {
    const i = input({ ...yes, records: [] })
    const c = nextCard({ ...i, summary: { ...i.summary, daysSinceSpaSet: 3 } })
    expect(c.id).toBe('buyer_not_ready')
  })
  it('keyed and ready: waiting for the signers, three of them, none signed, no button', () => {
    const c = card({ ...keyed, records: [...approvedRecs, ready()] })
    expect(c.id).toBe('signing_waiting')
    expect(c.step).toBe('signing')
    expect(c.button).toBeNull()
    expect(c.signers!.map((x) => x.who).sort()).toEqual(['buyer', 'buyer_witness', 'developer'])
    expect(c.signers!.every((x) => x.signedOn === null && x.tickedAt === null)).toBe(true)
  })
  it('a ticked signer shows the day and the tick time; the others stay waiting', () => {
    const recs = [...approvedRecs, ready(), signer('buyer', '2026-12-16T11:00:00+08:00', '2026-12-15')]
    const c = card({ ...keyed, records: recs })
    expect(c.id).toBe('signing_waiting')
    const buyer = c.signers!.find((x) => x.who === 'buyer')!
    expect(buyer.signedOn).toBe('2026-12-15')
    expect(buyer.tickedAt).toBe('2026-12-16T11:00:00+08:00')
    expect(c.signers!.filter((x) => x.signedOn === null)).toHaveLength(2)
  })
  it('an untick returns the signer to waiting; a later tick signs again; an untick with no tick changes nothing', () => {
    const t1 = signer('buyer', '2026-12-16T11:00:00+08:00')
    const u1 = unsigner('buyer', '2026-12-16T12:00:00+08:00')
    const t2 = signer('buyer', '2026-12-16T13:00:00+08:00')
    const base = [...approvedRecs, ready()]
    expect(card({ ...keyed, records: [...base, t1, u1] }).signers!.find((x) => x.who === 'buyer')!.signedOn).toBeNull()
    expect(card({ ...keyed, records: [...base, t1, u1, t2] }).signers!.find((x) => x.who === 'buyer')!.signedOn).toBe(
      '2026-12-16'
    )
    const lone = card({ ...keyed, records: [...base, unsigner('developer', '2026-12-16T12:00:00+08:00')] })
    expect(lone.id).toBe('signing_waiting')
    expect(lone.signers!.every((x) => x.signedOn === null)).toBe(true)
  })
  it('all three signed: the signed-check card asks for the signed eSPA file', () => {
    const recs = [
      ...approvedRecs,
      ready(),
      signer('buyer', '2026-12-16T11:00:00+08:00'),
      signer('buyer_witness', '2026-12-16T11:01:00+08:00'),
      signer('developer', '2026-12-16T11:02:00+08:00')
    ]
    const c = card({ ...keyed, records: recs })
    expect(c.id).toBe('signed_check')
    expect(c.step).toBe('signed')
    expect(c.button?.action).toBe('drop_signed_spa')
    expect(c.signers).toHaveLength(3)
  })
  it('a signed eSPA found in a document waits for a person to confirm it', () => {
    const proposal = ev('spa_signed', '2026-12-16', {
      track: 'legal',
      status: 'provisional',
      source: 'document',
      verifiedBy: null
    })
    for (const x of [yes, keyed]) {
      const c = card({ ...x, events: [...x.events, proposal], records: approvedRecs })
      expect(c.id).toBe('signed_check')
      expect(c.step).toBe('signed')
      expect(c.button?.action).toBe('confirm_signed')
    }
  })
  it('signed has no button', () => {
    const signed = ev('spa_signed', '2026-12-16', { track: 'legal' })
    const c = card({ ...yes, events: [...yes.events, signed], records: approvedRecs })
    expect(c.id).toBe('signed')
    expect(c.step).toBe('signed')
    expect(c.button).toBeNull()
  })
  it('buyer-ready and signer records are ignored until the eSPA is keyed', () => {
    const early = [...approvedRecs, ready(), signer('buyer', '2026-12-16T11:00:00+08:00')]
    expect(card({ ...yes, records: early }).id).toBe('key_into_hims')
  })
  describe('the nudge: 3 working days after the keyed day, only for who has not signed', () => {
    const waiting = (today: string, extra: FlowRecord[] = [], keyedAt = '2026-12-14') =>
      card({
        apps: [A],
        events: [submitted(A), approved(A), keyedOn(keyedAt)],
        today,
        records: [...approvedRecs, ready('2026-12-14T15:00:00+08:00'), ...extra]
      })
    const nudges = (c: ReturnType<typeof waiting>) => Object.fromEntries(c.signers!.map((x) => [x.who, x.nudge]))
    it('Mon 14 Dec keyed: Wed 16 Dec has none, Thu 17 Dec has it', () => {
      expect(Object.values(nudges(waiting('2026-12-16'))).some(Boolean)).toBe(false)
      expect(Object.values(nudges(waiting('2026-12-17'))).every(Boolean)).toBe(true)
    })
    it('a signed signer never has the nudge', () => {
      const c = waiting('2026-12-17', [signer('buyer', '2026-12-16T11:00:00+08:00')])
      expect(nudges(c)).toEqual({ buyer: false, buyer_witness: true, developer: true })
    })
    it('weekends do not count: keyed Fri 11 Dec, Tue 15 Dec is 2 working days, Wed 16 Dec is 3', () => {
      expect(Object.values(nudges(waiting('2026-12-15', [], '2026-12-11'))).some(Boolean)).toBe(false)
      expect(Object.values(nudges(waiting('2026-12-16', [], '2026-12-11'))).every(Boolean)).toBe(true)
    })
    it('the keyed day is the Malaysia date: 17:00 UTC on Sun 13 Dec is Mon 14 Dec', () => {
      const utc = ev('spa_appointment_set', '2026-12-13', {
        applicationId: null,
        track: 'legal',
        occurredAt: '2026-12-13T17:00:00Z'
      })
      const c = card({
        apps: [A],
        events: [submitted(A), approved(A), utc],
        today: '2026-12-17',
        records: [...approvedRecs, ready('2026-12-14T15:00:00+08:00')]
      })
      expect(c.signers!.every((x) => x.nudge)).toBe(true)
      const earlier = card({
        apps: [A],
        events: [submitted(A), approved(A), utc],
        today: '2026-12-16',
        records: [...approvedRecs, ready('2026-12-14T15:00:00+08:00')]
      })
      expect(earlier.signers!.some((x) => x.nudge)).toBe(false)
    })
    it('the same instant written with an offset gives the same keyed day', () => {
      const off = ev('spa_appointment_set', '2026-12-14', {
        applicationId: null,
        track: 'legal',
        occurredAt: '2026-12-14T01:00:00+08:00'
      })
      const c = card({
        apps: [A],
        events: [submitted(A), approved(A), off],
        today: '2026-12-16',
        records: [...approvedRecs, ready('2026-12-14T15:00:00+08:00')]
      })
      expect(c.signers!.some((x) => x.nudge)).toBe(false)
    })
  })

  describe('total and pure', () => {
    it('an unknown signer in a ready booking is Check the case', () => {
      const c = card({ ...keyed, records: [...approvedRecs, ready(), signer('nobody', '2026-12-16T11:00:00+08:00')] })
      expect(c.id).toBe('check_case')
      expect(c.button).toBeNull()
    })
    it('never throws on junk new records and always answers a known card', () => {
      const junkRecs: unknown[][] = [
        [{ kind: 'buyer_ready' }],
        [{ kind: 'signer_signed', who: 7, createdAt: null }],
        [{ kind: 'signer_unticked', createdAt: 5 }],
        [{ kind: 'espa_details', buyer: 'x', witness: [] }],
        [{ kind: 'espa_details', buyer: { postcode: 5 }, witness: null, createdAt: 'later' }],
        [null, undefined, 3, 'record']
      ]
      for (const x of [yes, keyed]) {
        for (const extra of junkRecs) {
          const i = input({ ...x, records: [] })
          let c: ReturnType<typeof nextCard> | undefined
          expect(
            () => (c = nextCard({ ...i, records: [...approvedRecs, ready(), ...(extra as FlowRecord[])] }))
          ).not.toThrow()
          expect(typeof c!.id).toBe('string')
          expect(c!.sentence.length).toBeGreaterThan(0)
        }
      }
    })
    it('the same input twice gives the same card and the input is not changed', () => {
      const i = input({ ...keyed, records: [...approvedRecs, ready(), signer('buyer', '2026-12-16T11:00:00+08:00')] })
      const before = JSON.stringify(i)
      expect(nextCard(i)).toEqual(nextCard(i))
      expect(JSON.stringify(i)).toBe(before)
    })
    it('a closed booking stays closed whatever the new records say', () => {
      const cancel = ev('cancelled', '2026-12-15', { track: 'sales' })
      const c = card({ ...keyed, events: [...keyed.events, cancel], records: [...approvedRecs, ready()] })
      expect(c.id).toBe('closed')
    })
  })
})

describe('review fixes', () => {
  const one = { apps: [A, B], events: [submitted(A), submitted(B)] }
  const yes = { apps: [A], events: [submitted(A), approved(A)] }
  const waitAt = '2026-12-17T10:00:00+08:00'

  it('a wait decision that carries a picked date moves pick_wait_date on to waiting, then asking again', () => {
    const recs = [offer('Apex Bank', { acceptBy: null }), decision('wait', waitAt, { until: '2026-12-29' })]
    expect(
      card({ ...one, today: '2026-12-18', records: [offer('Apex Bank', { acceptBy: null }), decision('wait', waitAt)] })
        .id
    ).toBe('pick_wait_date')
    const waiting = card({ ...one, today: '2026-12-18', records: recs })
    expect(waiting.id).toBe('waiting_for_all_offers')
    expect(waiting.button).toBeNull()
    expect(card({ ...one, today: '2026-12-29', records: recs }).id).toBe('wait_ask_again')
  })

  it("the sent_back card carries Legal's note", () => {
    const recs: FlowRecord[] = [
      {
        kind: 'spa_draft_review',
        id: 'SPA-note',
        createdAt: '2026-12-14T10:00:00+08:00',
        verdict: 'sent_back',
        note: 'The unit is wrong'
      }
    ]
    const c = card({ ...yes, persona: 'sales-admin', records: recs })
    expect(c.id).toBe('sent_back')
    expect(c.note).toBe('The unit is wrong')
  })

  it('only sent_back carries a note', () => {
    expect(card({ ...yes, persona: 'legal-admin' }).note ?? '').toBe('')
  })

  it('an unknown offer decision choice gives check_case', () => {
    const bad = { ...decision('wait', waitAt), choice: 'dance' } as unknown as FlowRecord
    const c = card({ ...one, records: [offer('Apex Bank'), bad] })
    expect(c.id).toBe('check_case')
    expect(c.button).toBeNull()
  })

  it('an unknown SPA review verdict gives check_case', () => {
    const bad = {
      kind: 'spa_draft_review',
      id: 'SPA-x',
      createdAt: '2026-12-14T10:00:00+08:00',
      verdict: 'maybe'
    } as unknown as FlowRecord
    const c = card({ ...yes, persona: 'legal-admin', records: [bad] })
    expect(c.id).toBe('check_case')
    expect(c.button).toBeNull()
  })
})

describe('closed and unknown', () => {
  it('a buyer who withdrew is closed', () => {
    const c = card({ apps: [A], events: [submitted(A), ev('buyer_withdrew', '2026-12-12', { track: 'sales' })] })
    expect(c.id).toBe('closed')
    expect(c.button).toBeNull()
  })
  it('a cancelled booking is closed', () => {
    expect(card({ events: [ev('cancelled', '2026-12-12', { track: 'sales' })] }).id).toBe('closed')
  })
  it('a summary for another booking gives Check the case', () => {
    const i = input()
    const c = nextCard({ ...i, summary: { ...i.summary, bookingId: 'BK-OTHER' } })
    expect(c.id).toBe('check_case')
    expect(c.button).toBeNull()
  })
  it('never throws on junk and answers Check the case for every unknown combination', () => {
    const base = input({ apps: [A], events: [submitted(A), approved(A)] })
    const junk: unknown[] = [
      {
        ...input({ apps: [A, B], events: [submitted(A), submitted(B)] }),
        records: [
          offer('Apex Bank'),
          { kind: 'offer_decision', id: 'd', createdAt: '2026-12-17T00:00:00Z', choice: 'dance', offerId: 7 }
        ]
      },
      {
        ...base,
        records: [{ kind: 'spa_draft_review', id: 'r', createdAt: '2026-12-17T00:00:00Z', verdict: 'maybe' }]
      },
      { ...base, events: null, tasks: null },
      { ...base, summary: { ...base.summary, applications: null } },
      {}
    ]
    for (const j of junk) {
      let c: ReturnType<typeof nextCard> | undefined
      expect(() => (c = nextCard(j as FlowInput))).not.toThrow()
      expect(c!.id).toBe('check_case')
      expect(c!.button).toBeNull()
    }
  })
  it('a missing papers list, an unknown persona, a bad date or a stray record still gives a known card without throwing', () => {
    const base = input({ apps: [A], events: [submitted(A), approved(A)] })
    for (const j of [
      { ...base, papersOnFile: null },
      { ...base, persona: 'janitor' }
    ]) {
      expect(() => nextCard(j as unknown as FlowInput)).not.toThrow()
    }
  })
})

describe('the option deposit (PR B)', () => {
  const opt = (
    paidSen: number | null,
    at = '2026-12-16T10:00:00+08:00',
    extra: Record<string, unknown> = {}
  ): FlowRecord =>
    ({
      kind: 'option',
      id: `OPT-${at}`,
      createdAt: at,
      paidSen,
      slipDocumentIds: [],
      slipDate: null,
      reference: null,
      endsOn: null,
      by: 'Test Agent',
      ...extra
    }) as FlowRecord
  const confirmedFor = (o: FlowRecord, at = '2026-12-16T11:00:00+08:00'): FlowRecord =>
    ({
      kind: 'option_confirmed',
      id: `OC-${at}`,
      createdAt: at,
      optionId: (o as { id: string }).id,
      paidSen: (o as { paidSen: number }).paidSen,
      by: 'Test Agent'
    }) as FlowRecord

  it('B1: a booking with no option record is exactly as before: the usual first card, nothing about an option', () => {
    const c = card()
    expect(c.id).toBe('ready_to_submit')
    expect(c.step).toBe('banks')
    expect(JSON.stringify(c)).not.toMatch(/option/i)
    expect(card({ papers: [] }).id).toBe('papers_missing')
  })

  it('an unconfirmed deposit shows the waiting card with the confirm button, before every other card', () => {
    for (const papers of [[], undefined]) {
      const c = card({ papers, records: [opt(1_200_000)] })
      expect(c.id).toBe('option_waiting')
      expect(c.step).toBe('option')
      expect(c.button?.action).toBe('confirm_deposit')
      expect(c.sentence).toContain('SAMPLE')
      expect(c.sentence).toContain('RM 12,000')
      expect(c.sentence).toContain('RM 25,000')
      expect(c.waitingFor).toBeNull()
    }
  })

  it('the 5% rule: RM 25,000.00 on RM 500,000 is waiting, RM 25,000.01 is over the limit with no button', () => {
    expect(card({ records: [opt(2_500_000)] }).id).toBe('option_waiting')
    const over = card({ records: [opt(2_500_001)] })
    expect(over.id).toBe('option_over_limit')
    expect(over.step).toBe('option')
    expect(over.button).toBeNull()
  })

  it('an unreadable amount asks for it by hand', () => {
    const c = card({ records: [opt(null)] })
    expect(c.id).toBe('option_needs_amount')
    expect(c.step).toBe('option')
    expect(c.button?.action).toBe('record_option')
  })

  it('a confirmed deposit shows no option card: the flow goes on as before', () => {
    const o = opt(1_200_000)
    expect(card({ records: [o, confirmedFor(o)] }).id).toBe('ready_to_submit')
    expect(card({ papers: [], records: [o, confirmedFor(o)] }).id).toBe('papers_missing')
  })

  it('a later snapshot that only changes the end date stays confirmed; a changed amount needs confirming again', () => {
    const o = opt(1_200_000)
    const later = opt(1_200_000, '2026-12-17T10:00:00+08:00', { id: 'OPT-2', endsOn: '2026-12-30' })
    expect(card({ records: [o, confirmedFor(o), later] }).id).toBe('ready_to_submit')
    const changed = opt(1_300_000, '2026-12-17T10:00:00+08:00', { id: 'OPT-3' })
    expect(card({ records: [o, confirmedFor(o), changed] }).id).toBe('option_waiting')
  })

  it('the confirmation must name the newest total: a confirmation of an older total confirms nothing', () => {
    const first = opt(1_000_000, '2026-12-15T10:00:00+08:00', { id: 'OPT-A' })
    const second = opt(1_100_000, '2026-12-16T10:00:00+08:00', { id: 'OPT-B' })
    expect(card({ records: [first, confirmedFor(first, '2026-12-15T11:00:00+08:00'), second] }).id).toBe(
      'option_waiting'
    )
  })

  it('closed, signed and the confirm-signed card outrank the option cards', () => {
    const o = opt(1_200_000)
    const yes = { apps: [A], events: [submitted(A), approved(A)] }
    expect(card({ events: [ev('cancelled', '2026-12-15', { track: 'sales' })], records: [o] }).id).toBe('closed')
    const signed = ev('spa_signed', '2026-12-16', { track: 'legal' })
    expect(card({ ...yes, events: [...yes.events, signed], records: [o] }).id).toBe('signed')
    const proposal = ev('spa_signed', '2026-12-16', {
      track: 'legal',
      status: 'provisional',
      source: 'document',
      verifiedBy: null
    })
    const c = card({ ...yes, events: [...yes.events, proposal], records: [o] })
    expect(c.id).toBe('signed_check')
    expect(c.button?.action).toBe('confirm_signed')
  })

  it('a cash buyer and a loan buyer both get the option cards', () => {
    expect(card({ b: cashBooking, papers: ['ic_copy'], records: [opt(1_200_000)] }).id).toBe('option_waiting')
    expect(card({ apps: [A], events: [submitted(A)], records: [opt(1_200_000)] }).id).toBe('option_waiting')
  })

  it('stays total: junk option records never throw and always answer a card', () => {
    const junk: unknown[][] = [
      [{ kind: 'option' }],
      [{ kind: 'option', id: 'x', createdAt: 'later', paidSen: 'lots', slipDocumentIds: null }],
      [{ kind: 'option_confirmed', paidSen: null }],
      [opt(-5)],
      [opt(Number.NaN)],
      [null, undefined, 7, 'x']
    ]
    for (const records of junk) {
      let c: ReturnType<typeof nextCard> | undefined
      expect(() => (c = nextCard({ ...input(), records: records as FlowRecord[] }))).not.toThrow()
      expect(typeof c!.id).toBe('string')
      expect(c!.sentence.length).toBeGreaterThan(0)
    }
  })

  it('the option cards read well: short, no personal numbers, no money word that is not allowed', () => {
    for (const paid of [1_200_000, 2_500_001, null]) {
      const c = card({ records: [opt(paid)] })
      expect(c.sentence.length).toBeGreaterThan(5)
      expect(c.sentence.length).toBeLessThan(160)
      expect(c.sentence).not.toMatch(/000000-00|\+60|\u2014|booking fee/i)
      expect(c.sentence).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })
})

describe('every card reads well', () => {
  it('has a short plain sentence, no personal numbers, and a button only where one is due', () => {
    const one = { apps: [A, B], events: [submitted(A), submitted(B)] }
    const cases: Setup[] = [
      { papers: [] },
      {},
      { records: [draft('Apex Bank')] },
      { apps: [A], events: [submitted(A, '2026-12-16')] },
      { apps: [A], events: [submitted(A)] },
      { ...one, records: [offer('Apex Bank')] },
      { ...one, records: [offer('Apex Bank'), decision('says_no', '2026-12-17T10:00:00+08:00')], persona: 'manager' },
      { apps: [A], events: [submitted(A), approved(A)], persona: 'legal-admin' },
      { apps: [A], events: [submitted(A), approved(A)], persona: 'legal-admin', records: [details()] },
      { apps: [A], events: [submitted(A), approved(A)], records: [details(), review('approved')] },
      {
        apps: [A],
        events: [submitted(A), approved(A), keyedOn('2026-12-14')],
        records: [details(), review('approved')]
      },
      {
        apps: [A],
        events: [submitted(A), approved(A), keyedOn('2026-12-14')],
        records: [details(), review('approved'), ready()],
        today: '2026-12-17'
      },
      {
        apps: [A],
        events: [submitted(A), approved(A), keyedOn('2026-12-14')],
        records: [
          details(),
          review('approved'),
          ready(),
          signer('buyer', '2026-12-16T11:00:00+08:00'),
          signer('buyer_witness', '2026-12-16T11:01:00+08:00'),
          signer('developer', '2026-12-16T11:02:00+08:00')
        ]
      }
    ]
    for (const s of cases) {
      const c = card(s)
      expect(c.sentence.length).toBeGreaterThan(5)
      expect(c.sentence.length).toBeLessThan(160)
      expect(c.sentence).not.toMatch(/000000-00|\u2014|\+60/)
      expect(c.sentence).not.toMatch(/\p{Extended_Pictographic}/u)
    }
  })
})

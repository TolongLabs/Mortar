/**
 * B3 sure rule (AC-B5). `decide` is pure: given a reading and the bookings the
 * uploader may see, it returns auto, proposal or no_match. Synthetic data only.
 */
import { describe, expect, test } from 'vitest'
import { canUndo, decide, type Reading, type VisibleBooking } from '../index'
import type { Booking, CaseEvent, CaseSummary, LoanApplication, Persona } from '../types'

const booking = (n: number, ic: string, over: Partial<Booking> = {}): Booking => ({
  id: `BK-90${n}`,
  project: 'Aster Heights',
  unit: `A-12-0${n}`,
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: {
    name: `Test Buyer ${n}`,
    ic,
    phone: `+60 00-000 900${n}`,
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates',
  ...over
})

const summary = (b: Booking, over: Partial<CaseSummary> = {}): CaseSummary =>
  ({
    bookingId: b.id,
    stage: 'loan_applied',
    spaSigned: false,
    unknown: false,
    buyerWithdrew: false,
    applications: [],
    ...over
  }) as CaseSummary

const event = (b: Booking, over: Partial<CaseEvent> = {}): CaseEvent => ({
  id: `EV-${b.id}-${Math.random().toString(36).slice(2, 7)}`,
  bookingId: b.id,
  applicationId: null,
  track: 'sales',
  kind: 'booked',
  occurredAt: '2026-09-02T10:00:00+08:00',
  recordedAt: '2026-09-02T10:00:00+08:00',
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null,
  ...over
})

const visible = (
  b: Booking,
  apps: LoanApplication[] = [],
  over: Partial<CaseSummary> = {},
  events: CaseEvent[] = [event(b)]
): VisibleBooking => ({
  booking: b,
  applications: apps,
  events,
  summary: summary(b, {
    applications: apps.map((a) => ({ id: a.id, bank: a.bank, status: 'documents_pending' })),
    ...over
  })
})

const app = (b: Booking, bank: string, n = 1): LoanApplication => ({
  id: `APP-${b.id}-${n}`,
  bookingId: b.id,
  bank,
  banker: 'Kelvin Teo'
})

const IC = '000000-00-9001'
const reading = (over: Partial<Reading> = {}): Reading => ({
  ics: [{ value: IC, confidence: 'high' }],
  name: null,
  unit: null,
  docType: { value: 'payslip', confidence: 'high' },
  bank: null,
  dates: [],
  appointmentDate: null,
  ...over
})

/** Who is uploading and whether the AI backup produced the reading. */
const ctx = (over: { persona?: Persona; ai?: boolean } = {}) => ({
  persona: 'sales-admin' as Persona,
  ai: false,
  ...over
})

const b1 = booking(1, IC)
const signedSpa = () => reading({ docType: { value: 'signed_spa', confidence: 'high' } })

describe('automatic: all six conditions hold', () => {
  test('signed SPA -> spa_signed, for a person to confirm', () => {
    const d = decide(signedSpa(), [visible(b1)], ctx())
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    expect(d.reasons).toEqual(['A person confirms every SPA signing.'])
    expect(d.bookingId).toBe(b1.id)
    expect(d.event.kind).toBe('spa_signed')
  })

  test.each([
    ['payslip', 'payslip'],
    ['epf_statement', 'epf_statement'],
    ['bank_statement', 'bank_statement'],
    ['ic_copy', 'ic_copy'],
    ['employment_letter', 'employment_letter'],
    ['tax_form', 'tax_form']
  ] as const)('buyer document %s -> documents_received with document=%s', (type, document) => {
    const d = decide(reading({ docType: { value: type, confidence: 'high' } }), [visible(b1)], ctx())
    expect(d.kind).toBe('auto')
    if (d.kind !== 'auto') return
    expect(d.event.kind).toBe('documents_received')
    expect(d.event.document).toBe(document)
  })

  test('letter of offer from the bank of exactly one application -> loan_approved on it', () => {
    const apps = [app(b1, 'Apex Bank'), app(b1, 'Crestline Bank', 2)]
    const d = decide(
      reading({
        docType: { value: 'letter_of_offer', confidence: 'high' },
        bank: { value: '  APEX bank ', confidence: 'high' }
      }),
      [visible(b1, apps)],
      ctx()
    )
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    expect(d.reasons).toContain('A person confirms every loan approval.')
    expect(d.event.kind).toBe('loan_approved')
    expect(d.event.applicationId).toBe(apps[0]!.id)
  })

  test('appointment letter with exactly one date -> spa_appointment_set carrying it', () => {
    const d = decide(
      reading({
        docType: { value: 'spa_appointment_letter', confidence: 'high' },
        appointmentDate: { value: '2026-09-25', confidence: 'high' }
      }),
      [visible(b1)],
      ctx()
    )
    expect(d.kind).toBe('auto')
    if (d.kind !== 'auto') return
    expect(d.event.kind).toBe('spa_appointment_set')
    expect(JSON.stringify(d.event)).toContain('2026-09-25')
  })

  test('a name and unit that agree with the booking do not hold it back (case/space-insensitive)', () => {
    const d = decide(
      reading({
        name: { value: '  TEST   buyer 1 ', confidence: 'high' },
        unit: { value: b1.unit, confidence: 'high' }
      }),
      [visible(b1)],
      ctx()
    )
    expect(d.kind).toBe('auto')
  })

  test('other bookings with other ICs do not matter', () => {
    const d = decide(
      reading(),
      [visible(b1), visible(booking(2, '000000-00-9002')), visible(booking(3, '000000-00-9003'))],
      ctx()
    )
    expect(d.kind === 'auto' && d.bookingId).toBe(b1.id)
  })

  test('every persona that can see the booking gets the same answer (visibility is the permission)', () => {
    for (const persona of ['sales-admin', 'loan-admin', 'legal-admin', 'manager'] as const) {
      expect(decide(reading(), [visible(b1)], ctx({ persona })).kind).toBe('auto')
    }
  })

  test('an IC that is not in normalised form never matches', () => {
    const d = decide(reading({ ics: [{ value: '000000009001', confidence: 'high' }] }), [visible(b1)], ctx())
    expect(d.kind).not.toBe('auto')
  })
})

describe('proposal: exactly one candidate booking but not sure', () => {
  test('the AI backup produced the reading -> proposal, even when everything is exact', () => {
    const d = decide(reading(), [visible(b1)], ctx({ ai: true }))
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.bookingId).toBe(b1.id)
  })

  test('a proposal always carries its booking and a complete draft', () => {
    const d = decide(signedSpa(), [visible(b1)], ctx({ ai: true }))
    if (d.kind !== 'proposal') throw new Error('expected a proposal')
    expect(d.event.kind).toBe('spa_signed')
    expect(d.reasons.length).toBeGreaterThan(0)
  })

  test('the name on the document does not match the booking -> proposal', () => {
    const d = decide(reading({ name: { value: 'Somebody Else Entirely', confidence: 'high' } }), [visible(b1)], ctx())
    expect(d.kind).toBe('proposal')
  })

  test('the unit on the document is not the booking unit -> proposal', () => {
    const d = decide(reading({ unit: { value: 'Z-99-99', confidence: 'high' } }), [visible(b1)], ctx())
    expect(d.kind).toBe('proposal')
  })

  test('the same event is already on record (duplicate) -> no_match "already on the booking", never a second event', () => {
    const dup = event(b1, { kind: 'spa_signed', track: 'legal', status: 'confirmed' })
    const d = decide(signedSpa(), [visible(b1, [], {}, [event(b1), dup])], ctx())
    expect(d.kind).toBe('no_match')
    if (d.kind === 'no_match') expect(d.reasons.join(' ')).toMatch(/already on the booking/i)
  })

  test('an IC read from an unclear scan is never automatic: proposal with the reason', () => {
    const d = decide(reading({ ics: [{ value: IC, confidence: 'low' }] }), [visible(b1)], ctx())
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons.join(' ')).toMatch(/unclear scan/i)
  })

  test('a duplicate is judged on kind + application + document: another payslip kind is not a duplicate', () => {
    const had = event(b1, { kind: 'documents_received', document: 'epf_statement', track: 'loan' })
    const d = decide(
      reading({ docType: { value: 'payslip', confidence: 'high' } }),
      [visible(b1, [], {}, [event(b1), had])],
      ctx()
    )
    expect(d.kind).toBe('auto')
  })

  // Open is per track: a confirmed spa_signed closes sales and legal, the loan track stays open.
  const spaSigned = () => {
    const signed = event(b1, { kind: 'spa_signed', track: 'legal' })
    return visible(b1, [app(b1, 'Apex Bank')], { spaSigned: true, stage: 'spa_signed' }, [event(b1), signed])
  }

  test('after a signed SPA, sales and legal updates are never automatic: proposal at most', () => {
    const d = decide(
      reading({
        docType: { value: 'spa_appointment_letter', confidence: 'high' },
        appointmentDate: { value: '2026-09-25', confidence: 'high' }
      }),
      [spaSigned()],
      ctx()
    )
    expect(d.kind).toBe('proposal')
  })

  test('after a signed SPA, loan-track updates stay open: a payslip and a loan agreement can be automatic', () => {
    for (const type of ['payslip', 'loan_agreement_signed'] as const) {
      const d = decide(reading({ docType: { value: type, confidence: 'high' } }), [spaSigned()], ctx())
      expect(d.kind, type).toBe('auto')
    }
  })

  test('a letter of offer after a signed SPA is also on the open loan track', () => {
    const d = decide(
      reading({
        docType: { value: 'letter_of_offer', confidence: 'high' },
        bank: { value: 'Apex Bank', confidence: 'high' }
      }),
      [spaSigned()],
      ctx()
    )
    expect(d.kind).toBe('proposal')
    if (d.kind === 'proposal') expect(d.reasons).toContain('A person confirms every loan approval.')
  })
})

describe('no_match: no single candidate booking or an incomplete event', () => {
  test.each([
    ['cancelled', { stage: 'cancelled' as const }],
    ['lapsed', { stage: 'lapsed' as const }]
  ])('a %s booking is never automatic (no update is accepted on it)', (_n, over) => {
    const d = decide(reading(), [visible(b1, [], over)], ctx())
    expect(d.kind).not.toBe('auto')
  })

  test('two visible bookings share the IC -> no single candidate -> no_match, never auto', () => {
    const d = decide(reading(), [visible(b1), visible(booking(2, IC))], ctx())
    expect(d.kind).toBe('no_match')
  })

  test('two different ICs in the document pointing at two bookings -> no_match', () => {
    const b2 = booking(2, '000000-00-9002')
    const d = decide(
      reading({
        ics: [
          { value: IC, confidence: 'high' },
          { value: '000000-00-9002', confidence: 'high' }
        ]
      }),
      [visible(b1), visible(b2)],
      ctx()
    )
    expect(d.kind).toBe('no_match')
  })

  test('no IC read: name and unit alone never make a candidate', () => {
    const d = decide(
      reading({
        ics: [],
        unit: { value: b1.unit, confidence: 'high' },
        name: { value: b1.buyer.name, confidence: 'high' }
      }),
      [visible(b1)],
      ctx()
    )
    expect(d.kind).toBe('no_match')
  })

  test('document type unknown, or read with low confidence (several types) -> no_match', () => {
    for (const docType of [null, { value: 'signed_spa' as const, confidence: 'low' as const }]) {
      expect(decide(reading({ docType }), [visible(b1)], ctx()).kind).toBe('no_match')
    }
  })

  test.each([
    ['bank missing', null, [app(b1, 'Apex Bank')]],
    [
      'bank matches two applications',
      { value: 'Apex Bank', confidence: 'high' as const },
      [app(b1, 'Apex Bank', 1), app(b1, 'apex bank ', 2)]
    ]
  ])('letter of offer: %s -> the draft cannot be completed -> no_match', (_n, bank, apps) => {
    const d = decide(
      reading({ docType: { value: 'letter_of_offer', confidence: 'high' }, bank }),
      [visible(b1, apps)],
      ctx()
    )
    expect(d.kind).toBe('no_match')
  })

  test.each([
    ['no application at that bank', [app(b1, 'Apex Bank')]],
    ['no application at all', []]
  ])('letter of offer that came early (%s) -> kept on the booking until the bank is recorded', (_n, apps) => {
    const letter = reading({
      docType: { value: 'letter_of_offer', confidence: 'high' },
      bank: { value: 'Zenith Bank', confidence: 'high' }
    })
    expect(decide(letter, [visible(b1, apps)], ctx())).toEqual({
      kind: 'waiting',
      bookingId: b1.id,
      waitingFor: 'the loan application to Zenith Bank'
    })
    const later = decide(letter, [visible(b1, [...apps, app(b1, 'Zenith Bank', 9)])], ctx())
    expect(later.kind).toBe('proposal')
    if (later.kind === 'proposal') expect(later.reasons).toContain('A person confirms every loan approval.')
  })

  test.each([
    'We still need the latest payslip before we can decide.',
    'Tolong hantar slip gaji terkini.',
    'Payslip not received yet.'
  ])('a pasted message asking for a paper is a request, not a receipt: %s', (text) => {
    const apps = [app(b1, 'Apex Bank', 1), app(b1, 'Zenith Bank', 2)]
    const d = decide(
      reading({
        docType: { value: 'payslip', confidence: 'high' },
        bank: { value: 'Zenith Bank', confidence: 'high' }
      }),
      [visible(b1, apps)],
      { ...ctx(), pasted: text }
    )
    expect(d).toMatchObject({
      kind: 'proposal',
      event: { kind: 'documents_requested', document: 'payslip', applicationId: apps[1].id }
    })
  })

  test('a pasted message that hands over a paper stays a receipt', () => {
    const d = decide(reading({ docType: { value: 'payslip', confidence: 'high' } }), [visible(b1)], {
      ...ctx(),
      pasted: 'Here is my August payslip.'
    })
    expect(d).toMatchObject({ kind: 'proposal', event: { kind: 'documents_received', document: 'payslip' } })
  })

  test('appointment letter without one clear date -> no_match', () => {
    for (const appointmentDate of [null, { value: '2026-09-25', confidence: 'low' as const }]) {
      const d = decide(
        reading({ docType: { value: 'spa_appointment_letter', confidence: 'high' }, appointmentDate }),
        [visible(b1)],
        ctx()
      )
      expect(d.kind === 'auto').toBe(false)
    }
  })
})

describe('visibility: only bookings the uploader may see are ever considered', () => {
  test('IC belongs only to a booking that is not in the visible list -> no_match', () => {
    expect(decide(reading(), [visible(booking(2, '000000-00-9002'))], ctx()).kind).toBe('no_match')
  })

  test('no_match reasons say nothing about other bookings (no leak)', () => {
    const hidden = booking(7, IC, { unit: 'Z-99-99' })
    const d = decide(reading(), [visible(booking(2, '000000-00-9002'))], ctx())
    const text = JSON.stringify(d).toLowerCase()
    for (const secret of [hidden.id, hidden.unit, hidden.buyer.name, 'another booking', 'other booking', 'exists'])
      expect(text).not.toContain(secret.toLowerCase())
  })

  test('empty visible list and a reading with no identity -> no_match', () => {
    expect(decide(reading(), [], ctx()).kind).toBe('no_match')
    expect(decide(reading({ ics: [], name: null, unit: null }), [visible(b1)], ctx()).kind).toBe('no_match')
  })
})

describe('decide never mutates its input', () => {
  test('inputs are unchanged after a decision', () => {
    const r = reading()
    const v = [visible(b1)]
    const before = JSON.stringify({ r, v })
    decide(r, v, ctx())
    expect(JSON.stringify({ r, v })).toBe(before)
  })
})

describe('canUndo (AC-B6, pure)', () => {
  const auto = event(b1, { kind: 'spa_signed', track: 'legal', source: 'document', status: 'confirmed' })
  const appliedAt = '2026-12-08T04:00:00.000Z'
  const at = (ms: number) => new Date(Date.parse(appliedAt) + ms)
  const args = (over: Partial<Parameters<typeof canUndo>[0]> = {}): Parameters<typeof canUndo>[0] => ({
    event: auto,
    laterEvents: [],
    autoAppliedAt: appliedAt,
    now: at(60_000),
    actor: { name: 'Nurul Aina', persona: 'sales-admin' },
    uploadedBy: 'Nurul Aina',
    ...over
  })
  const H = 3600_000

  test('inside 24 hours: ok', () => {
    expect(canUndo(args()).ok).toBe(true)
    expect(canUndo(args({ now: at(24 * H - 1000) })).ok).toBe(true)
  })

  test('after 24 hours: refused with a plain reason', () => {
    for (const now of [at(24 * H + 1000), at(72 * H)]) {
      const r = canUndo(args({ now }))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toMatch(/24/)
    }
  })

  test('already undone, or never confirmed: refused', () => {
    for (const status of ['superseded', 'provisional', 'disputed'] as const) {
      expect(canUndo(args({ event: { ...auto, status } })).ok).toBe(false)
    }
  })

  test('a later confirmed event on the same track depends on it: refused', () => {
    const later = event(b1, { id: 'EV-later', kind: 'spa_appointment_set', track: 'legal' })
    const r = canUndo(args({ laterEvents: [later] }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(10)
  })

  test('later events that do not depend on it do not block: other track, superseded, provisional', () => {
    const others = [
      event(b1, { id: 'E1', kind: 'documents_received', track: 'loan' }),
      event(b1, { id: 'E2', kind: 'spa_appointment_set', track: 'legal', status: 'superseded' }),
      event(b1, { id: 'E3', kind: 'spa_appointment_set', track: 'legal', status: 'provisional' })
    ]
    expect(canUndo(args({ laterEvents: others })).ok).toBe(true)
  })

  test('a later confirmed loan agreement, disbursal, cancel or lapse blocks undoing spa_signed', () => {
    for (const kind of ['loan_agreement_signed', 'disbursed', 'cancelled', 'lapsed'] as const) {
      const later = event(b1, { id: 'EV-x', kind, track: kind === 'cancelled' || kind === 'lapsed' ? 'sales' : 'loan' })
      expect(canUndo(args({ laterEvents: [later] })).ok).toBe(false)
    }
  })

  test('an unparseable autoAppliedAt refuses undo', () => {
    expect(canUndo(args({ autoAppliedAt: 'not a date' })).ok).toBe(false)
  })

  test('does not mutate its arguments', () => {
    const a = args({ laterEvents: [event(b1, { id: 'E9', track: 'loan' })] })
    const before = JSON.stringify(a)
    canUndo(a)
    expect(JSON.stringify(a)).toBe(before)
  })
})

describe('documents_received duplicate ignores the application (review B2 #9)', () => {
  test('an existing documents_received with an applicationId still counts as a duplicate', () => {
    const apps = [app(b1, 'Maybank')]
    const prior = event(b1, {
      id: 'EV-p',
      kind: 'documents_received',
      track: 'loan',
      applicationId: apps[0].id,
      document: 'payslip',
      status: 'confirmed'
    })
    const d = decide(
      reading({ docType: { value: 'payslip', confidence: 'high' } }),
      [visible(b1, apps, {}, [event(b1), prior])],
      ctx()
    )
    expect(d.kind).toBe('no_match')
  })
})

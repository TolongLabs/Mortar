import { describe, expect, it } from 'vitest'
import { forecastInsights } from '../index'
import type { Booking, CaseEvent, Dataset, EvidenceStatus, EventKind, LoanApplication, Track } from '../types'

const AS_OF = '2026-10-31'

function booking(id: string, bookingDate = '2026-10-01', priceRm = 500000): Booking {
  return {
    id,
    project: 'Test Project',
    unit: id,
    priceRm,
    bookingDate,
    buyer: {
      name: `Private Buyer ${id}`,
      ic: `000000-00-${id.slice(-4).padStart(4, '0')}`,
      phone: '+60 00-000 0000',
      age: 36,
      grossMonthlyIncomeRm: 20000,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Test Chambers'
  }
}

function event(
  id: string,
  bookingId: string,
  kind: EventKind,
  date: string,
  options: {
    applicationId?: string | null
    recordedDate?: string
    status?: EvidenceStatus
    note?: string | null
    document?: CaseEvent['document']
    time?: string
    seq?: number
    track?: Track
  } = {}
): CaseEvent {
  const track =
    options.track ??
    (kind.startsWith('loan_') || kind.startsWith('documents_') || kind === 'valuation_shortfall'
      ? 'loan'
      : kind.startsWith('spa_') || kind === 'loan_agreement_signed' || kind === 'disbursed'
        ? 'legal'
        : 'sales')
  const time = options.time ?? '09:00'
  return {
    id,
    bookingId,
    applicationId: options.applicationId ?? null,
    track,
    kind,
    occurredAt: `${date}T${time}:00+08:00`,
    recordedAt: `${options.recordedDate ?? date}T${time}:00+08:00`,
    reportedBy: 'Test Agent',
    verifiedBy: 'Test Agent',
    status: options.status ?? 'confirmed',
    source: 'staff',
    messageId: null,
    document: options.document ?? null,
    note: options.note ?? null,
    ...(options.seq === undefined ? {} : { seq: options.seq })
  }
}

function dataset(bookings: Booking[], applications: LoanApplication[] = [], events: CaseEvent[] = []): Dataset {
  return { bookings, applications, events }
}

/** Two rejected-then-cancelled, one withdrawn-then-lapsed, one with no signal at all. */
function scenario(extra: CaseEvent[] = []) {
  const rej1 = booking('BK-REJ-1', '2026-10-01', 500000)
  const rej2 = booking('BK-REJ-2', '2026-10-01', 700000)
  const wd = booking('BK-WD', '2026-10-01', 600000)
  const none = booking('BK-NONE', '2026-10-01', 200000)
  const events = [
    event('EV-R1-A', rej1.id, 'loan_rejected', '2026-10-05'),
    event('EV-R1-X', rej1.id, 'cancelled', '2026-10-11'), // held 10 days
    event('EV-R2-A', rej2.id, 'loan_rejected', '2026-10-04'),
    event('EV-R2-X', rej2.id, 'cancelled', '2026-10-21'), // held 20 days
    event('EV-W-A', wd.id, 'buyer_withdrew', '2026-10-08'),
    event('EV-W-X', wd.id, 'lapsed', '2026-10-31'), // held 30 days
    event('EV-N-X', none.id, 'cancelled', '2026-10-06'), // held 5 days
    ...extra
  ]
  return { bookings: [rej1, rej2, wd, none], events }
}

describe('forecastInsights exit causes (A41)', () => {
  it('names the confirmed cause of every exit by the stated root-cause order', () => {
    const { bookings, events } = scenario()
    const { exits } = forecastInsights(dataset(bookings, [], events), AS_OF)
    const causeOf = (id: string) => exits.rows.find((r) => r.bookingId === id)?.cause
    expect(causeOf('BK-REJ-1')).toBe('Loan Rejected')
    expect(causeOf('BK-REJ-2')).toBe('Loan Rejected')
    expect(causeOf('BK-WD')).toBe('Buyer Withdrew')
    expect(causeOf('BK-NONE')).toBe('No Signal Recorded')
  })

  it('summarises causes with count, booked value, share of value and unit-days held', () => {
    const { bookings, events } = scenario()
    const { exits } = forecastInsights(dataset(bookings, [], events), AS_OF)
    const byCause = new Map(exits.causes.map((c) => [c.cause, c]))
    expect(exits.causes).toHaveLength(3)
    expect(byCause.get('Loan Rejected')).toMatchObject({ count: 2, valueRm: 1200000, unitDaysHeld: 30 })
    expect(byCause.get('Buyer Withdrew')).toMatchObject({ count: 1, valueRm: 600000, unitDaysHeld: 30 })
    expect(byCause.get('No Signal Recorded')).toMatchObject({ count: 1, valueRm: 200000, unitDaysHeld: 5 })
    expect(byCause.get('Loan Rejected')!.share).toBeCloseTo(1200000 / 2000000, 6)
    expect(exits.causes.reduce((sum, c) => sum + c.share, 0)).toBeCloseTo(1, 6)
  })

  it('totals the unit-days held off market and keeps the median and counts it already had', () => {
    const { bookings, events } = scenario()
    const { exits } = forecastInsights(dataset(bookings, [], events), AS_OF)
    expect(exits.unitDaysHeld).toBe(65)
    expect(exits).toMatchObject({ count: 4, cancelledCount: 3, lapsedCount: 1, valueRm: 2000000 })
  })

  it('ignores evidence recorded or dated after the data date when naming a cause', () => {
    const { bookings, events } = scenario([
      // A rejection that has not happened yet at AS_OF must not become BK-NONE's cause.
      event('EV-N-LATE', 'BK-NONE', 'loan_rejected', '2026-11-05'),
      // Recorded after AS_OF though dated before it: also not yet known.
      event('EV-N-LATE2', 'BK-NONE', 'buyer_withdrew', '2026-10-03', { recordedDate: '2026-11-02' })
    ])
    const { exits } = forecastInsights(dataset(bookings, [], events), AS_OF)
    expect(exits.rows.find((r) => r.bookingId === 'BK-NONE')?.cause).toBe('No Signal Recorded')
  })

  it('ignores provisional and superseded events when naming a cause', () => {
    const { bookings, events } = scenario([
      event('EV-N-PROV', 'BK-NONE', 'loan_rejected', '2026-10-04', { status: 'provisional' }),
      event('EV-N-SUP', 'BK-NONE', 'buyer_withdrew', '2026-10-04', { status: 'superseded' })
    ])
    const { exits } = forecastInsights(dataset(bookings, [], events), AS_OF)
    expect(exits.rows.find((r) => r.bookingId === 'BK-NONE')?.cause).toBe('No Signal Recorded')
  })

  it('reports empty cause totals when nothing exited', () => {
    const { exits } = forecastInsights(dataset([booking('BK-LIVE')], [], []), AS_OF)
    expect(exits.causes).toEqual([])
    expect(exits.unitDaysHeld).toBe(0)
  })
})

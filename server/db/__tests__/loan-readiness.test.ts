/**
 * Loan Readiness database & mapper tests: nullable booking columns, idempotent
 * schema migration (real Postgres via TEST_DATABASE_URL, skipped when absent),
 * and rowToBooking mapping.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, CaseEvent } from '@mortar/core'
import { createDatabase } from '../index'
import { rowToBooking } from '../mappers'
import { addDemoData, applySchema } from '../reset'

const URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

const BASE_ROW = {
  id: 'BK-9901',
  project: 'Aster Heights',
  unit: 'A-12-03',
  price_rm: 650000,
  booking_date: '2026-09-02',
  created_at: null,
  buyer: {
    name: 'SAMPLE BUYER A',
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    age: 32,
    grossMonthlyIncomeRm: 8500,
    monthlyCommitmentsRm: 500,
    propertiesOwned: 0
  },
  sales_owner: 'Nurul Aina',
  loan_owner: 'Tan Mei Ling',
  legal_firm: 'Khor & Associates'
}

describe('rowToBooking Loan Readiness mapping', () => {
  test('maps null Loan Readiness columns as unset/null without error', () => {
    const booking = rowToBooking({
      ...BASE_ROW,
      financing: null,
      bank_applied: null,
      pre_approval: null
    })
    expect(booking.financing ?? null).toBeNull()
    expect(booking.bankApplied ?? null).toBeNull()
    expect(booking.preApproval ?? null).toBeNull()
  })

  test('maps stored Loan Readiness columns onto Booking', () => {
    const booking = rowToBooking({
      ...BASE_ROW,
      financing: 'bank_loan',
      bank_applied: 'Panel Bank A',
      pre_approval: 'not_yet'
    })
    expect(booking.financing).toBe('bank_loan')
    expect(booking.bankApplied).toBe('Panel Bank A')
    expect(booking.preApproval).toBe('not_yet')
  })
})

describe.skipIf(!URL)('Loan Readiness in Postgres', () => {
  const sql = URL ? new SQL(URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const createdIds: string[] = []
  let importId = ''

  beforeAll(async () => {
    await applySchema(sql)
    await addDemoData(sql)
  })

  afterAll(async () => {
    if (createdIds.length > 0) {
      await sql`delete from bookings where id in ${sql(createdIds)}`
    }
    if (importId) {
      await sql`delete from imports where id = ${importId}`
    }
    await sql.end()
  })

  test('applySchema runs idempotently and preserves existing bookings with null Loan Readiness columns', async () => {
    const before = await sql`select count(*)::int as n from bookings`
    await applySchema(sql)
    const after = await sql`select count(*)::int as n from bookings`
    expect(after[0]!.n).toBe(before[0]!.n)

    const cols = await sql`
      select column_name, is_nullable
      from information_schema.columns
      where table_name = 'bookings'
        and column_name in ('financing', 'bank_applied', 'pre_approval')
      order by column_name
    `
    expect(cols).toHaveLength(3)
    for (const c of cols) expect(c.is_nullable).toBe('YES')
  })

  test('importBookings stores nullable Loan Readiness fields and returns them on getBooking and snapshot', async () => {
    importId = `IMP-LR-${Date.now()}`
    const drafts: BookingDraft[] = [
      {
        project: 'Aster Heights',
        unit: 'B-18-01',
        priceRm: 680000,
        bookingDate: '2026-09-05',
        buyer: {
          name: 'SAMPLE BUYER B',
          ic: '000000-00-0002',
          phone: '+60 00-000 0002',
          age: 34,
          grossMonthlyIncomeRm: 9200,
          monthlyCommitmentsRm: 400,
          propertiesOwned: 0
        },
        salesOwner: 'Nurul Aina',
        loanOwner: 'Tan Mei Ling',
        legalFirm: 'Khor & Associates',
        financing: 'bank_loan',
        bankApplied: 'Panel Bank A',
        preApproval: 'not_yet'
      },
      {
        project: 'Aster Heights',
        unit: 'B-18-02',
        priceRm: 640000,
        bookingDate: '2026-09-05',
        buyer: {
          name: 'SAMPLE BUYER C',
          ic: '000000-00-0003',
          phone: '+60 00-000 0003',
          age: 29,
          grossMonthlyIncomeRm: 7800,
          monthlyCommitmentsRm: 0,
          propertiesOwned: 0
        },
        salesOwner: 'Nurul Aina',
        loanOwner: 'Tan Mei Ling',
        legalFirm: 'Khor & Associates'
      }
    ]

    const bookedEvent = (booking: { id: string }): CaseEvent => ({
      id: `EVT-${booking.id}-1`,
      bookingId: booking.id,
      applicationId: null,
      track: 'sales',
      kind: 'booked',
      occurredAt: '2026-09-05T12:00:00+08:00',
      recordedAt: '2026-09-18T12:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    })

    const saved = await db.importBookings(
      { id: importId, source: 'loan-readiness.test', reportedBy: 'Nurul Aina', createdAt: '2026-09-18T12:00:00+08:00' },
      drafts,
      bookedEvent
    )
    createdIds.push(...saved.map((b) => b.id))

    const withFields = await db.getBooking(saved[0]!.id)
    expect(withFields).toMatchObject({
      financing: 'bank_loan',
      bankApplied: 'Panel Bank A',
      preApproval: 'not_yet'
    })

    const withoutFields = await db.getBooking(saved[1]!.id)
    expect(withoutFields?.financing ?? null).toBeNull()
    expect(withoutFields?.bankApplied ?? null).toBeNull()
    expect(withoutFields?.preApproval ?? null).toBeNull()

    const snap = await db.snapshot()
    const inSnap = snap.bookings.find((b) => b.id === saved[0]!.id)
    expect(inSnap).toMatchObject({
      financing: 'bank_loan',
      bankApplied: 'Panel Bank A',
      preApproval: 'not_yet'
    })
  })
})

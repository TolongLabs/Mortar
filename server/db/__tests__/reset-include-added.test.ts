/**
 * #856: `db:reset --include-added` also removes the bookings people added, so a practised demo starts from the
 * seed and the next import is `BK-0141` again. Without the flag they stay. Real database and real routes, no
 * mocks. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema, deleteDemoData, resetDemoData } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const FIRST_IMPORT = 'BK-0141'

const draft: BookingDraft = {
  project: 'Aster Heights',
  unit: 'A-18-06',
  priceRm: 480000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-0888',
    phone: '+60 00-000 0888',
    age: 29,
    grossMonthlyIncomeRm: 8200,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
}

describe.skipIf(!TEST_DATABASE_URL)('db:reset and the bookings people added (#856)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false })
  let cookie = ''

  const importOne = async () => {
    const res = await app.fetch(
      new Request('http://test/api/bookings/import', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ bookings: [draft], reportedBy: 'Nurul Aina', source: 'gin.csv' })
      })
    )
    expect(res?.status).toBe(200)
    return ((await res!.json()) as { bookings: { id: string }[] }).bookings[0].id
  }

  /** Work of every kind a walk leaves on a booking. */
  const walk = async (id: string) => {
    const at = '2026-09-03T10:00:00+08:00'
    await sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, status, source)
      values ('EV-856', ${id}, 'legal', 'spa_signed', ${at}, ${at}, 'Nurul Aina', 'confirmed', 'staff')`
    await sql`insert into documents (id, booking_id, file_name, mime, size, sha256, uploaded_by, uploaded_by_id, uploaded_at)
      values ('DOC-856', ${id}, 'payslip.pdf', 'application/pdf', 1, 'x856', 'Nurul Aina', 'sales-nurul-aina', ${at})`
    await sql`insert into flow_records (id, booking_id, kind, created_at, created_by)
      values ('FR-856', ${id}, 'bank_draft', ${at}, 'Nurul Aina')`
  }
  const left = async () => {
    const [row] = await sql`select
      (select count(*) from bookings where not demo_seed) as bookings,
      (select count(*) from events where id = 'EV-856') as events,
      (select count(*) from documents where id = 'DOC-856') as documents,
      (select count(*) from flow_records where id = 'FR-856') as flow,
      (select count(*) from imports) as imports`
    return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)]))
  }

  beforeAll(async () => {
    await applySchema(sql)
    await deleteDemoData(sql, { includeAdded: true })
    const session = await app.fetch(
      new Request('http://test/api/session', {
        method: 'POST',
        body: JSON.stringify({ profileId: 'sales-nurul-aina' })
      })
    )
    cookie = session?.headers.get('set-cookie')?.split(';')[0] ?? ''
  })
  afterAll(async () => {
    await deleteDemoData(sql, { includeAdded: true })
    await sql.end()
  })

  test('a plain reset keeps an added booking and its records; with the flag they go and the number comes back', async () => {
    await resetDemoData(sql)
    const id = await importOne()
    expect(id).toBe(FIRST_IMPORT)
    await walk(id)

    await resetDemoData(sql)
    expect(await left()).toEqual({ bookings: 1, events: 1, documents: 1, flow: 1, imports: 1 })

    await resetDemoData(sql, undefined, { includeAdded: true })
    expect(await left()).toEqual({ bookings: 0, events: 0, documents: 0, flow: 0, imports: 0 })
    expect(Number((await sql`select count(*) as n from bookings`)[0].n)).toBe(149)
    db.forgetSnapshot()
    expect(await importOne()).toBe(FIRST_IMPORT)
  })

  test('an import under way finishes first, so its booking and its import row go together', async () => {
    await deleteDemoData(sql, { includeAdded: true })
    const other = new SQL(TEST_DATABASE_URL!)
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    let started = () => {}
    const ready = new Promise<void>((resolve) => (started = resolve))
    // An import that holds its lock and has not committed yet.
    const importing = other.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(20_260_918)`
      await tx`insert into bookings ${tx({
        id: FIRST_IMPORT,
        project: draft.project,
        unit: draft.unit,
        price_rm: draft.priceRm,
        booking_date: draft.bookingDate,
        buyer: draft.buyer,
        sales_owner: draft.salesOwner,
        loan_owner: draft.loanOwner,
        legal_firm: draft.legalFirm
      })}`
      started()
      await held
    })
    await ready
    const deleting = deleteDemoData(sql, { includeAdded: true })
    await Bun.sleep(300)
    release()
    await Promise.all([importing, deleting])
    await other.end()
    expect((await left()).bookings).toBe(0)
  })
})

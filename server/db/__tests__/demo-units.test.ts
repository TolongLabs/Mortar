/**
 * AC-A31: Add Demo Data never books a unit an open visitor booking already holds.
 * Runs against the dedicated test database (`TEST_DATABASE_URL`), skipped without it.
 * "Open" = no confirmed cancelled, lapsed or spa_signed event (brief check).
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

const BUYER = {
  name: 'Test Visitor',
  ic: 'x',
  phone: 'x',
  age: 30,
  grossMonthlyIncomeRm: 5000,
  monthlyCommitmentsRm: 100,
  propertiesOwned: 0
}
const OPEN = `not exists (select 1 from events e where e.booking_id = b.id and e.status = 'confirmed'
  and e.kind in ('cancelled', 'lapsed', 'spa_signed'))`

describe.skipIf(!TEST_DATABASE_URL)('Add Demo Data and visitor units', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)

  const openOnUnit = async (project: string, unit: string) =>
    sql.unsafe(
      `select b.id from bookings b where lower(trim(b.project)) = lower(trim($1)) and upper(trim(b.unit)) = upper(trim($2)) and ${OPEN} order by b.id`,
      [project, unit]
    ) as Promise<{ id: string }[]>
  const openDuplicates = async () =>
    (
      await sql.unsafe(
        `select lower(trim(b.project)) || '|' || upper(trim(b.unit)) as k from bookings b where ${OPEN}
       group by 1 having count(*) > 1 order by 1`
      )
    ).map((r: Record<string, unknown>) => String(r.k))
  const demoBooking = async (like: string) =>
    (
      await sql.unsafe(
        `select b.id, b.project, b.unit from bookings b where b.demo_seed and b.id ${like} and ${OPEN} order by b.id limit 1 offset 5`
      )
    )[0] as { id: string; project: string; unit: string }
  const visitor = async (id: string, project: string, unit: string) =>
    sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
      values (${id}, ${project}, ${unit}, 500000, '2026-09-01', ${BUYER}, 'Sales', 'Loan', 'Firm')`
  const cleanVisitors = async () => {
    await sql`delete from events where booking_id like 'W2TEST-DU-%'`
    await sql`delete from bookings where id like 'W2TEST-DU-%'`
  }

  beforeAll(async () => {
    await applySchema(sql)
    await deleteDemoData(sql)
    await cleanVisitors()
    await addDemoData(sql)
  })
  afterAll(async () => {
    await cleanVisitors()
    await deleteDemoData(sql)
    await addDemoData(sql)
    await sql.end()
  })

  test('an open visitor booking keeps its unit and the demo booking that wanted it moves', async () => {
    const wanted = await demoBooking("not like 'BK-9%'")
    const baseline = await openDuplicates()
    await deleteDemoData(sql)
    try {
      await visitor('W2TEST-DU-1', wanted.project, wanted.unit)
      await addDemoData(sql)
      expect((await openOnUnit(wanted.project, wanted.unit)).map((r) => r.id)).toEqual(['W2TEST-DU-1'])
      expect(await openDuplicates()).toEqual(baseline)
      // The whole dataset still arrives: nothing is dropped to make room.
      expect((await sql`select count(*)::int as n from bookings where demo_seed`)[0]?.n).toBe(148)
      const moved = await sql`select unit from bookings where id = ${wanted.id}`
      expect(moved).toHaveLength(1)
      expect(moved[0]?.unit).not.toBe(wanted.unit)
    } finally {
      await cleanVisitors()
      await deleteDemoData(sql)
      await addDemoData(sql)
    }
  })

  test('a closed visitor booking does not reserve its unit', async () => {
    const wanted = await demoBooking("not like 'BK-9%'")
    await deleteDemoData(sql)
    try {
      await visitor('W2TEST-DU-2', wanted.project, wanted.unit)
      await sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, status, source)
        values ('W2TEST-DU-2-EV', 'W2TEST-DU-2', 'sales', 'cancelled', now(), now(), 'Test', 'confirmed', 'staff')`
      await addDemoData(sql)
      expect((await openOnUnit(wanted.project, wanted.unit)).map((r) => r.id)).toEqual([wanted.id])
      expect((await sql`select unit from bookings where id = ${wanted.id}`)[0]?.unit).toBe(wanted.unit)
    } finally {
      await cleanVisitors()
      await deleteDemoData(sql)
      await addDemoData(sql)
    }
  })

  test('a visitor booking on a story unit never ends up double-booked: moved, or refused with the unit named', async () => {
    const story = await demoBooking("like 'BK-9%'")
    await deleteDemoData(sql)
    try {
      await visitor('W2TEST-DU-3', story.project, story.unit)
      let refusal: unknown = null
      try {
        await addDemoData(sql)
      } catch (cause) {
        refusal = cause
      }
      if (refusal !== null) {
        expect(String(refusal instanceof Error ? refusal.message : refusal)).toContain(story.unit)
        // A refusal leaves nothing half-inserted.
        expect((await sql`select count(*)::int as n from bookings where demo_seed`)[0]?.n).toBe(0)
      } else {
        expect((await sql`select count(*)::int as n from bookings where demo_seed`)[0]?.n).toBe(148)
      }
      expect(await openOnUnit(story.project, story.unit)).toHaveLength(1)
    } finally {
      await cleanVisitors()
      await deleteDemoData(sql)
      await addDemoData(sql)
    }
  })
})

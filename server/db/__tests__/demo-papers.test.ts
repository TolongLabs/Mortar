/** Add Demo Data stores the demo papers: confirmed, dated on or before the reference day, for the generated bookings and the stories (#642). */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const SEED_DAY = '2026-12-16'
setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('Add Demo Data and the demo papers', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  beforeAll(async () => {
    await applySchema(sql)
    await deleteDemoData(sql)
    await addDemoData(sql, SEED_DAY)
  })
  afterAll(async () => {
    await deleteDemoData(sql)
    await sql.end()
  })

  test('the events table holds the extra paper events, all confirmed and not after the reference day', async () => {
    const rows = (await sql`select id, booking_id, kind, status, occurred_at from events where id like 'EV-P%'`) as {
      id: string
      booking_id: string
      kind: string
      status: string
      occurred_at: Date | string
    }[]
    expect(rows.length).toBeGreaterThan(0)
    expect(new Set(rows.map((r) => r.kind))).toEqual(new Set(['documents_received', 'documents_requested']))
    // The papers move with the demo, so some land in December.
    expect(rows.some((r) => new Date(r.occurred_at) > new Date('2026-12-01T00:00:00+08:00'))).toBe(true)
    expect(rows.some((r) => r.booking_id >= 'BK-9000')).toBe(true)
    expect(rows.some((r) => r.booking_id < 'BK-9000')).toBe(true)
    for (const row of rows) {
      expect(row.status, row.id).toBe('confirmed')
      expect(new Date(row.occurred_at).getTime() <= new Date(`${SEED_DAY}T23:59:59+08:00`).getTime(), row.id).toBe(true)
    }
  })

  test('Delete Demo Data takes them away with the demo bookings', async () => {
    await deleteDemoData(sql)
    const left = await sql`select count(*)::int as n from events where id like 'EV-P%'`
    expect(left[0]?.n).toBe(0)
    await addDemoData(sql)
  })
})

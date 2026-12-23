/**
 * count_sales: every count comes from the bookings and the nearby projects, inside what the person may open.
 * Real database. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { NEARBY_PROJECTS, profileFor, scopeSnapshot } from '@mortar/core'
import { countSales } from '../tools'
import {
  P,
  TEST_DATABASE_URL,
  cleanup,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  wipeFlow,
  type Env
} from '../../flow/__tests__/flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('countSales', () => {
  let env: Env

  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await env.sql`update bookings set bumiputera = null where id like 'B4TEST-%'`.catch(() => {})
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
  })

  /**
   * Seeds `n` signed bookings from `from` (booked is not sold), the first `bumi` of them Bumiputera; `cancelled`
   * more that were signed and then cancelled, so only the cancellation takes them out.
   */
  async function seed(from: number, total: number, bumi: number, cancelled = 0) {
    for (let i = 0; i < total; i++) {
      await seedBooking(env, { n: from + i, stage: 'spa_signed' })
      await env.sql`update bookings set bumiputera = ${i < bumi} where id = ${idOf(from + i)}`
    }
    for (let i = 0; i < cancelled; i++) {
      const n = from + total + i
      await seedBooking(env, { n, stage: 'cancelled' })
      await env.sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, verified_by, status, source)
        select ${`${idOf(n)}-SPA`}, booking_id, 'legal', 'spa_signed', occurred_at - interval '1 day', recorded_at - interval '1 day', reported_by, verified_by, 'confirmed', 'staff'
        from events where booking_id = ${idOf(n)} and kind = 'cancelled'`
      await env.sql`update bookings set bumiputera = true where id = ${idOf(n)}`
    }
  }
  const snapshot = () => env.db.snapshot()
  const ours = (rows: ReturnType<typeof countSales>['rows']) => rows.filter((r) => r.distanceKm === null)
  const sum = (rows: { sold: number }[]) => rows.reduce((n, r) => n + r.sold, 0)

  test('groups our bookings by Bumiputera, counting only bookings that are not cancelled or lapsed', async () => {
    const before = ours(countSales(await snapshot(), { groupBy: ['bumiputera'] }).rows)
    const yes0 = before.find((r) => r.bumiputera === true)?.sold ?? 0
    const no0 = before.find((r) => r.bumiputera === false)?.sold ?? 0
    await seed(1, 5, 3, 2)
    const after = ours(countSales(await snapshot(), { groupBy: ['bumiputera'] }).rows)
    expect((after.find((r) => r.bumiputera === true)?.sold ?? 0) - yes0).toBe(3)
    expect((after.find((r) => r.bumiputera === false)?.sold ?? 0) - no0).toBe(2)
    for (const r of after) expect(r.total).toBeGreaterThanOrEqual(r.sold)
  })

  test('grouped by project: one row for us, one per nearby project with the sample figures', async () => {
    await seed(1, 4, 1)
    const rows = countSales(await snapshot(), { groupBy: ['project'] }).rows
    expect(ours(rows)).toHaveLength(1)
    expect(ours(rows)[0]!.sold).toBeGreaterThanOrEqual(4)
    for (const p of NEARBY_PROJECTS) {
      const row = rows.find((r) => r.project === p.name)!
      expect(row).toMatchObject({ distanceKm: p.distanceKm, sold: p.sold })
      expect(row.total).toBeGreaterThanOrEqual(row.sold)
    }
    expect(rows).toHaveLength(1 + NEARBY_PROJECTS.length)
  })

  test('the nearby projects split into Bumiputera and the rest from their own sample figures', async () => {
    const rows = countSales(await snapshot(), { groupBy: ['bumiputera'], withinKm: 5 }).rows
    for (const p of NEARBY_PROJECTS) {
      const mine = rows.filter((r) => r.project === p.name)
      expect(mine.find((r) => r.bumiputera === true)?.sold).toBe(p.bumiputeraSold)
      expect(mine.find((r) => r.bumiputera === false)?.sold).toBe(p.sold - p.bumiputeraSold)
    }
  })

  test('within a distance keeps only the projects that near, and ignores a distance that is not a positive number', async () => {
    const names = async (withinKm: unknown) =>
      countSales(await snapshot(), { groupBy: ['project'], withinKm })
        .rows.filter((r) => r.distanceKm !== null)
        .map((r) => r.project)
        .sort()
    expect(await names(5)).toEqual(NEARBY_PROJECTS.map((p) => p.name).sort())
    expect(await names(2)).toEqual(['Kelisa Walk', 'Meranti Row'])
    expect(await names(0.5)).toEqual(['Meranti Row'])
    expect(await names(0.1)).toEqual([])
    for (const bad of [0, -3, 'five', null, undefined, NaN])
      expect(await names(bad)).toHaveLength(NEARBY_PROJECTS.length)
  })

  test('by unit type: every sold booking of ours in exactly one type, and the nearby types with their pace', async () => {
    await seed(1, 4, 0)
    const snap = await snapshot()
    const rows = countSales(snap, { groupBy: ['unit_type'] }).rows
    for (const r of rows) {
      expect(typeof r.unitType).toBe('string')
      expect(typeof r.soldAMonth).toBe('number')
    }
    const byProject = ours(countSales(snap, { groupBy: ['project'] }).rows)
    expect(sum(ours(rows))).toBe(sum(byProject))
    for (const p of NEARBY_PROJECTS) {
      expect(rows.filter((r) => r.project === p.name).map((r) => [r.unitType, r.sold, r.soldAMonth])).toEqual(
        p.unitTypes.map((t) => [t.name, t.sold, t.soldAMonth])
      )
    }
  })

  test('a desk whose signed bookings leave it gets no pace of ours, and is told why', async () => {
    const snap = await snapshot()
    const { rows, dataUsed } = countSales({ ...snap, signedLeave: true }, { groupBy: ['unit_type'] })
    expect(ours(rows).length).toBeGreaterThan(0)
    expect(ours(rows).every((r) => r.soldAMonth === undefined)).toBe(true)
    expect(rows.some((r) => r.soldAMonth! > 0)).toBe(true)
    expect(dataUsed).toContain('our pace is not known here')
  })

  test('an unknown or missing groupBy counts by project', async () => {
    const snap = await snapshot()
    const plain = countSales(snap, { groupBy: ['project'] }).rows
    for (const bad of [undefined, [], ['evil'], 'project', 7, null])
      expect(countSales(snap, { groupBy: bad }).rows).toEqual(plain)
  })

  test('sees only the bookings this desk may open', async () => {
    await seed(1, 3, 3)
    const manager = ours(
      countSales(scopeSnapshot(await snapshot(), profileFor(P.manager)!), { groupBy: ['project'] }).rows
    )
    const other = ours(countSales(scopeSnapshot(await snapshot(), profileFor(P.farah)!), { groupBy: ['project'] }).rows)
    expect(sum(manager)).toBeGreaterThanOrEqual(3)
    expect(sum(other)).toBeLessThan(sum(manager))
  })

  test('grouped by project with no bookings of ours, our project still has a row of zero', async () => {
    const empty = { ...(await snapshot()), bookings: [], events: [] }
    const rows = countSales(empty, { groupBy: ['project'] }).rows
    expect(ours(rows)).toHaveLength(1)
    expect(ours(rows)[0]!.sold).toBe(0)
  })

  test('grouped by Bumiputera with none of our bookings Bumiputera, our project still has its row', async () => {
    await seed(1, 3, 0)
    await env.sql`update bookings set bumiputera = false`
    env.db.forgetSnapshot()
    const rows = ours(countSales(await snapshot(), { groupBy: ['bumiputera'] }).rows)
    expect(rows.find((r) => r.bumiputera)?.sold).toBe(0)
  })

  test('a split by unit type and Bumiputera covers our bookings only, and says so', async () => {
    await seed(1, 4, 2)
    const counted = countSales(await snapshot(), { groupBy: ['unit_type', 'bumiputera'] })
    expect(counted.dataUsed).toBe('Our bookings only; the nearby projects have no Bumiputera figures by unit type.')
    expect(counted.rows.filter((r) => r.distanceKm !== null)).toEqual([])
  })
})

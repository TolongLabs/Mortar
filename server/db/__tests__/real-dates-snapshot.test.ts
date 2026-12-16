/**
 * PR 3 AC4 and AC6, against a real test database with the clock injected: the snapshot says what
 * day it is (`meta.referenceDate`) separately from the day the demo data was seeded for
 * (`meta.demoDatedTo`, gone when demo data is deleted); and the saved forecast model and the cached
 * snapshot refresh when the day changes in Malaysia, long before their own time limits. Skipped without
 * `TEST_DATABASE_URL` (the run.sh fails on a skip).
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { createDatabase } from '../index'
import { addDemoData, applySchema, deleteDemoData } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

describe.skipIf(!TEST_DATABASE_URL)('real dates: snapshot and forecast model follow the day (AC4, AC6)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const clock = { now: new Date('2026-12-15T10:00:00+08:00') }
  // A fresh database object per test: its snapshot cache starts empty.
  const fresh = () => createDatabase(sql, () => clock.now)

  beforeAll(async () => {
    await applySchema(sql)
  })
  afterAll(async () => {
    await sql.end()
  })

  test('the snapshot says today in Malaysia, and the seed day is kept apart in demoDatedTo', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql)
    const db = fresh()
    const stored = await db.meta()
    const { meta } = await db.snapshot()
    expect(meta.referenceDate).toBe('2026-12-15')
    expect(meta.demoDatedTo).toBe(stored!.referenceDate)
    expect(meta.demoDatedTo).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('with demo data deleted there is no demoDatedTo, and the snapshot still says today', async () => {
    await deleteDemoData(sql)
    const { meta } = await fresh().snapshot()
    expect(meta.referenceDate).toBe('2026-12-15')
    expect(meta.demoDatedTo).toBeUndefined()
    expect('demoDatedTo' in meta).toBe(false)
    await addDemoData(sql)
  })

  test('past midnight +08:00 the cached snapshot and the saved forecast model are rebuilt for the new day', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql)
    const db = fresh()
    const before = await db.snapshot()
    const versionBefore = db.snapshotVersion?.()
    expect(db.snapshotVersion?.(), 'same day, same version').toBe(versionBefore)
    expect(before.meta.referenceDate).toBe('2026-12-15')
    expect(before.forecastModel?.asOf).toBe('2026-12-15')

    // Thirty minutes of the clock, inside the cache's 10 s and the model's 7 days.
    clock.now = new Date('2026-12-16T00:30:00+08:00')
    try {
      expect(db.snapshotVersion?.(), 'an open page learns of the new day').not.toBe(versionBefore)
      const after = await db.snapshot()
      expect(after.meta.referenceDate).toBe('2026-12-16')
      expect(after.forecastModel?.asOf).toBe('2026-12-16')
      // The seed day does not move with the clock.
      expect(after.meta.demoDatedTo).toBe(before.meta.demoDatedTo)
    } finally {
      clock.now = new Date('2026-12-15T10:00:00+08:00')
    }
  })

  test('within the same Malaysia day the saved forecast model is reused', async () => {
    await deleteDemoData(sql)
    await addDemoData(sql)
    const db = fresh()
    const first = (await db.snapshot()).forecastModel!
    clock.now = new Date('2026-12-15T22:00:00+08:00')
    try {
      const later = (await fresh().snapshot()).forecastModel!
      expect(later.refreshedAt).toBe(first.refreshedAt)
      expect(later.asOf).toBe('2026-12-15')
    } finally {
      clock.now = new Date('2026-12-15T10:00:00+08:00')
    }
  })
})

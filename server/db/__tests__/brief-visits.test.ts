import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { SQL } from 'bun'
import { createDatabase } from '../index'
import { applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

describe.skipIf(!TEST_DATABASE_URL)('brief visits', () => {
  let sql: SQL
  const schema = `brief_test_${crypto.randomUUID().replace(/-/g, '')}`
  const at = (time: string) => new Date(`2026-09-18T${time}+08:00`)
  const yesterday = new Date('2026-09-17T00:00:00+08:00')
  const store = () => createDatabase(sql).briefVisits!
  const open = (time: string, profile = 'manager') => store().open(profile, at(time), yesterday)

  beforeAll(async () => {
    sql = new SQL(TEST_DATABASE_URL!, { max: 1 })
    await sql`create schema ${sql(schema)}`
    await sql`set search_path to ${sql(schema)}`
    await applySchema(sql)
  })

  beforeEach(async () => {
    await sql`delete from brief_visits`
  })

  afterAll(async () => {
    if (!sql) return
    try {
      await sql`drop schema if exists ${sql(schema)} cascade`
    } finally {
      await sql.end()
    }
  })

  test('a first visit starts at yesterday, and another within 30 minutes is the same one', async () => {
    expect(await open('09:00:00')).toEqual({ since: yesterday, first: true })
    expect(await open('09:29:00')).toEqual({ since: yesterday, first: true })
    // 30 minutes are counted from the last opening, not the first.
    expect(await open('09:58:00')).toEqual({ since: yesterday, first: true })
  })

  test('a later visit starts at the previous one, for that profile only', async () => {
    await open('09:00:00')
    expect(await open('09:30:00')).toEqual({ since: at('09:00:00'), first: false })
    expect(await open('09:31:00')).toEqual({ since: at('09:00:00'), first: false })
    expect(await open('09:31:00', 'legal-admin')).toEqual({ since: yesterday, first: true })
  })

  test('tabs opening at once, on their own connections, get the same brief', async () => {
    const pool = new SQL(TEST_DATABASE_URL!, { max: 4, connection: { search_path: schema } })
    const tabs = createDatabase(pool).briefVisits!
    const together = (time: string) =>
      Promise.all(Array.from({ length: 4 }, () => tabs.open('manager', at(time), yesterday)))
    try {
      for (let round = 0; round < 15; round++) {
        await sql`delete from brief_visits`
        expect(await together('09:00:00')).toEqual(Array(4).fill({ since: yesterday, first: true }))
        expect(await together('11:00:00')).toEqual(Array(4).fill({ since: at('09:00:00'), first: false }))
      }
    } finally {
      await pool.end()
    }
  })

  test('reading does not count as a visit', async () => {
    expect(await store().read('manager')).toBeNull()
    await open('09:00:00')
    expect(await store().read('manager')).toEqual({ since: yesterday, first: true })
    // The read left the last opening where it was.
    expect(await open('09:30:00')).toEqual({ since: at('09:00:00'), first: false })
  })

  test('Delete Demo Data clears every visit', async () => {
    await open('09:00:00')
    await open('09:00:00', 'legal-admin')
    await deleteDemoData(sql)
    expect(await store().read('manager')).toBeNull()
    expect(await store().read('legal-admin')).toBeNull()
  })
})

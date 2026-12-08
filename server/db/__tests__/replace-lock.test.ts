/** #193 finding 8: concurrent full-replace writes (real Postgres via TEST_DATABASE_URL, skipped without it). */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { createDatabase } from '../index'
import { applySchema } from '../reset'

const URL = process.env.TEST_DATABASE_URL
setDefaultTimeout(60_000)

describe.skipIf(!URL)('concurrent replace of renovation packages and layout mappings', () => {
  const sql = URL ? new SQL(URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  beforeAll(async () => {
    await applySchema(sql)
  })
  afterAll(async () => {
    await sql.end()
  })

  test('eight renovation replaces at once all succeed and leave exactly one copy of the list', async () => {
    const list = [
      { id: 'L-1', name: 'One', priceRm: 1000, packId: 'p', finishId: 'f' },
      { id: 'L-2', name: 'Two', priceRm: 2000, packId: 'p', finishId: 'f' }
    ]
    await db.renovation!.replace(list)
    await Promise.all(Array.from({ length: 8 }, () => db.renovation!.replace(list)))
    expect(await db.renovation!.list()).toEqual(list)
  })

  test('eight site-plan and eight settings replaces at once leave exactly one copy of each', async () => {
    const units = [
      { unit: 'A-01-01', layout: 'A', outline: [] },
      { unit: 'A-01-02', layout: 'B', outline: [] }
    ]
    const rules = [{ block: 'A', from: '01', to: '02', layout: 'A' }]
    await db.layouts!.setSiteUnits(units)
    await db.layouts!.setRules(rules)
    await Promise.all([
      ...Array.from({ length: 8 }, () => db.layouts!.setSiteUnits(units)),
      ...Array.from({ length: 8 }, () => db.layouts!.setRules(rules))
    ])
    expect(await db.layouts!.getSiteUnits()).toHaveLength(2)
    expect(await db.layouts!.getRules()).toEqual(rules)
  })
})

/** #193: the plan list reports the real room count (real Postgres via TEST_DATABASE_URL, skipped without it). */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SQL } from 'bun'
import { parseFloorPlan } from '@mortar/core/cad'
import { createDatabase } from '../index'
import { applySchema } from '../reset'

const URL = process.env.TEST_DATABASE_URL

describe.skipIf(!URL)('layout plan list', () => {
  const sql = URL ? new SQL(URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  beforeAll(async () => {
    await applySchema(sql)
  })
  afterAll(async () => {
    await sql`delete from layout_plans where name = 'ZZ-ROOMS'`
    await sql.end()
  })

  test('a stored plan lists its real room count and is stored as a JSON object, not a string', async () => {
    const plan = parseFloorPlan(
      readFileSync(resolve(import.meta.dir, '../../../docs/cad/samples/layout-a.dxf'), 'utf8')
    )
    await db.layouts!.setPlan('ZZ-ROOMS', 'layout-a.dxf', plan)
    const row = (await db.layouts!.listPlans()).find((p) => p.name === 'ZZ-ROOMS')
    expect(plan.rooms.length).toBeGreaterThan(0)
    expect(row?.rooms).toBe(plan.rooms.length)
    const [t] = await sql`select jsonb_typeof(plan) as t from layout_plans where name = 'ZZ-ROOMS'`
    expect(t!.t).toBe('object')
    expect((await db.layouts!.getPlan('ZZ-ROOMS'))?.rooms).toHaveLength(plan.rooms.length)
  })
})

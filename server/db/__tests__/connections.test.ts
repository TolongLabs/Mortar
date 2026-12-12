import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { SQL } from 'bun'
import { createDatabase } from '../index'
import { applySchema, deleteDemoData } from '../reset'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

describe.skipIf(!TEST_DATABASE_URL)('connection store integration', () => {
  let sql: SQL
  const schema = `connections_test_${crypto.randomUUID().replace(/-/g, '')}`

  beforeAll(async () => {
    // Isolate the singleton connection rows and demo deletions from other suites.
    sql = new SQL(TEST_DATABASE_URL!, { max: 1 })
    await sql`create schema ${sql(schema)}`
    await sql`set search_path to ${sql(schema)}`
    await applySchema(sql)
  })

  afterAll(async () => {
    if (!sql) return
    try {
      await sql`drop schema if exists ${sql(schema)} cascade`
    } finally {
      await sql.end()
    }
  })

  test('upserts and clears connections with audit events, and keeps them across demo deletion', async () => {
    const store = createDatabase(sql).connections!
    expect(await store.get('channel')).toBeNull()
    expect(await store.get('mcp')).toBeNull()

    const channel = {
      secret: 'https://hooks.example.test/test-ab12',
      hint: 'ab12',
      profileId: null,
      updatedBy: 'manager'
    }
    const saved = await store.put('channel', channel)
    expect(saved.action).toBe('saved')
    expect(saved.row).toMatchObject(channel)
    expect(await store.get('channel')).toEqual(saved.row)

    const first = { secret: 'a'.repeat(64), hint: 'abcd', profileId: 'manager', updatedBy: 'manager' }
    const created = await store.put('mcp', first)
    expect(created.action).toBe('key_created')
    expect(created.row).toMatchObject(first)
    expect(await store.get('mcp')).toEqual(created.row)

    const replacement = { ...first, secret: 'b'.repeat(64), hint: 'wxyz', profileId: 'legal-admin' }
    const replaced = await store.put('mcp', replacement)
    expect(replaced.action).toBe('key_replaced')
    expect(replaced.row).toMatchObject(replacement)
    expect(await store.get('mcp')).toEqual(replaced.row)

    await deleteDemoData(sql)
    expect(await store.get('channel')).toEqual(saved.row)
    expect(await store.get('mcp')).toEqual(replaced.row)

    await store.clear('channel', 'manager')
    await store.clear('mcp', 'manager')
    expect(await store.get('channel')).toBeNull()
    expect(await store.get('mcp')).toBeNull()
    const events = await sql`select * from connection_events order by id`
    expect(
      events.map(({ id, at, ...event }: Record<string, unknown>) => {
        expect(Number(id)).toBeGreaterThan(0)
        expect(Number.isFinite(new Date(at as string).getTime())).toBe(true)
        return event
      })
    ).toEqual([
      { kind: 'channel', action: 'saved', profile_id: 'manager' },
      { kind: 'mcp', action: 'key_created', profile_id: 'manager' },
      { kind: 'mcp', action: 'key_replaced', profile_id: 'manager' },
      { kind: 'channel', action: 'turned_off', profile_id: 'manager' },
      { kind: 'mcp', action: 'turned_off', profile_id: 'manager' }
    ])
  })
})

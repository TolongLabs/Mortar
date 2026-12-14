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

  test('widens the old kind constraint once and leaves it in place on subsequent boots', async () => {
    await sql`alter table connections drop constraint connections_kind_check`
    await sql`alter table connections add constraint connections_kind_check check (kind in ('channel', 'mcp'))`
    const constraint = async () =>
      (
        await sql`select oid, pg_get_constraintdef(oid) as definition from pg_constraint
      where conname = 'connections_kind_check' and conrelid = 'connections'::regclass`
      )[0]
    await applySchema(sql)
    const upgraded = await constraint()
    expect(upgraded.definition).toContain('slack')
    await applySchema(sql)
    expect((await constraint()).oid).toBe(upgraded.oid)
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

    const slack = {
      secret: JSON.stringify({ signingSecret: 'a'.repeat(32), botToken: 'xoxb-test-token-ab12' }),
      hint: 'ab12',
      profileId: 'legal-admin',
      updatedBy: 'manager'
    }
    const connected = await store.put('slack', slack)
    expect(connected.action).toBe('saved')
    expect(connected.row).toMatchObject(slack)
    await deleteDemoData(sql)
    expect(await store.get('slack')).toEqual(connected.row)
    expect(await store.get('channel')).toEqual(saved.row)
    expect(await store.get('mcp')).toEqual(replaced.row)

    await store.clear('channel', 'manager')
    await store.clear('mcp', 'manager')
    await store.clear('slack', 'manager')
    expect(await store.get('slack')).toBeNull()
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
      { kind: 'slack', action: 'saved', profile_id: 'manager' },
      { kind: 'channel', action: 'turned_off', profile_id: 'manager' },
      { kind: 'mcp', action: 'turned_off', profile_id: 'manager' },
      { kind: 'slack', action: 'turned_off', profile_id: 'manager' }
    ])
  })

  test('intake drops expired bodies on read and cleanup without losing recent metadata', async () => {
    const intake = createDatabase(sql).intake!
    const hold = { bookingId: 'BK-9001', fromName: 'Demo', body: 'private reply' }
    await intake.reject('held', 'buyer@example.com', 'Test', 'unknown_sender', hold)
    expect((await intake.held('held'))?.body).toBe(hold.body)
    expect(JSON.stringify(await intake.list())).not.toContain(hold.body)
    await sql`update intake_rejects set received_at = now() - interval '30 minutes' where id='held'`
    expect((await intake.list()).rejects[0]).toMatchObject({ held: false, bookingId: hold.bookingId, subject: 'Test' })
    expect(await intake.held('held')).toBeUndefined()
    expect((await sql`select held_body from intake_rejects where id='held'`)[0].held_body).toBeNull()
    await sql`update intake_rejects set held_body='reply', received_at=now()-interval '31 minutes' where id='held'`
    await intake.purge()
    expect((await sql`select held_body from intake_rejects where id='held'`)[0].held_body).toBeNull()
    await intake.discard('held')
  })

  test('only one approval consumes a hold and saves its sender with the message', async () => {
    const db = createDatabase(sql)
    const intake = db.intake!
    await sql`insert into bookings (id,project,unit,price_rm,booking_date,buyer,sales_owner,loan_owner,legal_firm)
      values ('BK-9001','Demo','A-01',100000,'2026-09-01','{}','Sales','Loan','Legal')`
    const address = 'banker@example.com'
    const hold = { bookingId: 'BK-9001', fromName: 'Demo', body: 'Test reply' }
    await intake.reject('review', address, 'Test', 'unknown_sender', hold)
    const approve = (id: string) =>
      db.insertMessage(
        {
          id,
          bookingId: hold.bookingId,
          senderName: 'Verified',
          senderRole: 'banker',
          language: 'en',
          sentAt: '2026-09-18T12:00:00+08:00',
          body: hold.body,
          origin: 'live',
          channel: 'email'
        },
        'held:review'
      )
    const results = await Promise.all([approve('MSG-1'), approve('MSG-2')])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await sql`select id from messages where booking_id='BK-9001'`).toHaveLength(1)
    expect(await intake.sender(address)).toEqual({ address, name: 'Verified', role: 'banker' })
    expect(await intake.held('review')).toBeUndefined()
    expect(await intake.delivered('review')).toBe(true)
  })

  test('intake rejects expire, discard survives retries and senders survive demo deletion', async () => {
    const db = createDatabase(sql)
    const intake = db.intake!
    const sender = { address: 'buyer@example.com', name: 'Demo Buyer', role: 'buyer' } as const
    await intake.save(sender)
    await deleteDemoData(sql)
    expect(await intake.sender(sender.address)).toEqual(sender)
    await intake.reject('expired', sender.address, 'First', 'no_booking')
    await sql`update intake_rejects set received_at = now() - interval '8 days'`
    await intake.reject('recent', sender.address, 'Second', 'too_large')
    expect((await intake.list()).rejects).toHaveLength(1)
    expect(await sql`select id from intake_rejects where id='expired'`).toHaveLength(0)
    await intake.discard('recent')
    await intake.reject('recent', sender.address, 'Second', 'too_large')
    expect((await intake.list()).rejects).toHaveLength(0)
    const version = db.snapshotVersion!()
    expect(db.snapshotVersion!()).toBe(version)
    db.forgetSnapshot()
    expect(db.snapshotVersion!()).not.toBe(version)
  })
})

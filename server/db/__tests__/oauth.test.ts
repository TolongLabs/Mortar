import { test, expect } from 'bun:test'
import { SQL } from 'bun'
import { createOAuthStore } from '../oauth'
import { applySchema, deleteDemoData, resetDemoData } from '../reset'
import { hash } from '../../src/oauth/public'

const url = process.env.TEST_DATABASE_URL

test.skipIf(!url)('OAuth transactions, audit, retention and reset', async () => {
  const schema = 'oauth_test_' + crypto.randomUUID().replace(/-/g, '')
  const sql = new SQL(url!, { max: 2, connection: { search_path: schema } })
  try {
    await sql`create schema ${sql(schema)}`
    expect((await sql`select current_schema() as name`)[0].name).toBe(schema)
    await applySchema(sql)
    const db = createOAuthStore(sql)
    expect(await db.enabled()).toBeFalse()
    await db.switch(true, 'manager')
    expect(await db.enabled()).toBeTrue()
    expect((await sql`select action,profile_id from connection_events where kind='mcp_sign_in'`)[0]).toEqual({
      action: 'turned_on',
      profile_id: 'manager'
    })
    const client = { id: 'c', name: 'Synthetic', redirects: ['http://localhost'], refresh: true }
    expect(await db.register(client)).toBeTrue()
    expect(await db.client('c')).toEqual(client)
    const request = {
      id: 'p',
      clientId: 'c',
      resource: 'https://test/api/mcp',
      scope: 'mortar:read',
      redirect: 'http://localhost',
      challenge: 'test',
      state: null,
      expiresAt: new Date(Date.now() + 600000).toISOString()
    }
    const input = {
      clientId: 'c',
      resource: request.resource,
      code: { redirect: request.redirect, challenge: request.challenge },
      hash: hash('code'),
      access: hash('access'),
      refresh: hash('refresh')
    }
    await db.save(request)
    expect(await db.pending('p')).toEqual(request)
    const allow = () => db.decide('p', 'sales', input.hash)
    expect((await Promise.all([allow(), allow()])).sort()).toEqual([false, true])
    expect(await db.pending('p')).toBeNull()
    expect(await db.exchange({ ...input, resource: 'wrong' })).toBeFalse()
    expect(await db.exchange({ ...input, code: { ...input.code, challenge: 'other' } })).toBeFalse()
    expect(await db.exchange({ ...input, code: { ...input.code, redirect: 'http://localhost/other' } })).toBeFalse()
    expect(await db.exchange({ ...input, clientId: 'other' })).toBeFalse()
    expect(await db.exchange(input)).toBeTrue()
    const grant = await db.verify(input.access)
    expect(grant?.profileId).toBe('sales')
    expect(await db.verify(input.refresh)).toBeNull()
    await db.touch(grant!.id)
    const apps = await db.apps('sales')
    expect(apps[0].lastUsedAt).toBeTruthy()
    await db.touch(grant!.id)
    expect(await db.apps(null)).toEqual(apps)
    expect(await db.remove(grant!.id, 'other')).toBeFalse()
    expect(await db.apps('other')).toEqual([])
    await deleteDemoData(sql)
    expect(await db.apps(null)).toEqual(apps)
    const rotate = () =>
      db.exchange({ ...input, code: undefined, hash: input.refresh, access: hash('next'), refresh: hash('rotation') })
    expect((await Promise.all([rotate(), rotate()])).sort()).toEqual([false, true])
    expect(await db.verify(hash('next'))).toBeNull()
    await db.save({ ...request, id: 'second' })
    await db.decide('second', 'sales', hash('second'))
    const exchange = () =>
      db.exchange({ ...input, hash: hash('second'), access: hash('second access'), refresh: hash('second refresh') })
    expect((await Promise.all([exchange(), exchange()])).sort()).toEqual([false, true])
    expect(await db.apps(null)).toEqual([])
    await db.save({ ...request, id: 'expired' })
    await db.decide('expired', 'sales', hash('expired'))
    await sql`update oauth_codes set expires_at=now()-interval '1 second'`
    expect(await db.exchange({ ...input, hash: hash('expired') })).toBeFalse()
    // `c` holds a live grant; `gone` holds only a revoked one and gives up its place when the table is full.
    await db.save({ ...request, id: 'live' })
    await db.decide('live', 'sales', hash('live'))
    await db.register({ ...client, id: 'gone' })
    await db.save({ ...request, id: 'dead', clientId: 'gone' })
    await db.decide('dead', 'sales', hash('dead'))
    await sql`update oauth_grants set revoked_at=now() where client_id='gone'`
    await sql`insert into oauth_clients(id,name,redirects,refresh) select i::text,'test','[]'::jsonb,true from generate_series(1,998) i`
    expect(await db.register({ ...client, id: 'overflow' })).toBeFalse()
    await sql`update oauth_clients set created_at=now()-interval '25 hours'`
    expect(await db.register({ ...client, id: 'new' })).toBeTrue()
    expect(await db.client('c')).toEqual(client)
    expect(await db.client('1')).toBeNull()
    expect(await db.client('gone')).toBeNull()
    await resetDemoData(sql)
    expect(await db.enabled()).toBeFalse()
    expect(await db.client('c')).toBeNull()
  } finally {
    await sql`drop schema if exists ${sql(schema)} cascade`
    await sql.end()
  }
})

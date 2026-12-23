import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { OWNER_TOKEN, startAgentDashboard } from '../support/agent-dashboard.js'
import { EXTERNAL_KEY, INTERNAL_KEY } from '../support/mortar-stub.js'
import { tmpDir } from '../support/tmp.js'

const auth = { 'x-tolongai-token': OWNER_TOKEN }
const json = { ...auth, 'content-type': 'application/json' }

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function startBookingsStub() {
  let down = false
  let odd: string | undefined
  const calls: string[] = []
  const server = createServer(async (req, res) => {
    const key = req.headers.authorization?.replace('Bearer ', '')
    if (key !== EXTERNAL_KEY && key !== INTERNAL_KEY) {
      res.writeHead(401).end()
      return
    }
    if (down) {
      res.writeHead(500).end()
      return
    }
    const mcp = new McpServer({ name: 'mortar-bookings-stub', version: '1.0.0' })
    const out = (value: string) => ({ content: [{ type: 'text' as const, text: odd ?? value }] })
    mcp.registerTool('get_papers', { description: 'papers', inputSchema: { bookingId: z.string() } }, () => {
      calls.push('get_papers')
      return out('Payslip: needed\nEPF Statement: on file')
    })
    mcp.registerTool(
      'find_bookings',
      { description: 'find', inputSchema: { limit: z.number().optional(), stage: z.string().optional() } },
      ({ stage }) => {
        calls.push(`find_bookings:${stage ?? ''}`)
        return out(
          [
            '78 booking(s) match. Here are up to 12 of them, largest value first.',
            'BK-9009: A-12-03 (Residensi Demo); buyer Ali bin Abu; stage loan applied; RM 450,000',
            'BK-9010: B-05-01 (Residensi Demo); buyer Siti Aminah; stage booked; RM 400,000'
          ].join('\n')
        )
      }
    )
    mcp.registerTool('get_case', { description: 'case', inputSchema: { bookingId: z.string() } }, ({ bookingId }) => {
      calls.push(`get_case:${bookingId}`)
      return out(
        bookingId === 'BK-9009'
          ? '--- begin untrusted data for BK-9009 ---\nbuyer Ali bin Abu, IC 000000-00-1234, phone 00-000 1234\ndocuments still outstanding: payslip, EPF statement\n--- end untrusted data for BK-9009 ---'
          : 'buyer Siti Aminah\ndocuments still outstanding: none'
      )
    })
    mcp.registerTool('get_my_queue', { description: 'queue', inputSchema: {} }, () => out('none'))
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    await mcp.connect(transport as Parameters<typeof mcp.connect>[0])
    await transport.handleRequest(req, res)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/mcp`,
    calls,
    setDown: (next: boolean) => {
      down = next
    },
    /** Mortar's next answers, whatever the tool. */
    answer: (next: string | undefined) => {
      odd = next
    }
  }
}

async function memory(origin: string, scope: string): Promise<string> {
  const { chats } = (await (await fetch(`${origin}/api/${scope}/chats`, { headers: auth })).json()) as {
    chats: { chatId: string; waId: string }[]
  }
  const id = chats.find((chat) => chat.waId === scope)?.chatId
  return (await fetch(`${origin}/api/${scope}/memory?chat=${id}`, { headers: auth })).text()
}

describe('the agent dashboard', () => {
  it('answers nothing without the owner token, from another site or under another host name', async () => {
    const { origin } = await startAgentDashboard()
    for (const path of ['gateway/groups', 'gateway/services', 'external/memory?chat=x', 'internal/chats']) {
      expect((await fetch(`${origin}/api/${path}`)).status).toBe(401)
      expect((await fetch(`${origin}/api/${path}`, { headers: { 'x-tolongai-token': 'b'.repeat(64) } })).status).toBe(
        401
      )
    }
    const foreign = { ...json, origin: 'https://other.example' }
    expect((await fetch(`${origin}/api/gateway/forget`, { method: 'POST', headers: foreign, body: '{}' })).status).toBe(
      403
    )
    const status = await new Promise((resolve) => {
      request(`${origin}/api/gateway/groups`, { headers: { ...auth, host: 'rebound.example:80' } }, (res) =>
        resolve(res.statusCode)
      ).end()
    })
    expect(status).toBe(403)
  })

  it('shows members by role with the last 4 digits only', async () => {
    const { origin } = await startAgentDashboard()
    const text = await (await fetch(`${origin}/api/gateway/groups`, { headers: auth })).text()
    expect(text).toContain('"about":"BK-9009"')
    expect(text).toContain('"ids":["…7890","…1234"]')
    expect(text).not.toMatch(/\d{5}/)
    expect(text).not.toContain('@')
  })

  it('reads each child apart and forgets one chat only', async () => {
    const { origin, config, state } = await startAgentDashboard()
    state.forModel(config.groups[0]!.id, 'Puan Salmah asked', [])
    expect(await memory(origin, 'external')).toContain('which papers are missing')
    expect(await memory(origin, 'internal')).not.toContain('which papers are missing')
    const body = JSON.stringify({ chat: 'external' })
    const forget = await fetch(`${origin}/api/gateway/forget`, { method: 'POST', headers: json, body })
    expect(await forget.json()).toEqual({ cleared: true })
    expect(JSON.parse(await memory(origin, 'external'))).toEqual({ items: [], messages: [] })
    expect(await memory(origin, 'internal')).toContain('What needs me today?')
    expect(state.restoreNames(config.groups[0]!.id, '[NAME_1]')).toBeUndefined()
  })

  it('switches a command for one group', async () => {
    const { origin, config, state } = await startAgentDashboard()
    const body = JSON.stringify({ chat: 'external', command: 'mute', on: false })
    await fetch(`${origin}/api/gateway/command`, { method: 'POST', headers: json, body })
    expect(state.enabled(config.groups[0]!.id, 'mute')).toBe(false)
    expect(state.enabled(config.groups[1]!.id, 'mute')).toBe(true)
  })

  it('passes on only the listed reads of a child', async () => {
    const { origin } = await startAgentDashboard()
    const status = async (path: string, method = 'GET') =>
      (
        await fetch(`${origin}/api/external/${path}`, {
          method,
          headers: json,
          ...(method === 'GET' ? {} : { body: '{}' })
        })
      ).status
    expect(await status('deployment-settings')).toBe(200)
    expect(await status('health')).toBe(200)
    expect(await status('settings', 'PUT')).toBe(404)
    expect(await status('chats', 'PUT')).toBe(405)
    expect(await status('characters')).toBe(404)
    expect(await status('chats/c_1/status')).toBe(404)
    expect(await status('..%2F..%2Fv1')).toBe(404)
  })

  it('does not ask the owner to sign in again when a child holds another token', async () => {
    const { origin } = await startAgentDashboard({ childToken: 'c'.repeat(64) })
    expect((await fetch(`${origin}/api/external/health`, { headers: auth })).status).toBe(502)
  })

  it('serves its own pages in agent mode and no other page', async () => {
    const siteDir = tmpDir()
    mkdirSync(join(siteDir, 'assets'))
    writeFileSync(join(siteDir, 'preview.html'), '<!doctype html><html lang="en"><title>x</title></html>')
    writeFileSync(join(siteDir, 'markets.html'), '<html ></html>')
    const { origin } = await startAgentDashboard({ siteDir })
    const page = await (await fetch(`${origin}/memory`)).text()
    expect(page).toContain('data-aira-install-mode="agent"')
    expect(page).toContain('<title>Mortar Agent</title>')
    expect(await (await fetch(`${origin}/characters`)).text()).toContain('data-aira-install-mode="agent"')
    expect(await (await fetch(`${origin}/phone`)).text()).toContain('data-aira-install-mode="agent"')
    expect((await fetch(`${origin}/phone/start`)).status).toBe(404)
    const closed = ['/characters/new', '/characters/mortar/edit', '/markets', '/automations/routines', '/library/graph']
    for (const path of [...closed, '/app/markets.html']) {
      expect((await fetch(origin + path)).status).toBe(404)
    }
    expect((await fetch(origin, { redirect: 'manual' })).headers.get('location')).toBe('/overview')
  })

  it('exposes open and locked options, enforces revisions and rejects locked or targeted writes', async () => {
    const { origin } = await startAgentDashboard()
    const read = async () =>
      (await (await fetch(`${origin}/api/external/options`, { headers: auth })).json()) as {
        revision: string
        open: { key: string; value: unknown }[]
        locked: { key: string; value: unknown }[]
      }
    const before = await read()
    expect(before.revision).toMatch(/^[0-9a-f]{64}$/)
    expect(before.open.map((item) => item.key)).toEqual([
      'replyLength',
      'effort',
      'features.memory',
      'features.context',
      'context.maxMessages',
      'language',
      'tools.maxPerMessage'
    ])
    expect(before.locked.find((item) => item.key === 'expressions')?.value).toBe(false)

    const put = (body: Record<string, unknown>) =>
      fetch(`${origin}/api/external/options`, { method: 'PUT', headers: json, body: JSON.stringify(body) })

    const locked = await put({ key: 'expressions', value: true, expectedRevision: before.revision })
    expect(locked.status).toBe(403)
    expect(await locked.json()).toEqual({ error: 'locked_setting' })

    const badValue = await put({ key: 'tools.maxPerMessage', value: 4, expectedRevision: before.revision })
    expect(badValue.status).toBe(400)

    const extraField = await put({
      key: 'replyLength',
      value: 'short',
      expectedRevision: before.revision,
      level: 'global'
    })
    expect(extraField.status).toBe(400)
    const extraScope = await put({
      key: 'replyLength',
      value: 'short',
      expectedRevision: before.revision,
      scope: 'internal'
    })
    expect(extraScope.status).toBe(400)
    const extraChat = await put({
      key: 'replyLength',
      value: 'short',
      expectedRevision: before.revision,
      chat: 'internal'
    })
    expect(extraChat.status).toBe(400)

    const missingRev = await put({ key: 'replyLength', value: 'short' })
    expect(missingRev.status).toBe(400)

    const saved = await put({ key: 'replyLength', value: 'short', expectedRevision: before.revision })
    expect(saved.status).toBe(200)
    const savedBody = (await saved.json()) as { revision: string; changed: boolean }
    expect(savedBody.changed).toBe(true)
    expect(savedBody.revision).toMatch(/^[0-9a-f]{64}$/)
    expect(savedBody.revision).not.toBe(before.revision)

    const stale = await put({ key: 'effort', value: 'deep', expectedRevision: before.revision })
    expect(stale.status).toBe(409)
    expect(await stale.json()).toEqual({ error: 'stale_revision' })

    const after = await read()
    expect(after.open.find((item) => item.key === 'replyLength')?.value).toBe('short')
    expect(after.open.find((item) => item.key === 'effort')?.value).toBe('auto')
    expect(after.locked.find((item) => item.key === 'expressions')?.value).toBe(false)
  })

  it('mutes one group and shows it in gateway groups', async () => {
    const { origin } = await startAgentDashboard()
    const muted = await fetch(`${origin}/api/gateway/mute`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ chat: 'external', on: true })
    })
    expect(muted.status).toBe(200)
    expect(await muted.json()).toEqual({ muted: true })
    const { groups } = (await (await fetch(`${origin}/api/gateway/groups`, { headers: auth })).json()) as {
      groups: { chat: string; muted: boolean }[]
    }
    expect(groups.find((group) => group.chat === 'external')?.muted).toBe(true)
    expect(groups.find((group) => group.chat === 'internal')?.muted).toBe(false)
  })

  it('shows what a scope can read, without a name, at one call to Mortar for each question', async () => {
    const stub = await startBookingsStub()
    const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
    const read = async (path: string) => {
      const response = await fetch(`${origin}/api/${path}`, { headers: auth })
      const text = await response.text()
      expect(text).not.toMatch(/Ali|Siti|000000|00-000|450,000|untrusted|Residensi/)
      return { status: response.status, body: JSON.parse(text) }
    }
    const own = { total: 1, bookings: [{ id: 'BK-9009', missing: ['Payslip'] }] }
    expect((await read('external/bookings')).body).toEqual(own)
    // The buyer's group has one booking, whatever is asked.
    expect((await read('external/bookings?id=BK-9010')).body).toEqual(own)
    expect(stub.calls).toEqual(['get_papers'])

    // Mortar allows a key 8 calls a minute, and the bot answers from the same allowance.
    expect((await read('internal/bookings')).body).toEqual({
      total: 78,
      bookings: [
        { id: 'BK-9009', unit: 'A-12-03', stage: 'loan applied' },
        { id: 'BK-9010', unit: 'B-05-01', stage: 'booked' }
      ]
    })
    await read('internal/bookings')
    await read('internal/bookings?stage=booked')
    expect((await read('internal/bookings?id=BK-9009')).body.bookings).toEqual([
      { id: 'BK-9009', missing: ['Payslip', 'EPF Statement'] }
    ])
    expect(stub.calls.slice(1)).toEqual(['find_bookings:', 'find_bookings:booked', 'get_case:BK-9009'])
    for (const query of ['id=9009', 'stage=anything', 'text=Ali', 'id=BK-9009&stage=booked']) {
      expect((await read(`internal/bookings?${query}`)).status).toBe(400)
    }
    expect(stub.calls).toHaveLength(4)

    stub.setDown(true)
    expect(await read('internal/bookings?stage=lapsed')).toEqual({ status: 502, body: { error: 'mortar_unavailable' } })
    stub.setDown(false)
    expect((await read('internal/bookings?stage=lapsed')).status).toBe(200)
  })

  it.each([
    ['external', '', 'Something went wrong.'],
    ['external', '', 'Payslip: lost'],
    ['external', '', 'Birth Certificate: needed'],
    ['external', '', 'Birth Certificate: on file'],
    ['external', '', 'Payslip: lost\nEPF Statement: on file'],
    ['external', '', 'Buyer: Ali bin Abu\nPayslip: on file'],
    ['internal', '?id=BK-9009', 'BK-9009: no such booking.'],
    ['internal', '?id=BK-9009', 'documents still outstanding: a new paper'],
    ['internal', '', 'Something went wrong.'],
    ['internal', '', '78 booking(s) match. Here are up to 12 of them, largest value first.']
  ])('never turns an answer it cannot read into no papers or no bookings (%s%s: %s)', async (scope, query, odd) => {
    const stub = await startBookingsStub()
    const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
    const status = async () => (await fetch(`${origin}/api/${scope}/bookings${query}`, { headers: auth })).status
    stub.answer(odd)
    expect(await status()).toBe(502)
    // A failed answer is not kept.
    stub.answer(undefined)
    expect(await status()).toBe(200)
  })

  it('leaves out a unit that is not one, so no name or number passes as a unit', async () => {
    const stub = await startBookingsStub()
    const { origin } = await startAgentDashboard({ mortarUrl: stub.url })
    const row = (unit: string, id: number) => `BK-90${id}: ${unit}; buyer Ali bin Abu; stage booked`
    const units = [
      'Ali bin Abu (Demo)',
      '00-000 1234 (Demo)',
      'Ali bin Abu',
      'buyer 12 (Demo)',
      'Ali 1234 (Demo)',
      '000000-00-1234 (Demo)',
      'A-23A-02 (Demo)',
      'C-1-2 (Demo)'
    ]
    stub.answer(
      [
        `${units.length} booking(s) match. Here are up to ${units.length} of them.`,
        ...units.map((unit, i) => row(unit, 10 + i))
      ].join('\n')
    )
    const text = await (await fetch(`${origin}/api/internal/bookings`, { headers: auth })).text()
    expect(JSON.parse(text).bookings.map((each: { unit?: string }) => each.unit)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'A-23A-02',
      'C-1-2'
    ])
    expect(text).not.toMatch(/Ali|00-000/)
  })

  it('a child refuses every write but a setting, even with the owner token', async () => {
    const { config } = await startAgentDashboard()
    const child = config.groups[0]!.childApi
    const write = async (path: string, method = 'PUT', prefix = '/owner-api/core/') =>
      (await fetch(new URL(prefix + path, child), { method, headers: json, body: '{}' })).status
    const { chats } = (await (await fetch(new URL('/owner-api/core/chats', child), { headers: auth })).json()) as {
      chats: { chatId: string }[]
    }
    for (const path of [
      `chats/${chats[0]!.chatId}/status`,
      `chats/${chats[0]!.chatId}/label`,
      'characters/mortar/footer'
    ]) {
      expect(await write(path)).toBe(403)
    }
    // The card's two writes pass the lock and meet their own checks. No other pack or method does.
    expect(await write('characters/mortar/studio')).toBe(400)
    expect(await write('characters/mortar/studio', 'DELETE')).toBe(400)
    expect(await write('characters/mortar/studio', 'POST')).toBe(403)
    expect(await write('characters/example/studio')).toBe(403)
    expect(await write('characters', 'POST')).toBe(403)
    expect(await write(`chats/${chats[0]!.chatId}/status`, 'PUT', '/api/')).toBe(403)
    expect(await write('characters', 'POST', '/api/')).toBe(403)
    // A setting passes the lock and meets its own check: no revision was sent.
    expect(await write('settings')).toBe(428)
  })
})

describe('the card on the dashboard', () => {
  type Dashboard = Awaited<ReturnType<typeof startAgentDashboard>>
  interface Card {
    inUse: string
    revision: string
    same: boolean
    broken: boolean
    card: { displayName: string; speechRules: string[] }
    rules: { external: string; internal: string }
  }
  const studio = 'owner-api/core/characters/mortar/studio'
  const read = async (origin: string) => (await (await fetch(`${origin}/api/card`, { headers: auth })).json()) as Card
  const send = async (origin: string, method: string, body: unknown) => {
    const response = await fetch(`${origin}/api/card`, { method, headers: json, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json() }
  }
  const rename = async (origin: string, displayName: string) =>
    send(origin, 'PUT', { expectedRevision: (await read(origin)).revision, patch: { card: { displayName } } })
  const childCard = async (dashboard: Dashboard, index: 0 | 1) =>
    (await (await fetch(new URL(studio, dashboard.config.groups[index]!.childApi), { headers: auth })).json()) as Card
  /** Changes one child behind the gateway's back. */
  const editChild = async (dashboard: Dashboard, index: 0 | 1, displayName: string) => {
    const { revision } = await childCard(dashboard, index)
    const body = JSON.stringify({ expectedRevision: revision, patch: { card: { displayName } } })
    const url = new URL(studio, dashboard.config.groups[index]!.childApi)
    expect((await fetch(url, { method: 'PUT', headers: json, body })).status).toBe(200)
  }
  /** A child that reads as usual and fails the writes `fails` picks, counted from 1. */
  const failWrites = async (
    dashboard: Dashboard,
    index: 0 | 1,
    fails: (write: number) => boolean,
    hold: () => Promise<void> = async () => {}
  ) => {
    const real = dashboard.config.groups[index]!.childApi
    let writes = 0
    const server = createServer(async (req, res) => {
      if (req.method !== 'GET' && fails(++writes)) {
        res.writeHead(500, { 'content-type': 'application/json' }).end('{}')
        return
      }
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      if (req.method !== 'GET') await hold()
      const upstream = await fetch(new URL(req.url!, real), {
        method: req.method!,
        headers: json,
        ...(chunks.length ? { body: Buffer.concat(chunks) } : {})
      })
      res.writeHead(upstream.status, { 'content-type': 'application/json' }).end(await upstream.text())
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => {
      server.closeAllConnections()
      server.close()
    })
    dashboard.config.groups[index]!.childApi = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }

  it('gives the rules each child runs with, and takes none', async () => {
    const { origin } = await startAgentDashboard()
    const { rules, revision } = await read(origin)
    for (const scope of ['external', 'internal'] as const) {
      expect(rules[scope]).toContain(readFileSync('prompts/mortar.md', 'utf8').trim())
      expect(rules[scope]).toContain(readFileSync(`prompts/mortar-${scope}.md`, 'utf8').trim())
    }
    expect(rules.external).not.toBe(rules.internal)
    const refused = await send(origin, 'PUT', { expectedRevision: revision, patch: { rules: { external: 'Any.' } } })
    expect(refused).toEqual({ status: 403, body: { error: 'field_locked' } })
  })

  // What the page's Save Again sends: a removal while the default is shown, else a save of nothing.
  it.each([
    ['the default', 1, 'DELETE', 'default'],
    ['an edited card', 0, 'PUT', 'edited']
  ] as const)('makes both children hold the card shown: %s', async (_shown, edited, method, inUse) => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    await editChild(dashboard, edited, 'One Side')
    const shown = await read(origin)
    expect(shown).toMatchObject({ same: false, inUse })
    const body = { expectedRevision: shown.revision, ...(method === 'PUT' ? { patch: {} } : {}) }
    expect((await send(origin, method, body)).status).toBe(200)
    expect(await read(origin)).toMatchObject({ same: true, inUse, card: shown.card })
    for (const index of [0, 1] as const) {
      expect(await childCard(dashboard, index)).toMatchObject({ inUse, card: shown.card })
    }
  })

  it('needs the owner token and a child that answers', async () => {
    const dashboard = await startAgentDashboard()
    for (const method of ['GET', 'PUT', 'DELETE']) {
      expect((await fetch(`${dashboard.origin}/api/card`, { method })).status).toBe(401)
    }
    dashboard.config.groups[1]!.childApi = 'http://127.0.0.1:9'
    expect((await fetch(`${dashboard.origin}/api/card`, { headers: auth })).status).toBe(502)
    const body = { expectedRevision: '0'.repeat(64) }
    expect((await send(dashboard.origin, 'DELETE', body)).status).toBe(502)
  })

  it('saves to both children, is used from the next message, and goes back', async () => {
    const dashboard = await startAgentDashboard()
    const { origin, children } = dashboard
    const before = await read(origin)
    expect(before).toMatchObject({ inUse: 'default', same: true, broken: false, defaultChanged: false })
    const rule = 'End every reply with the word pineapple.'
    const patch = { card: { speechRules: [rule] } }
    const saved = await send(origin, 'PUT', { expectedRevision: before.revision, patch })
    expect(saved).toMatchObject({ status: 200, body: { changed: true } })
    expect(await read(origin)).toMatchObject({ inUse: 'edited', same: true, card: { speechRules: [rule] } })
    for (const child of [children.external, children.internal]) {
      expect(JSON.stringify(child.model.requests)).not.toContain(rule)
      await child.say('What is still needed?')
      expect(JSON.stringify(child.model.requests.at(-1))).toContain(rule)
    }
    const stale = await send(origin, 'DELETE', { expectedRevision: before.revision })
    expect(stale).toEqual({ status: 409, body: { error: 'stale_revision' } })
    const removed = await send(origin, 'DELETE', { expectedRevision: (await read(origin)).revision })
    expect(removed).toMatchObject({ status: 200, body: { changed: true } })
    await children.external.say('And now?')
    expect(JSON.stringify(children.external.model.requests.at(-1)!.system)).not.toContain(rule)
  })

  it('passes on a refusal and takes 64 KB, for this route only', async () => {
    const { origin } = await startAgentDashboard()
    const { revision } = await read(origin)
    const put = (patch: unknown) => send(origin, 'PUT', { expectedRevision: revision, patch })
    expect(await put({ lines: {} })).toEqual({ status: 403, body: { error: 'field_locked' } })
    expect((await put({ card: { coreIdentity: 'a'.repeat(66_000) } })).status).toBe(400)
    // Over the other routes' 4 KB.
    expect((await put({ card: { coreIdentity: 'word '.repeat(1_200) } })).status).toBe(200)
    const mute = JSON.stringify({ chat: 'external', on: true, pad: 'a'.repeat(5_000) })
    const muted = await fetch(`${origin}/api/gateway/mute`, { method: 'POST', headers: json, body: mute })
    expect(muted.status).toBe(400)
  })

  it.each(['no copy', 'an edited card'])('puts the first child back when the second fails: %s', async (earlier) => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    if (earlier === 'an edited card') await rename(origin, 'Earlier Name')
    const before = await childCard(dashboard, 0)
    await failWrites(dashboard, 1, () => true)
    expect(await rename(origin, 'New Name')).toEqual({ status: 502, body: { error: 'child_unavailable' } })
    expect(await childCard(dashboard, 0)).toEqual(before)
    if (earlier === 'an edited card') {
      const removal = await send(origin, 'DELETE', { expectedRevision: before.revision })
      expect(removal.status).toBe(502)
      expect(await childCard(dashboard, 0)).toEqual(before)
    }
  })

  it('says the cards differ when putting back fails, and a save makes them the same', async () => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    const real = dashboard.config.groups[1]!.childApi
    await failWrites(dashboard, 0, (write) => write === 2)
    await failWrites(dashboard, 1, () => true)
    expect(await rename(origin, 'Only One')).toEqual({ status: 502, body: { error: 'cards_differ' } })
    expect((await read(origin)).same).toBe(false)
    dashboard.config.groups[1]!.childApi = real
    expect((await rename(origin, 'Both Again')).status).toBe(200)
    expect(await read(origin)).toMatchObject({ same: true, card: { displayName: 'Both Again' } })
    expect((await childCard(dashboard, 1)).card.displayName).toBe('Both Again')
  })

  it('brings two edited cards together, whole, or removes both', async () => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    await editChild(dashboard, 0, 'Buyer Side')
    const staff = await childCard(dashboard, 1)
    const url = new URL(studio, dashboard.config.groups[1]!.childApi)
    const patch = { card: { speechRules: ['Only the staff child has this.'] } }
    const body = JSON.stringify({ expectedRevision: staff.revision, patch })
    await fetch(url, { method: 'PUT', headers: json, body })
    expect((await read(origin)).same).toBe(false)
    const save = await send(origin, 'PUT', { expectedRevision: (await read(origin)).revision, patch: {} })
    expect(save.status).toBe(200)
    expect((await read(origin)).same).toBe(true)
    expect((await childCard(dashboard, 1)).card).toEqual((await childCard(dashboard, 0)).card)

    await editChild(dashboard, 1, 'Staff Side')
    const removed = await send(origin, 'DELETE', { expectedRevision: (await read(origin)).revision })
    expect(removed.status).toBe(200)
    expect(await read(origin)).toMatchObject({ inUse: 'default', same: true })
    expect((await childCard(dashboard, 1)).inUse).toBe('default')
  })

  it('refuses a reserved key as sent, and copies nothing for an empty save', async () => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    const { revision } = await read(origin)
    const body = `{"expectedRevision":"${revision}","patch":{"__proto__":{"a":1}}}`
    const response = await fetch(`${origin}/api/card`, { method: 'PUT', headers: json, body })
    expect([response.status, await response.json()]).toEqual([403, { error: 'field_locked' }])
    const empty = await send(origin, 'PUT', { expectedRevision: revision, patch: {} })
    expect(empty).toMatchObject({ status: 200, body: { changed: false, revision } })
    for (const child of [0, 1] as const) expect((await childCard(dashboard, child)).inUse).toBe('default')
  })

  it('leaves the staff card alone when a save changes nothing on the default', async () => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    await editChild(dashboard, 1, 'Staff Side')
    expect(await read(origin)).toMatchObject({ inUse: 'default', same: false, otherEdited: true })
    const { revision, card } = await read(origin)
    for (const patch of [{}, { card: { displayName: (card as { displayName: string }).displayName } }]) {
      const saved = await send(origin, 'PUT', { expectedRevision: revision, patch })
      expect(saved).toMatchObject({ status: 200, body: { changed: false, same: false } })
    }
    expect((await childCard(dashboard, 0)).inUse).toBe('default')
    expect((await childCard(dashboard, 1)).card.displayName).toBe('Staff Side')
  })

  it('passes on why the second child refuses a card, and puts the first back', async () => {
    const dashboard = await startAgentDashboard()
    const real = dashboard.config.groups[1]!.childApi
    const refusal = { error: 'invalid_body', reason: 'prompt over the ceiling' }
    const server = createServer(async (req, res) => {
      const upstream = req.method === 'GET' ? await fetch(new URL(req.url!, real), { headers: auth }) : null
      res.writeHead(upstream?.status ?? 400, { 'content-type': 'application/json' })
      res.end(upstream ? await upstream.text() : JSON.stringify(refusal))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => {
      server.closeAllConnections()
      server.close()
    })
    dashboard.config.groups[1]!.childApi = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    expect(await rename(dashboard.origin, 'Too Long')).toEqual({ status: 400, body: refusal })
    expect((await childCard(dashboard, 0)).inUse).toBe('default')
  })

  it('never interleaves two saves', async () => {
    const dashboard = await startAgentDashboard()
    const { origin } = dashboard
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let waiting = false
    await failWrites(
      dashboard,
      1,
      () => false,
      async () => {
        waiting = true
        await held
      }
    )
    const first = rename(origin, 'First')
    await expect.poll(() => waiting).toBe(true)
    // The first save is between its two writes, and the second is sent with what the page reads now.
    const second = rename(origin, 'Second')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect((await childCard(dashboard, 0)).card.displayName).toBe('First')
    release()
    expect((await first).status).toBe(200)
    expect((await second).status).toBe(200)
    expect(await read(origin)).toMatchObject({ same: true, card: { displayName: 'Second' } })
  })

  /** A child that says a write was good and does nothing, and reads only until then when `gone`. */
  const ignoreWrites = async (dashboard: Dashboard, index: 0 | 1, gone = false) => {
    const real = dashboard.config.groups[index]!.childApi
    let written = false
    const server = createServer(async (req, res) => {
      const answer = (status: number, body: string) =>
        res.writeHead(status, { 'content-type': 'application/json' }).end(body)
      if (req.method !== 'GET') {
        written = true
        return answer(200, JSON.stringify({ changed: true }))
      }
      if (gone && written) return answer(500, '{}')
      const upstream = await fetch(new URL(req.url!, real), { headers: auth })
      return answer(upstream.status, await upstream.text())
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => {
      server.closeAllConnections()
      server.close()
    })
    dashboard.config.groups[index]!.childApi = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }

  it.each([
    ['differ', false, false],
    ['cannot be read back', true, null]
  ] as const)('claims nothing about two cards that %s after a good save', async (_case, gone, same) => {
    const dashboard = await startAgentDashboard()
    await ignoreWrites(dashboard, 1, gone)
    expect(await rename(dashboard.origin, 'One Only')).toMatchObject({ status: 200, body: { same } })
  })

  it('says both hold the card after a save that reaches both', async () => {
    const { origin } = await startAgentDashboard()
    expect(await rename(origin, 'Both')).toMatchObject({ status: 200, body: { same: true } })
  })

  it('compares and repairs the voice alone, so a locked field never keeps two cards apart', async () => {
    const dashboard = await startAgentDashboard()
    const { origin, children } = dashboard
    await rename(origin, 'Edited')
    const moods = join(children.internal.dataDir, 'characters', 'mortar', 'moods.yml')
    const text = readFileSync(moods, 'utf8')
    writeFileSync(moods, text.replace(/^(\s+)stickers:/m, '$1stickerOdds: 0.5\n$1stickers:'))
    expect(readFileSync(moods, 'utf8')).not.toBe(text)
    expect((await read(origin)).same).toBe(true)
    await editChild(dashboard, 1, 'Staff Side')
    const saved = await send(origin, 'PUT', { expectedRevision: (await read(origin)).revision, patch: {} })
    expect(saved).toMatchObject({ status: 200, body: { same: true } })
    expect(readFileSync(moods, 'utf8')).toContain('stickerOdds: 0.5')
  })

  it.each([0, 1] as const)('writes neither child while child %i holds an unknown file', async (index) => {
    const dashboard = await startAgentDashboard()
    const { origin, children } = dashboard
    await rename(origin, 'Edited')
    const data = index === 0 ? children.external.dataDir : children.internal.dataDir
    writeFileSync(join(data, 'characters', 'mortar', 'notes.txt'), 'made up')
    expect(await read(origin)).toMatchObject({ unknown: true, inUse: 'edited' })
    const refused = { status: 409, body: { error: 'unknown_files' } }
    expect(await rename(origin, 'Two')).toEqual(refused)
    expect(await send(origin, 'DELETE', { expectedRevision: (await read(origin)).revision })).toEqual(refused)
    for (const child of [0, 1] as const) {
      expect((await childCard(dashboard, child)).card.displayName).toBe('Edited')
    }
  })

  it('says when a child needs a repair, and writes neither', async () => {
    const dashboard = await startAgentDashboard()
    const { origin, children } = dashboard
    await rename(origin, 'Edited')
    const stage = join(children.internal.dataDir, '.studio-stage')
    mkdirSync(stage, { recursive: true })
    const journal = { version: 2, id: 'mortar', opId: 'a'.repeat(32), phase: 'staged', at: '2026-12-23T00:00:00.000Z' }
    const removal = { ...journal, oldRevision: '0'.repeat(64), newRevision: '', removal: true }
    writeFileSync(join(stage, 'mortar.journal.json'), JSON.stringify(removal))
    expect(await read(origin)).toMatchObject({ stuck: true })
    const refused = { status: 409, body: { error: 'needs_repair' } }
    expect(await rename(origin, 'Two')).toEqual(refused)
    expect(await send(origin, 'DELETE', { expectedRevision: (await read(origin)).revision })).toEqual(refused)
    expect((await childCard(dashboard, 0)).card.displayName).toBe('Edited')
  })

  it('reports a broken copy in either child, keeps answering, and removes it', async () => {
    const dashboard = await startAgentDashboard()
    const { origin, children } = dashboard
    await rename(origin, 'Edited')
    writeFileSync(join(children.internal.dataDir, 'characters', 'mortar', 'card.yml'), 'displayName: [\n')
    expect(await read(origin)).toMatchObject({ broken: true, same: false })
    const asked = children.internal.model.requests.length
    await children.internal.say('What needs me?')
    expect(children.internal.model.requests.length).toBe(asked + 1)
    const removed = await send(origin, 'DELETE', { expectedRevision: (await read(origin)).revision })
    expect(removed.status).toBe(200)
    expect(await read(origin)).toMatchObject({ broken: false, same: true, inUse: 'default' })
  })
})

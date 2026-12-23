import { mkdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GroupGatewayConfig } from '../../src/group/config.js'
import { createDashboard } from '../../src/group/dashboard.js'
import { createGroupGateway } from '../../src/group/gateway.js'
import { createGroupState } from '../../src/group/state.js'
import { createLogger } from '../../src/records/logger.js'
import { tmpDir } from '../support/tmp.js'

const GROUP = '1234567890123456@g.us'
const MEMBER = '1234567890@s.whatsapp.net'
const TOKEN = 'a'.repeat(64)

const closers: (() => unknown)[] = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

async function listen(server: ReturnType<typeof createServer>): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const LINK = {
  state: 'waiting_for_scan',
  qr: 'QR-SECRET-TEXT',
  qrExpiresAt: '2030-01-01T00:01:00.000Z',
  since: '2030-01-01T00:00:00.000Z'
}

/** `old` is the bridge the live host runs: express answers 404 for a route it does not have. */
async function setup(kind: 'old' | 'new') {
  const calls: string[] = []
  const queue: unknown[] = []
  const bridge = await listen(
    createServer((req: IncomingMessage, res) => {
      calls.push(`${req.method} ${req.url}`)
      const send = (status: number, body: unknown) => res.writeHead(status).end(JSON.stringify(body))
      if (req.url === '/messages') return send(200, queue.splice(0))
      if (req.url === '/health') return send(200, { status: 'connected' })
      if (kind === 'new' && req.url === '/link') return send(200, { ...LINK, extra: 'not passed on' })
      if (kind === 'new' && req.url === '/link/start') return send(200, { state: 'disconnected', since: LINK.since })
      if (kind === 'new' && req.url === '/link/stop') return send(500, { error: 'internal' })
      res.writeHead(404).end('<!DOCTYPE html>Cannot GET')
    })
  )
  const dir = tmpDir()
  mkdirSync(join(dir, 'media'))
  const config: GroupGatewayConfig = {
    bridge,
    mortar: 'http://127.0.0.1:1/intake',
    mediaDirs: [join(dir, 'media')],
    stateFile: join(dir, 'state.json'),
    groups: [
      {
        id: GROUP,
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        child: 'http://127.0.0.1:1',
        childApi: 'http://127.0.0.1:1',
        members: [{ role: 'buyer', ids: [MEMBER], names: ['Gin Tan'] }]
      }
    ]
  }
  const logs: string[] = []
  const state = createGroupState(config.stateFile)
  const allowedFile = join(dir, 'allowed.json')
  const gateway = createGroupGateway({
    config,
    state,
    intakeKey: 'stub-key',
    logger: createLogger({ level: 'debug', module: 'group', sink: (line) => logs.push(line) }),
    childLines: new Set(),
    allowedFile,
    timing: { pollMs: 10 }
  })
  const dashboard = await listen(
    createDashboard({ config, state, clear: gateway.clear, ownerToken: TOKEN, siteDir: dir })
  )
  const call = (path: string, init: RequestInit & { token?: string } = {}) =>
    fetch(`${dashboard}/api/${path}`, {
      ...init,
      headers: { 'x-tolongai-token': init.token ?? TOKEN, ...(init.headers as Record<string, string>) }
    })
  return { call, calls, queue, gateway, config, logs, allowedFile }
}

const press = (since?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ since })
})

describe('the Phone routes', () => {
  it("answers the link's state and QR text, uncached, and nothing else of the bridge", async () => {
    const g = await setup('new')
    const answer = await g.call('phone')
    expect(answer.headers.get('cache-control')).toBe('no-store')
    expect(await answer.json()).toEqual(LINK)
    expect(await (await g.call('phone/start', press(LINK.since))).json()).toMatchObject({ state: 'disconnected' })
    const failed = await g.call('phone/stop', press())
    expect(failed.status).toBe(502)
    expect(await failed.json()).toEqual({ error: 'bridge_unavailable' })
    expect(g.calls).toEqual(['GET /link', 'GET /link', 'POST /link/start', 'POST /link/stop'])
    expect(g.logs.join('\n')).not.toContain('QR-SECRET')
  })

  it('presses nothing for a state that is over, or a start that names none', async () => {
    const g = await setup('new')
    for (const route of ['phone/start', 'phone/stop']) {
      const late = await g.call(route, press('2029-12-31T23:59:59.000Z'))
      expect([late.status, await late.json()]).toEqual([409, { error: 'state_changed' }])
    }
    expect((await g.call('phone/start', press())).status).toBe(400)
    expect((await g.call('phone/start', { method: 'POST' })).status).toBe(400)
    expect(g.calls.filter((call) => call.startsWith('POST'))).toEqual([])
  })

  it('refuses another key, another site and another method, and reaches no bridge', async () => {
    const g = await setup('new')
    for (const path of ['phone', 'phone/start', 'phone/stop']) {
      const method = path === 'phone' ? 'GET' : 'POST'
      expect((await g.call(path, { method, token: 'b'.repeat(64) })).status).toBe(401)
      expect((await g.call(path, { method, token: '' })).status).toBe(401)
      for (const headers of [{ origin: 'https://evil.example' }, { 'sec-fetch-site': 'cross-site' }]) {
        expect((await g.call(path, { method, headers })).status).toBe(403)
      }
      expect((await g.call(path, { method: method === 'GET' ? 'POST' : 'GET' })).status).toBe(405)
    }
    for (const path of ['external/phone', 'external/link', 'gateway/phone', 'phone/link', 'phone/start/x']) {
      expect((await g.call(path, { method: 'POST' })).status).toBe(404)
    }
    expect(g.calls).toEqual([])
  })

  it('answers unsupported with the old bridge', async () => {
    const g = await setup('old')
    for (const [path, method] of [
      ['phone', 'GET'],
      ['phone/start', 'POST'],
      ['phone/stop', 'POST']
    ] as const) {
      expect(await (await g.call(path, method === 'GET' ? {} : press(LINK.since))).json()).toEqual({
        state: 'unsupported'
      })
    }
  })

  it.each(['old', 'new'] as const)('keeps the services list as it was with the %s bridge', async (kind) => {
    const g = await setup(kind)
    expect(await (await g.call('gateway/services')).json()).toEqual({
      services: { gateway: 'active', 'WhatsApp bridge': 'active', 'external child': 'down' }
    })
  })
})

describe('the gateway and the new bridge', () => {
  it('writes the allowed senders at its start and again when asked, for its owner only', async () => {
    const g = await setup('old')
    g.gateway.start()
    closers.push(() => g.gateway.stop())
    const read = () => JSON.parse(readFileSync(g.allowedFile, 'utf8')) as unknown
    expect(read()).toEqual({ groups: [{ id: GROUP, senders: [MEMBER] }] })
    g.config.groups[0]?.members.push({ role: 'agent', ids: ['12345678901@s.whatsapp.net'], names: [] } as never)
    g.gateway.writeAllowed()
    expect(read()).toEqual({ groups: [{ id: GROUP, senders: [MEMBER, '12345678901@s.whatsapp.net'] }] })
  })

  it('keeps the newest unknown senders, and treats none as a message', async () => {
    const g = await setup('new')
    g.gateway.start()
    closers.push(() => g.gateway.stop())
    const unknown = (n: number, chatId = GROUP) => ({
      unknown: true,
      chatId,
      senderId: `123456789${n}@s.whatsapp.net`,
      senderName: `Person ${n}`
    })
    g.queue.push(...[1, 2, 3, 4, 5, 6, 2].map((n) => unknown(n)), unknown(9, '123456789012@g.us'))
    await vi.waitFor(() => expect(g.gateway.strangers(GROUP)).toHaveLength(5))
    expect(g.gateway.strangers(GROUP).map((s) => s.name)).toEqual([3, 4, 5, 6, 2].map((n) => `Person ${n}`))
    expect(g.gateway.strangers('123456789012@g.us')).toEqual([])
    expect(g.logs.join('\n')).not.toMatch(/unread|receive_failed|Person|\d{9}/)
  })
})

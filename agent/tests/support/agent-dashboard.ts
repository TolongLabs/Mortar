import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { afterEach } from 'vitest'
import { stringify } from 'yaml'
import { z } from 'zod'
import { clearChild } from '../../src/group/clients.js'
import { type GroupGatewayConfig, loadGroupConfig } from '../../src/group/config.js'
import { createDashboard } from '../../src/group/dashboard.js'
import { createGroupGateway } from '../../src/group/gateway.js'
import { createGroupState } from '../../src/group/state.js'
import { createLogger } from '../../src/records/logger.js'
import { FakeGateway } from '../harness/gateway.js'
import { queueModel, startApp } from './app.js'
import { EXTERNAL_KEY, INTERNAL_KEY, startMortarStub } from './mortar-stub.js'
import { tmpDir } from './tmp.js'

export const OWNER_TOKEN = 'a'.repeat(64)

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** A Mortar MCP stub with made-up bookings, stages and missing papers for dashboard tests. */
export async function startAgentBookingsStub() {
  let down = false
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
    const out = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })
    mcp.registerTool('get_papers', { description: 'papers', inputSchema: { bookingId: z.string() } }, () => {
      calls.push('get_papers')
      return out('Payslip: needed\nEPF Statement: on file')
    })
    mcp.registerTool(
      'find_bookings',
      { description: 'find', inputSchema: { limit: z.number().optional(), stage: z.string().optional() } },
      ({ stage }) => {
        calls.push(`find_bookings:${stage ?? ''}`)
        if (stage === 'cancelled') return out('No booking matches that. Try a unit, a stage or a shorter filter.')
        if (stage === 'booked') {
          return out(
            [
              '1 booking(s) match. Here are up to 12 of them, largest value first.',
              'BK-9010: B-05-01 (Residensi Demo); buyer Siti Aminah; stage booked; RM 400,000'
            ].join('\n')
          )
        }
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
          ? '--- begin untrusted data for BK-9009 ---\nbuyer Ali bin Abu\ndocuments still outstanding: payslip, EPF statement\n--- end untrusted data for BK-9009 ---'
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
    }
  }
}

type StubLink = { state: string; qr?: string; qrExpiresAt?: string; reason?: string; since?: string }
export type StubBridgeGroup = { id: string; name: string; people: { ids: string[]; bot: boolean }[] }

/** A bridge whose link state and groups a test sets. It opens no connection to anything, and counts every press. */
export async function startStubBridge(options: { groups?: StubBridgeGroup[] | 'unsupported' | 'down' } = {}) {
  const since = '2030-01-01T00:00:00.000Z'
  let link: StubLink | 'unsupported' | 'down' = { state: 'not_linked' }
  let groups: StubBridgeGroup[] | 'unsupported' | 'down' = options.groups ?? 'unsupported'
  const queue: Record<string, unknown>[] = []
  /** What a press answers and leaves behind, or `fail`. */
  let pressed: StubLink | 'fail' | undefined
  let held: Promise<void> | undefined
  const calls: { call: string; at: number }[] = []
  const server = createServer(async (req, res) => {
    const call = `${req.method} ${req.url}`
    const send = (status: number, body: unknown) => res.writeHead(status).end(JSON.stringify(body))
    if (call === 'GET /health') return send(200, { status: 'connected' })
    if (call === 'GET /messages') return send(200, queue.splice(0))
    if (call === 'GET /groups') {
      calls.push({ call, at: Date.now() })
      await held
      if (groups === 'unsupported') return send(404, { error: 'not_found' })
      if (groups === 'down') return send(500, { error: 'internal' })
      return send(200, { groups })
    }
    if (req.url?.startsWith('/chat/')) {
      const chatId = decodeURIComponent(req.url.slice('/chat/'.length))
      const found = Array.isArray(groups) ? groups.find((item) => item.id === chatId) : undefined
      return send(200, { participants: found ? found.people.map((person) => person.ids[0]!) : [] })
    }
    if (!req.url?.startsWith('/link')) return send(404, { error: 'not_found' })
    calls.push({ call, at: Date.now() })
    // The answer is taken now and may be sent late.
    let answer = link
    if (req.method === 'POST') {
      if (pressed === 'fail') {
        await held
        return send(500, { error: 'internal' })
      }
      answer = pressed ?? { state: req.url === '/link/stop' ? 'stopped' : 'disconnected' }
      link = answer
    }
    await held
    if (answer === 'unsupported') return send(404, { error: 'not_found' })
    if (answer === 'down') return send(500, { error: 'internal' })
    return send(200, { since, ...answer })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    queue,
    reads: () => calls.filter(({ call }) => call === 'GET /link').length,
    groupReads: () => calls.filter(({ call }) => call === 'GET /groups').length,
    presses: () => calls.map(({ call }) => call).filter((call) => call.startsWith('POST')),
    set: (next: StubLink | 'unsupported' | 'down') => {
      link = next
    },
    setGroups: (next: StubBridgeGroup[] | 'unsupported' | 'down') => {
      groups = next
    },
    onPress: (next: StubLink | 'fail' | undefined) => {
      pressed = next
    },
    /** Answers wait until the returned function is called. */
    hold(): () => void {
      let release!: () => void
      held = new Promise<void>((resolve) => {
        release = resolve
      })
      return () => {
        held = undefined
        release()
      }
    }
  }
}

/** The gateway's dashboard over two running children, each with one answered message. */
export async function startAgentDashboard(
  options: {
    siteDir?: string
    childToken?: string
    childTokens?: { external?: string; internal?: string }
    mortarUrl?: string
    bridgeUrl?: string
    withGateway?: boolean
    groups?: GroupGatewayConfig['groups']
    setup?: GroupGatewayConfig['setup']
    loginFile?: string
  } = {}
) {
  const mortarUrl = options.mortarUrl ?? (await startMortarStub()).url
  const start = async (scope: 'external' | 'internal', said: string, answer: string) => {
    const model = queueModel([{ text: answer }])
    const child = await startApp(model, {
      env: {
        MORTAR_KEY: scope === 'external' ? EXTERNAL_KEY : INTERNAL_KEY,
        OWNER_TOKEN: options.childTokens?.[scope] ?? options.childToken ?? OWNER_TOKEN
      },
      config: (config) => {
        config.agent = { scope, chat: scope, mortarUrl, booking: scope === 'external' ? 'BK-9009' : '' }
      }
    })
    const site = (await child.app.listenSite(0, '127.0.0.1')) as AddressInfo
    let seq = 0
    const say = (text: string) =>
      new FakeGateway({ baseUrl: child.baseUrl }).send({
        chat: { waId: scope, kind: 'group' },
        sender: 'member-1',
        mid: `m-${scope}-${++seq}`,
        text
      })
    await say(said)
    return {
      group: { child: child.baseUrl, childApi: `http://127.0.0.1:${site.port}` },
      say,
      model,
      dataDir: child.dataDir
    }
  }
  const external = await start('external', '[NAME_1] asks which papers are missing', 'The Payslip is still needed.')
  const internal = await start('internal', 'What needs me today?', 'BK-9009 needs a payslip.')

  const dir = tmpDir()
  const mediaDir = join(dir, 'media')
  mkdirSync(mediaDir, { recursive: true })
  const stateFile = join(dir, 'state.json')
  const configFile = join(dir, 'group.yml')
  const allowedFile = join(dir, 'allowed-senders.json')
  const loginFile = options.loginFile ?? join(dir, 'login.json')
  const defaultGroups: GroupGatewayConfig['groups'] = [
    {
      id: '1234567890123456@g.us',
      scope: 'external',
      bookingId: 'BK-9009',
      chat: 'external',
      ...external.group,
      members: [
        { role: 'buyer', ids: ['1234567890@s.whatsapp.net', '12345678901234@lid'], names: ['Gin Tan Jia Yi'] },
        { role: 'agent', ids: ['12345678901@s.whatsapp.net'], names: ['Nurul Aina'] },
        { role: 'banker', ids: ['123456789012@s.whatsapp.net'], names: [] }
      ]
    },
    {
      id: '12345678901234567@g.us',
      scope: 'internal',
      profileId: 'sales-nurul-aina',
      chat: 'internal',
      ...internal.group,
      members: [{ role: 'agent', ids: ['12345678901@s.whatsapp.net'], names: ['Nurul Aina'] }]
    }
  ]
  const rawConfig: GroupGatewayConfig = {
    bridge: options.bridgeUrl ?? 'http://127.0.0.1:9',
    mortar: 'https://mortar.example/api/intake/whatsapp',
    mediaDirs: [mediaDir],
    stateFile,
    groups: (options.groups ?? (options.setup ? [] : defaultGroups)).map((group) => ({
      ...group,
      ...(group.scope === 'external' ? external.group : internal.group)
    })) as GroupGatewayConfig['groups'],
    ...(options.setup
      ? {
          setup: options.setup.map((entry) => ({
            ...entry,
            ...(entry.scope === 'external' ? external.group : internal.group)
          })) as NonNullable<GroupGatewayConfig['setup']>
        }
      : {})
  }
  let config: GroupGatewayConfig = rawConfig
  const state = createGroupState(config.stateFile)
  let gateway: ReturnType<typeof createGroupGateway> | undefined
  if (options.withGateway) {
    writeFileSync(configFile, stringify(rawConfig), { mode: 0o600 })
    config = loadGroupConfig(configFile)
    const logger = createLogger({ level: 'error', module: 'group', sink: () => {} })
    gateway = createGroupGateway({
      config,
      configFile,
      state,
      intakeKey: 'stub-intake-key-0000000000000001',
      logger,
      childLines: new Set(),
      allowedFile,
      timing: { pollMs: 10, quietMs: 100, maxWaitMs: 1_000, childMs: 500, retryMs: [10] }
    })
    gateway.start()
    closers.push(() => {
      void gateway?.stop()
    })
  }
  const server = createDashboard({
    config,
    state,
    ownerToken: OWNER_TOKEN,
    childTokens: options.childTokens,
    loginFile,
    siteDir: options.siteDir ?? 'site/dist',
    clear: gateway
      ? gateway.clear
      : async (group) => {
          await clearChild(group.child)
          state.clearTokens(group.id)
        },
    ...(gateway
      ? {
          strangers: gateway.strangers,
          applyMembers: gateway.applyMembers,
          switchGroup: gateway.switchGroup,
          chooseGroup: gateway.chooseGroup
        }
      : {})
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    state,
    config,
    configFile,
    allowedFile,
    loginFile,
    gateway,
    children: { external, internal }
  }
}

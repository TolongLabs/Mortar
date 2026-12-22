import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'
import { hostAllowed, originAllowed } from '../../src/api/writes.js'
import {
  ensureGroupConfig,
  groupRevision,
  loadGroupConfig,
  type SetupEntry,
  validateGroupConfig,
  writeGroupConfig
} from '../../src/group/config.js'
import { createDashboard } from '../../src/group/dashboard.js'
import { createGroupGateway } from '../../src/group/gateway.js'
import { consumeLoginCode, createLoginCode } from '../../src/group/login.js'
import { createGroupState } from '../../src/group/state.js'
import { createLogger } from '../../src/records/logger.js'
import { tmpDir } from '../support/tmp.js'

const OWNER = 'a'.repeat(64)
const CHILD_EXT = 'b'.repeat(64)
const CHILD_INT = 'c'.repeat(64)
const BOT = '123456789'
const BOT_ID = `${BOT}@s.whatsapp.net`
const EXT_GID = '1234567890123456@g.us'
const INT_GID = '12345678901234567@g.us'
const BUYER = '1234567890@s.whatsapp.net'
const AGENT = '12345678901@s.whatsapp.net'
const STRANGER = '123456789012@s.whatsapp.net'

const closers: (() => Promise<unknown> | unknown)[] = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

async function serve(
  handler: (
    req: IncomingMessage,
    body: Buffer
  ) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>
): Promise<string> {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const answer = await handler(req, Buffer.concat(chunks))
    res.writeHead(answer.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

function runMain(args: string[], env: Record<string, string | undefined>) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve) => {
    execFile(
      process.execPath,
      ['--import', 'tsx', 'src/group/main.ts', ...args],
      { env: { PATH: process.env['PATH'], ...env } },
      (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, stdout, stderr })
    )
  })
}

async function setupEnv(options: { partial?: boolean; childTokens?: { external?: string; internal?: string } } = {}) {
  const dir = tmpDir()
  const media = join(dir, 'media')
  mkdirSync(media, { recursive: true })
  const queue: Record<string, unknown>[] = []
  const sent: { chatId: string; message: string }[] = []
  const bridgeCalls: string[] = []
  const bridgeGroups = [
    {
      id: EXT_GID,
      name: 'Buyer Group',
      people: [
        { ids: [BUYER], bot: false },
        { ids: [AGENT], bot: false },
        { ids: [BOT_ID], bot: true }
      ]
    },
    {
      id: INT_GID,
      name: 'Staff Group',
      people: [
        { ids: [AGENT], bot: false },
        { ids: [BOT_ID], bot: true }
      ]
    }
  ]

  const bridge = await serve((req, body) => {
    bridgeCalls.push(`${req.method} ${req.url}`)
    if (req.url === '/health') return { body: { status: 'connected' } }
    if (req.url === '/messages') return { body: queue.splice(0) }
    if (req.url === '/groups') return { body: { groups: bridgeGroups } }
    if (req.url?.startsWith('/chat/')) {
      const chatId = decodeURIComponent(req.url.slice('/chat/'.length))
      const g = bridgeGroups.find((item) => item.id === chatId)
      return { body: { participants: g ? g.people.map((p) => p.ids[0]!) : [] } }
    }
    if (req.url === '/send') {
      sent.push(JSON.parse(body.toString()) as { chatId: string; message: string })
      return { body: { success: true } }
    }
    return { status: 404, body: { error: 'not_found' } }
  })

  const intake: Record<string, unknown>[] = []
  const mortar = await serve(async (req, body) => {
    const form = await new Response(new Uint8Array(body), {
      headers: { 'content-type': req.headers['content-type'] ?? '' }
    }).formData()
    intake.push(JSON.parse(form.get('payload') as string) as Record<string, unknown>)
    return {
      body: {
        reply: 'Got it.',
        facts: { filed: ['Payslip'], alreadyOnFile: [], held: 0, refused: 0, needed: ['Tax Form'] }
      }
    }
  })

  const makeChild = async (expectedToken?: string) => {
    const turns: string[] = []
    const apiTokens: string[] = []
    const state = { forgets: 0, forgetStatus: 200 }
    const url = await serve((req, body) => {
      if (req.url === '/health') return { body: { status: 'ready' } }
      if (req.url === '/v1/agent/forget') {
        state.forgets++
        return { status: state.forgetStatus, body: {} }
      }
      if (req.url?.startsWith('/owner-api/core/')) {
        const token = String(req.headers['x-tolongai-token'] ?? '')
        apiTokens.push(token)
        if (expectedToken && token !== expectedToken) return { status: 401, body: { error: 'owner_token_required' } }
        return { body: { ok: true } }
      }
      const parsed = JSON.parse(body.toString()) as { messages: { content: string }[] }
      turns.push(parsed.messages[0]?.content ?? '')
      return { body: { choices: [{ message: { content: 'Noted.' } }] } }
    })
    return { url, turns, apiTokens, state }
  }

  const external = await makeChild(options.childTokens?.external)
  const internal = await makeChild(options.childTokens?.internal)

  const configFile = join(dir, 'group.yml')
  const stateFile = join(dir, 'state.json')
  const allowedFile = join(dir, 'allowed-senders.json')
  const loginFile = join(dir, 'login.json')

  const raw = {
    bridge,
    mortar: `${mortar}/api/intake/whatsapp`,
    mediaDirs: [media],
    stateFile,
    groups: options.partial
      ? [
          {
            id: EXT_GID,
            scope: 'external' as const,
            bookingId: 'BK-9009',
            chat: 'external',
            child: external.url,
            childApi: external.url,
            members: [
              { role: 'buyer' as const, ids: [BUYER], names: ['Gin Tan'] },
              { role: 'agent' as const, ids: [AGENT], names: ['Nurul Aina'] }
            ]
          }
        ]
      : [],
    setup: options.partial
      ? [
          {
            scope: 'internal' as const,
            profileId: 'sales-nurul-aina',
            chat: 'internal',
            child: internal.url,
            childApi: internal.url
          }
        ]
      : [
          {
            scope: 'external' as const,
            bookingId: 'BK-9009',
            chat: 'external',
            child: external.url,
            childApi: external.url
          },
          {
            scope: 'internal' as const,
            profileId: 'sales-nurul-aina',
            chat: 'internal',
            child: internal.url,
            childApi: internal.url
          }
        ]
  }
  writeFileSync(configFile, stringify(raw), { mode: 0o600 })
  const config = loadGroupConfig(configFile)
  const logs: string[] = []
  const logger = createLogger({ level: 'debug', module: 'group', sink: (line) => logs.push(line) })
  const state = createGroupState(stateFile)
  const gateway = createGroupGateway({
    config,
    configFile,
    state,
    intakeKey: 'stub-intake-key-0000000000000001',
    logger,
    childLines: new Set(),
    allowedFile,
    timing: { pollMs: 10, quietMs: 50, maxWaitMs: 500, childMs: 500, retryMs: [10] }
  })
  gateway.start()
  closers.push(() => gateway.stop())

  const server = createDashboard({
    config,
    state,
    clear: gateway.clear,
    strangers: gateway.strangers,
    applyMembers: gateway.applyMembers,
    switchGroup: gateway.switchGroup,
    chooseGroup: gateway.chooseGroup,
    childTokens: options.childTokens,
    loginFile,
    logger,
    ownerToken: OWNER,
    siteDir: dir
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const api = async (path: string, init: RequestInit & { token?: string } = {}) => {
    const headers: Record<string, string> = {
      ...(init.token === '' ? {} : { 'x-tolongai-token': init.token ?? OWNER }),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers as Record<string, string>)
    }
    const res = await fetch(`${origin}/api/${path}`, { ...init, headers })
    const text = await res.text()
    return { status: res.status, headers: res.headers, json: text ? JSON.parse(text) : {} }
  }

  let seq = 0
  const say = (chatId: string, senderId: string, body: string, extra: Record<string, unknown> = {}) => {
    queue.push({
      messageId: `3EB0${++seq}`,
      chatId,
      senderId,
      senderName: 'WA Name',
      isGroup: true,
      body,
      hasMedia: false,
      mediaType: '',
      mediaUrls: [],
      mentionedIds: [BOT_ID],
      quotedParticipant: null,
      botIds: [BOT_ID],
      timestamp: Math.floor(Date.now() / 1000),
      ...extra
    })
  }
  const file = (chatId: string, senderId: string, name: string) => {
    const path = join(media, `doc_0123456789ab_${name}`)
    writeFileSync(path, 'bytes')
    say(chatId, senderId, '[document received]', {
      hasMedia: true,
      mediaType: 'document',
      mediaUrls: [path],
      mentionedIds: []
    })
    return path
  }

  return {
    dir,
    media,
    configFile,
    stateFile,
    allowedFile,
    loginFile,
    config,
    state,
    gateway,
    external,
    internal,
    bridgeCalls,
    queue,
    sent,
    intake,
    logs,
    origin,
    api,
    say,
    file
  }
}

describe('config setup list and service host rules', () => {
  const base = {
    bridge: 'http://127.0.0.1:3010',
    mortar: 'https://mortar.example/api/intake/whatsapp',
    mediaDirs: ['/media/.hermes/document_cache'],
    stateFile: '/config/state.json'
  }
  const extSetup: SetupEntry = {
    scope: 'external',
    bookingId: 'BK-9009',
    chat: 'external',
    child: 'http://external:9881',
    childApi: 'http://external:9890'
  }
  const intSetup: SetupEntry = {
    scope: 'internal',
    profileId: 'sales-nurul-aina',
    chat: 'internal',
    child: 'http://internal:9881',
    childApi: 'http://internal:9890'
  }

  it('allows empty groups only while setup is non-empty and enforces service host matching', () => {
    const loaded = validateGroupConfig({ ...base, groups: [], setup: [extSetup, intSetup] })
    expect(loaded.groups).toEqual([])
    expect(loaded.setup).toHaveLength(2)

    expect(() => validateGroupConfig({ ...base, groups: [] })).toThrow(/groups/)
    expect(() => validateGroupConfig({ ...base, groups: [], setup: [] })).toThrow(/groups/)

    // Cross-scope service host is rejected
    expect(() =>
      validateGroupConfig({
        ...base,
        groups: [],
        setup: [{ ...extSetup, child: 'http://internal:9881' }]
      })
    ).toThrow(/service host/)
    expect(() =>
      validateGroupConfig({
        ...base,
        groups: [],
        setup: [{ ...intSetup, childApi: 'http://external:9890' }]
      })
    ).toThrow(/service host/)
    // Wrong chat name with service host
    expect(() =>
      validateGroupConfig({
        ...base,
        groups: [],
        setup: [{ ...extSetup, chat: 'buyer-room' }]
      })
    ).toThrow(/service host/)
    // Disallowed hosts, schemes, paths, ports
    for (const bad of [
      'https://external:9881',
      'http://external:9881/path',
      'http://other:9881',
      'http://external:0',
      'http://external:70000'
    ]) {
      expect(() =>
        validateGroupConfig({
          ...base,
          groups: [],
          setup: [{ ...extSetup, child: bad }]
        })
      ).toThrow()
    }
    // Same chat in both groups and setup is rejected
    expect(() =>
      validateGroupConfig({
        ...base,
        groups: [
          {
            ...extSetup,
            id: EXT_GID,
            members: [{ role: 'buyer', ids: [BUYER], names: ['Gin Tan'] }]
          }
        ],
        setup: [extSetup]
      })
    ).toThrow(/share a chat/)
  })
})

describe('first start config creation', () => {
  const validEnv = {
    MORTAR_URL: 'https://mortar.example',
    AGENT_BOOKING: 'BK-9009',
    AGENT_PROFILE: 'sales-nurul-aina'
  }

  it('keeps the config that another gateway wrote while this one was starting', () => {
    const dir = tmpDir()
    const file = join(dir, 'group.yml')
    const other = ensureGroupConfig(join(dir, 'other.yml'), { ...validEnv, AGENT_BOOKING: 'BK-0001' })
    const env = {
      ...validEnv,
      get AGENT_PROFILE() {
        if (!existsSync(file)) writeGroupConfig(file, other)
        return validEnv.AGENT_PROFILE
      }
    }
    expect(ensureGroupConfig(file, env).setup).toEqual(other.setup)
    expect(readdirSync(dir).sort()).toEqual(['group.yml', 'other.yml'])
  })

  it('writes the first config atomically with 0600 and ignores env vars once it exists', () => {
    const dir = tmpDir()
    const file = join(dir, 'group.yml')
    const first = ensureGroupConfig(file, validEnv)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(first.groups).toEqual([])
    expect(first.mortar).toBe('https://mortar.example/api/intake/whatsapp')
    expect(first.stateFile).toBe(join(dir, 'state.json'))
    expect(first.mediaDirs).toEqual([
      '/media/.hermes/document_cache',
      '/media/.hermes/image_cache',
      '/media/.hermes/audio_cache'
    ])
    expect(first.setup).toEqual([
      {
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        child: 'http://external:9881',
        childApi: 'http://external:9890'
      },
      {
        scope: 'internal',
        profileId: 'sales-nurul-aina',
        chat: 'internal',
        child: 'http://internal:9881',
        childApi: 'http://internal:9890'
      }
    ])

    // Existing file wins even with different or invalid env vars
    const again = ensureGroupConfig(file, { MORTAR_URL: 'not-a-url', AGENT_BOOKING: 'BAD', AGENT_PROFILE: '' })
    expect(again.mortar).toBe('https://mortar.example/api/intake/whatsapp')
    expect(again.setup?.[0]).toMatchObject({ bookingId: 'BK-9009' })
  })

  it('stops without overwriting when the existing file is invalid or unreadable', () => {
    const dir = tmpDir()
    const badFile = join(dir, 'bad.yml')
    writeFileSync(badFile, 'groups: [broken')
    expect(() => ensureGroupConfig(badFile, validEnv)).toThrow(/not valid/)
    expect(readFileSync(badFile, 'utf8')).toBe('groups: [broken')

    const dirAsFile = join(dir, 'as-dir.yml')
    mkdirSync(dirAsFile)
    expect(() => ensureGroupConfig(dirAsFile, validEnv)).toThrow(/cannot be read/)

    const missingEnvFile = join(dir, 'missing.yml')
    expect(() => ensureGroupConfig(missingEnvFile, { AGENT_BOOKING: 'BK-9009' })).toThrow(/MORTAR_URL/)
    expect(() => ensureGroupConfig(missingEnvFile, { ...validEnv, MORTAR_URL: 'https://mortar.example/path' })).toThrow(
      /https origin/
    )
    expect(() => ensureGroupConfig(missingEnvFile, { ...validEnv, MORTAR_URL: 'http://mortar.example' })).toThrow(
      /https origin/
    )
    expect(existsSync(missingEnvFile)).toBe(false)
  })
})

describe('incomplete setup mode and first group pick', () => {
  it('answers nothing, deletes incoming files, learns unknown senders, and begins after last pick without restart', async () => {
    const g = await setupEnv({ partial: true })

    // Unknown sender in chosen group is learned
    g.queue.push({ unknown: true, chatId: EXT_GID, senderId: STRANGER, senderName: 'New Person', ids: [STRANGER] })
    // Incoming message with file in chosen group is NOT sent to Mortar or child, and file IS deleted
    const dropped = g.file(EXT_GID, BUYER, 'payslip.pdf')
    g.say(EXT_GID, BUYER, 'hello before setup completes')
    // A command is answered without a batch, so only the first guard stops it.
    g.say(EXT_GID, BUYER, '/help')
    await vi.waitFor(() => expect(g.gateway.strangers(EXT_GID)).toHaveLength(1))
    await vi.waitFor(() => expect(existsSync(dropped)).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(g.intake).toHaveLength(0)
    expect(g.external.turns).toHaveLength(0)
    expect(g.internal.turns).toHaveLength(0)
    expect(g.sent).toHaveLength(0)

    // Groups list shows setup entry with needsGroup
    const groupsList = await g.api('gateway/groups')
    expect(groupsList.status).toBe(200)
    expect(groupsList.json.groups).toHaveLength(2)
    expect(groupsList.json.groups.find((item: { scope: string }) => item.scope === 'internal')).toMatchObject({
      chat: 'internal',
      needsGroup: true,
      muted: true,
      members: []
    })

    // Roster for setup scope does not call bridge.groups
    g.bridgeCalls.length = 0
    const roster = await g.api('gateway/roster?chat=internal')
    expect(roster.status).toBe(200)
    expect(roster.json).toMatchObject({
      group: { handle: null, name: null },
      people: [],
      members: [],
      exact: false,
      needsGroup: true
    })
    expect(g.bridgeCalls.filter((c) => c === 'GET /groups')).toHaveLength(0)

    // Pick internal group: child memory cleared first
    const found = await g.api('gateway/found')
    const staffHandle = found.json.groups.find((item: { name: string }) => item.name === 'Staff Group').handle
    const staffRoster = await g.api(`gateway/roster?chat=internal&group=${staffHandle}`)
    const agentHandle = staffRoster.json.people.find((p: { bot: boolean }) => !p.bot).handle
    const picked = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'internal',
        expectedRevision: staffRoster.json.revision,
        group: staffHandle,
        members: [{ handle: agentHandle, role: 'agent', names: ['Nurul Aina'] }]
      })
    })
    expect(picked.status).toBe(200)
    expect(g.internal.state.forgets).toBe(1)
    expect(g.state.muted(INT_GID)).toBe(false)
    expect(loadGroupConfig(g.configFile).setup).toBeUndefined()
    expect(loadGroupConfig(g.configFile).groups).toHaveLength(2)

    // What the bridge still held from before the last pick is not answered, not filed, and deleted.
    const before = Math.floor(Date.now() / 1000) - 1
    const waiting = g.file(EXT_GID, BUYER, 'before.pdf')
    for (const message of g.queue) message['timestamp'] = before
    g.say(INT_GID, AGENT, '/help', { timestamp: before })
    g.say(INT_GID, AGENT, 'asked before', { timestamp: before })
    await vi.waitFor(() => expect(existsSync(waiting)).toBe(false))
    await new Promise((resolve) => setTimeout(resolve, 150))
    expect([g.intake.length, g.internal.turns.length, g.sent.length]).toEqual([0, 0, 0])
    expect(createGroupState(g.stateFile).since(EXT_GID)).toBeGreaterThan(before + 1)

    // Answering starts without a restart
    g.say(INT_GID, AGENT, 'what is pending?', { timestamp: before + 3 })
    await vi.waitFor(() => expect(g.internal.turns).toHaveLength(1))
    expect(g.sent).toHaveLength(1)
  })

  it('answers nothing after the first pick while another scope stays in setup, and handles clear/write failures', async () => {
    const g = await setupEnv()
    const found = await g.api('gateway/found')
    const extHandle = found.json.groups.find((item: { name: string }) => item.name === 'Buyer Group').handle
    const intHandle = found.json.groups.find((item: { name: string }) => item.name === 'Staff Group').handle
    const extRoster = await g.api(`gateway/roster?chat=external&group=${extHandle}`)
    const buyerHandle = extRoster.json.people.find((p: { lastFour: string }) => p.lastFour.endsWith('7890')).handle

    // Failing clear changes nothing
    g.external.state.forgetStatus = 500
    const failedClear = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: extRoster.json.revision,
        group: extHandle,
        members: [{ handle: buyerHandle, role: 'buyer', names: ['Gin Tan'] }]
      })
    })
    expect([failedClear.status, failedClear.json]).toEqual([502, { error: 'not_cleared' }])
    expect(loadGroupConfig(g.configFile).groups).toHaveLength(0)
    expect(loadGroupConfig(g.configFile).setup).toHaveLength(2)

    // Failing config write rolls back allowed file and state
    g.external.state.forgetStatus = 200
    const beforeConfig = readFileSync(g.configFile, 'utf8')
    const beforeAllowed = existsSync(g.allowedFile) ? readFileSync(g.allowedFile, 'utf8') : ''
    mkdirSync(`${g.configFile}.next`)
    const failedSave = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: extRoster.json.revision,
        group: extHandle,
        members: [{ handle: buyerHandle, role: 'buyer', names: ['Gin Tan'] }]
      })
    })
    expect([failedSave.status, failedSave.json]).toEqual([502, { error: 'not_saved' }])
    expect(readFileSync(g.configFile, 'utf8')).toBe(beforeConfig)
    expect(readFileSync(g.allowedFile, 'utf8')).toBe(beforeAllowed)
    expect(loadGroupConfig(g.configFile).groups).toHaveLength(0)
    expect(readFileSync(g.stateFile, 'utf8')).not.toContain(EXT_GID)
    rmdirSync(`${g.configFile}.next`)

    // Stale revision check works for setup scope
    const stale = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: '0'.repeat(64),
        group: extHandle,
        members: [{ handle: buyerHandle, role: 'buyer', names: ['Gin Tan'] }]
      })
    })
    expect([stale.status, stale.json]).toEqual([409, { error: 'stale_revision' }])

    // Same group picked for both scopes at once: exactly one wins, the other gets 409 group_in_use
    const intRosterOnExt = await g.api(`gateway/roster?chat=internal&group=${extHandle}`)
    const agentOnExt = intRosterOnExt.json.people.find((p: { lastFour: string }) => p.lastFour.endsWith('901')).handle
    const [r1, r2] = await Promise.all([
      g.api('gateway/group', {
        method: 'PUT',
        body: JSON.stringify({
          chat: 'external',
          expectedRevision: extRoster.json.revision,
          group: extHandle,
          members: [{ handle: buyerHandle, role: 'buyer', names: ['Gin Tan'] }]
        })
      }),
      g.api('gateway/group', {
        method: 'PUT',
        body: JSON.stringify({
          chat: 'internal',
          expectedRevision: intRosterOnExt.json.revision,
          group: extHandle,
          members: [{ handle: agentOnExt, role: 'agent', names: ['Nurul Aina'] }]
        })
      })
    ])
    expect([r1.status, r2.status].sort()).toEqual([200, 409])
    const winner = r1.status === 200 ? 'external' : 'internal'
    const winnerId = loadGroupConfig(g.configFile).groups[0]!.id
    expect(winnerId).toBe(EXT_GID)
    expect(g.state.muted(EXT_GID)).toBe(false)
    const loser = r1.status === 409 ? r1 : r2
    expect(loser.json).toEqual({ error: 'group_in_use' })
    expect(loadGroupConfig(g.configFile).setup?.map((item) => item.scope)).not.toContain(winner)

    // Pick remaining scope -> starts unmuted
    const remaining = loadGroupConfig(g.configFile).setup![0]!
    const remRoster = await g.api(`gateway/roster?chat=${remaining.chat}&group=${intHandle}`)
    const remAgent = remRoster.json.people.find((p: { bot: boolean }) => !p.bot).handle
    const done = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: remaining.chat,
        expectedRevision: groupRevision(remaining),
        group: intHandle,
        members: [{ handle: remAgent, role: remaining.scope === 'internal' ? 'agent' : 'buyer', names: ['Nurul Aina'] }]
      })
    })
    expect(done.status).toBe(200)
    expect(g.state.muted(INT_GID)).toBe(false)
    expect(loadGroupConfig(g.configFile).setup).toBeUndefined()
  })
})

describe('child tokens, DASHBOARD_HOST and AGENT_HOSTNAME', () => {
  it('calls each child with its own token and refuses child tokens and foreign hosts on the dashboard', async () => {
    const g = await setupEnv({ childTokens: { external: CHILD_EXT, internal: CHILD_INT } })

    expect((await g.api('external/health')).status).toBe(200)
    expect((await g.api('internal/health')).status).toBe(200)
    expect(g.external.apiTokens).toEqual([CHILD_EXT])
    expect(g.internal.apiTokens).toEqual([CHILD_INT])
    expect(g.external.apiTokens).not.toContain(OWNER)
    expect(g.internal.apiTokens).not.toContain(OWNER)

    // Dashboard refuses child tokens
    expect((await g.api('gateway/groups', { token: CHILD_EXT })).status).toBe(401)
    expect((await g.api('gateway/groups', { token: CHILD_INT })).status).toBe(401)

    // Dashboard refuses foreign hosts and child service names
    for (const host of ['rebound.example:80', 'external:9890', 'internal:9890']) {
      const status = await new Promise((resolve) => {
        httpRequest(`${g.origin}/api/gateway/groups`, { headers: { 'x-tolongai-token': OWNER, host } }, (res) =>
          resolve(res.statusCode)
        ).end()
      })
      expect(status).toBe(403)
    }
  })

  it('accepts only external or internal for AGENT_HOSTNAME without widening Origin', () => {
    expect(hostAllowed('external:9890', undefined)).toBe(false)
    expect(hostAllowed('internal:9890', undefined)).toBe(false)
    expect(hostAllowed('external:9890', 'external')).toBe(true)
    expect(hostAllowed('internal:9890', 'external')).toBe(false)
    expect(hostAllowed('evil.example:9890', 'external')).toBe(false)
    expect(hostAllowed('internal:9890', 'internal')).toBe(true)
    expect(hostAllowed('external:9890', 'internal')).toBe(false)
    expect(hostAllowed('other:9890', 'other')).toBe(false)
    expect(hostAllowed('external:9890', '')).toBe(false)

    expect(originAllowed('http://external:9890', [], 'external:9890')).toBe(false)
    expect(originAllowed('http://internal:9890', [], 'internal:9890')).toBe(false)
    expect(originAllowed(undefined, [], 'external:9890')).toBe(true)
    expect(originAllowed('http://127.0.0.1:9890', [], '127.0.0.1:9890')).toBe(true)
  })
})

describe('sign-in link and POST /api/login', () => {
  it('prints a hashed one-use link via --login and guards against non-TTY', async () => {
    const g = await setupEnv()
    const refused = await runMain(['--login'], { GROUP_CONFIG: g.configFile })
    expect(refused.code).toBe(1)

    const ok = await runMain(['--login'], {
      GROUP_CONFIG: g.configFile,
      LOGIN_TO_PIPE: '1',
      PUBLIC_PORT: '19980'
    })
    expect(ok.code).toBe(0)
    const match = /^http:\/\/127\.0\.0\.1:19980\/#code=([0-9a-f]{64})\n$/.exec(ok.stdout)
    expect(match).not.toBeNull()
    const code = match![1]!
    expect(statSync(g.loginFile).mode & 0o777).toBe(0o600)
    const stored = readFileSync(g.loginFile, 'utf8')
    expect(stored).not.toContain(code)
    expect(JSON.parse(stored).hash).toBe(createHash('sha256').update(code).digest('hex'))
  })

  it('refuses wrong, used, expired, six-try, foreign-origin and concurrent login attempts', async () => {
    const g = await setupEnv()

    // Replaced code: earlier code stops working
    const oldCode = createLoginCode(g.loginFile)
    const code = createLoginCode(g.loginFile)
    expect((await g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: oldCode }) })).status).toBe(
      401
    )

    // Foreign host / origin / cross-site refused with 403
    expect(
      (
        await g.api('login', {
          method: 'POST',
          token: '',
          headers: { origin: 'https://evil.example' },
          body: JSON.stringify({ code })
        })
      ).status
    ).toBe(403)
    expect(
      (
        await g.api('login', {
          method: 'POST',
          token: '',
          headers: { 'sec-fetch-site': 'cross-site' },
          body: JSON.stringify({ code })
        })
      ).status
    ).toBe(403)

    // Two requests at once: exactly one succeeds, one gets 401 code_refused
    const codeRace = createLoginCode(g.loginFile)
    const [a, b] = await Promise.all([
      g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: codeRace }) }),
      g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: codeRace }) })
    ])
    expect([a.status, b.status].sort()).toEqual([200, 401])
    const good = a.status === 200 ? a : b
    expect(good.headers.get('cache-control')).toBe('no-store')
    expect(good.json).toEqual({ token: OWNER })
    expect(existsSync(g.loginFile)).toBe(false)

    // Used twice
    const reused = await g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: codeRace }) })
    expect([reused.status, reused.json]).toEqual([401, { error: 'code_refused' }])

    // Expired
    const lateCode = createLoginCode(g.loginFile, Date.now() - 11 * 60_000)
    const late = await g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: lateCode }) })
    expect([late.status, late.json]).toEqual([401, { error: 'code_refused' }])

    // Wrong 5 times, then right on the 6th try -> still refused
    const tryCode = createLoginCode(g.loginFile)
    for (let i = 0; i < 5; i++) {
      const wrong = await g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: 'f'.repeat(64) }) })
      expect([wrong.status, wrong.json]).toEqual([401, { error: 'code_refused' }])
    }
    expect(existsSync(g.loginFile)).toBe(false)
    const sixth = await g.api('login', { method: 'POST', token: '', body: JSON.stringify({ code: tryCode }) })
    expect([sixth.status, sixth.json]).toEqual([401, { error: 'code_refused' }])

    // A wrong try that meets a newer link leaves the newer one alone.
    createLoginCode(g.loginFile)
    const link = vi.spyOn(JSON, 'stringify').mockImplementationOnce((value: unknown) => {
      newer = createLoginCode(g.loginFile)
      return `${JSON.stringify(value)}`
    })
    let newer = ''
    expect(consumeLoginCode(g.loginFile, 'f'.repeat(64))).toBe(false)
    link.mockRestore()
    expect(consumeLoginCode(g.loginFile, newer)).toBe(true)

    // Direct helper check for exact boundary: unlink happens before returning true
    const boundary = createLoginCode(g.loginFile)
    expect(consumeLoginCode(g.loginFile, boundary)).toBe(true)
    expect(existsSync(g.loginFile)).toBe(false)
    expect(consumeLoginCode(g.loginFile, boundary)).toBe(false)

    // No code or token in logs
    const joined = g.logs.join('\n')
    for (const secret of [OWNER, oldCode, code, codeRace, lateCode, tryCode, boundary]) {
      expect(joined).not.toContain(secret)
    }
  })

  it('resets configured groups and reports scopes in setup without a group', async () => {
    const g = await setupEnv({ partial: true })
    await g.gateway.stop()
    const res = await runMain(['--reset'], { GROUP_CONFIG: g.configFile })
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('cleared: external')
    expect(res.stdout).toContain('no group: internal')
    expect(g.external.state.forgets).toBe(1)
    expect(g.internal.state.forgets).toBe(0)
  })
})

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'
import { REPLIES } from '../../src/group/commands.js'
import { groupRevision, loadGroupConfig } from '../../src/group/config.js'
import { createDashboard } from '../../src/group/dashboard.js'
import { createGroupGateway } from '../../src/group/gateway.js'
import { resetGroups } from '../../src/group/reset.js'
import { createGroupState } from '../../src/group/state.js'
import { createLogger } from '../../src/records/logger.js'
import { tmpDir } from '../support/tmp.js'

/** Holds the gateway's look at a file's size, so that a change can come in between. */
const sizes = vi.hoisted(() => ({ held: undefined as Promise<void> | undefined, asked: 0 }))
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  return {
    ...real,
    stat: async (path: string) => {
      sizes.asked++
      await sizes.held
      return real.stat(path)
    }
  }
})

const TOKEN = 'a'.repeat(64)
const BOT = '123456789'
const BOT_ID = `${BOT}@s.whatsapp.net`
const EXT = '1234567890123456@g.us'
const INT = '12345678901234567@g.us'
const OTHER = '123456789012345678@g.us'
const BUYER = '1234567890@s.whatsapp.net'
const BUYER_LID = '000000000000@lid'
const AGENT = '12345678901@s.whatsapp.net'
const BANKER = '123456789012@s.whatsapp.net'
const NEW_PERSON = '1234567890123@s.whatsapp.net'
const NEW_PERSON_LID = '0000000000000@lid'
const EXTRA = '12345678901234@s.whatsapp.net'

const closers: (() => Promise<unknown> | unknown)[] = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

type Handler = (
  req: IncomingMessage,
  body: Buffer
) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>

async function serve(handler: Handler): Promise<string> {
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

interface StubGroup {
  id: string
  name: string
  people: { ids: string[]; bot: boolean }[]
}

async function setup(options: { oldBridge?: boolean; rawYaml?: boolean; startGateway?: boolean } = {}) {
  const dir = tmpDir()
  const media = join(dir, 'media')
  mkdirSync(media, { recursive: true })
  const queue: Record<string, unknown>[] = []
  const sent: { chatId: string; message: string }[] = []
  const bridgeGroups: StubGroup[] = [
    {
      id: EXT,
      name: 'Buyers Group',
      people: [
        { ids: [BUYER, BUYER_LID], bot: false },
        { ids: [AGENT], bot: false },
        { ids: [BOT_ID], bot: true }
      ]
    },
    {
      id: INT,
      name: 'Staff Group',
      people: [
        { ids: [AGENT], bot: false },
        { ids: [BOT_ID], bot: true }
      ]
    },
    {
      id: OTHER,
      name: 'Next Group',
      people: [
        { ids: [NEW_PERSON, NEW_PERSON_LID], bot: false },
        { ids: [EXTRA], bot: false },
        { ids: [BOT_ID], bot: true }
      ]
    }
  ]

  const bridge = await serve((req, body) => {
    if (req.url === '/messages') return { body: queue.splice(0) }
    if (req.url === '/health') return { body: { status: 'connected' } }
    if (req.url === '/link') return { body: { state: 'connected', since: '2030-01-01T00:00:00.000Z' } }
    if (req.url === '/link/start' || req.url === '/link/stop') {
      return {
        body: { state: req.url.endsWith('stop') ? 'stopped' : 'disconnected', since: '2030-01-01T00:00:00.000Z' }
      }
    }
    if (req.url === '/groups') {
      if (options.oldBridge) return { status: 404, body: { error: 'not_found' } }
      return { body: { groups: bridgeGroups } }
    }
    if (req.url?.startsWith('/chat/')) {
      const chatId = decodeURIComponent(req.url.slice('/chat/'.length))
      const g = bridgeGroups.find((item) => item.id === chatId)
      return { body: { participants: g ? g.people.flatMap((p) => p.ids[0]!) : [] } }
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
        reply: 'Got your Payslip. Still needed: Tax Form.',
        facts: { filed: ['Payslip'], alreadyOnFile: [], held: 0, refused: 0, needed: ['Tax Form'] }
      }
    }
  })

  const makeChild = async () => {
    const turns: string[] = []
    const state = {
      reply: 'Noted.' as string,
      forgetStatus: 200,
      forgets: 0,
      delay: 0,
      onTurn: undefined as (() => void) | undefined,
      onForget: undefined as (() => void) | undefined
    }
    const url = await serve(async (req, body) => {
      if (req.url === '/v1/agent/forget') {
        state.forgets++
        state.onForget?.()
        return { status: state.forgetStatus, body: {} }
      }
      const turn = JSON.parse(body.toString()) as { messages: { content: string }[] }
      turns.push(turn.messages[0]?.content ?? '')
      state.onTurn?.()
      if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay))
      return { body: { choices: [{ message: { content: state.reply } }] } }
    })
    return { url, turns, state }
  }
  const external = await makeChild()
  const internal = await makeChild()

  const configFile = join(dir, 'group.yml')
  const stateFile = join(dir, 'state.json')
  const allowedFile = join(dir, 'allowed-senders.json')
  const rawConfig = {
    bridge,
    mortar: `${mortar}/api/intake/whatsapp`,
    mediaDirs: [media],
    stateFile,
    groups: [
      {
        id: EXT,
        scope: 'external' as const,
        bookingId: 'BK-9009',
        chat: 'external',
        child: external.url,
        childApi: external.url,
        members: [
          { role: 'buyer' as const, ids: [BUYER, BUYER_LID], names: ['Gin Tan Jia Yi'], address: 'Gin' },
          { role: 'agent' as const, ids: [AGENT], names: ['Nurul Aina'], address: 'Aina' }
        ]
      },
      {
        id: INT,
        scope: 'internal' as const,
        profileId: 'sales-nurul-aina',
        chat: 'internal',
        child: internal.url,
        childApi: internal.url,
        members: [{ role: 'agent' as const, ids: [AGENT], names: ['Nurul Aina'], address: 'Aina' }]
      }
    ]
  }
  writeFileSync(configFile, options.rawYaml ? stringify(rawConfig) : stringify(rawConfig), { mode: 0o600 })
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
    timing: { pollMs: 10, quietMs: 150, maxWaitMs: 2_000, childMs: 800, retryMs: [10] }
  })
  if (options.startGateway !== false) {
    gateway.start()
    closers.push(() => gateway.stop())
  }
  const server = createDashboard({
    config,
    state,
    clear: gateway.clear,
    strangers: gateway.strangers,
    applyMembers: gateway.applyMembers,
    switchGroup: gateway.switchGroup,
    logger,
    ownerToken: TOKEN,
    siteDir: dir
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const api = async (path: string, init: RequestInit & { token?: string; rawBody?: string } = {}) => {
    const res = await fetch(`${origin}/api/${path}`, {
      ...init,
      headers: {
        'x-tolongai-token': init.token ?? TOKEN,
        ...(init.body || init.rawBody ? { 'content-type': 'application/json' } : {}),
        ...(init.headers as Record<string, string>)
      },
      ...(init.rawBody ? { body: init.rawBody } : {})
    })
    const text = await res.text()
    return {
      status: res.status,
      headers: res.headers,
      text,
      json: text ? (JSON.parse(text) as Record<string, unknown>) : {}
    }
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
      mentionedIds: [`${BOT}@s.whatsapp.net`],
      quotedParticipant: null,
      botIds: [`${BOT}@s.whatsapp.net`],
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
  const settle = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms))

  return {
    dir,
    media,
    configFile,
    stateFile,
    allowedFile,
    config,
    state,
    gateway,
    queue,
    sent,
    intake,
    external,
    internal,
    bridgeGroups,
    logs,
    api,
    say,
    file,
    settle
  }
}

describe('fixed member keys and backward compatibility', () => {
  it('assigns <role>-<position> when keys are absent and preserves explicit keys', () => {
    const dir = tmpDir()
    const file = join(dir, 'group.yml')
    const cfg = {
      bridge: 'http://127.0.0.1:3010',
      mortar: 'https://mortar.example/api/intake/whatsapp',
      mediaDirs: [dir],
      stateFile: join(dir, 'state.json'),
      groups: [
        {
          id: EXT,
          scope: 'external',
          bookingId: 'BK-9009',
          chat: 'external',
          child: 'http://127.0.0.1:9981',
          childApi: 'http://127.0.0.1:9991',
          members: [
            { role: 'buyer', ids: [BUYER], names: ['Gin Tan'] },
            { role: 'agent', ids: [AGENT], names: ['Nurul Aina'] },
            { key: 'banker-9', role: 'banker', ids: [BANKER], names: ['Ben Lim'] }
          ]
        }
      ]
    }
    writeFileSync(file, stringify(cfg))
    const loaded = loadGroupConfig(file)
    expect(loaded.groups[0]?.members.map((m) => m.key)).toEqual(['buyer-1', 'agent-2', 'banker-9'])

    // Duplicate implicit/explicit key is rejected
    cfg.groups[0]!.members[2]!.key = 'buyer-1'
    writeFileSync(file, stringify(cfg))
    expect(() => loadGroupConfig(file)).toThrow(/two members share a key/)
  })

  it('keeps keys across remove, add, role change and restart, and never reuses member-<n>', async () => {
    const g = await setup()
    // Add NEW_PERSON to external group
    const extGroup = g.bridgeGroups[0]!
    extGroup.people.push({ ids: [NEW_PERSON, NEW_PERSON_LID], bot: false })
    const r1 = await g.api('gateway/roster?chat=external')
    const rev1 = r1.json['revision'] as string
    const people1 = r1.json['people'] as { handle: string; lastFour: string }[]
    const newHandle = people1.find((p) => p.lastFour.endsWith('0123'))!.handle

    const saved1 = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: rev1,
        members: [
          { key: 'agent-2', role: 'banker', names: ['Nurul Aina'], address: 'Aina' },
          { handle: newHandle, role: 'buyer', names: ['Sam Lee'], address: 'Sam' }
        ]
      })
    })
    expect(saved1.status).toBe(200)
    expect(saved1.json).toMatchObject({ added: 1, removed: 1, changed: 1 })
    expect(statSync(g.configFile).mode & 0o777).toBe(0o600)
    expect(statSync(g.allowedFile).mode & 0o777).toBe(0o600)

    const reloaded1 = loadGroupConfig(g.configFile)
    expect(reloaded1.groups[0]?.members.map((m) => ({ key: m.key, role: m.role }))).toEqual([
      { key: 'agent-2', role: 'banker' },
      { key: 'member-1', role: 'buyer' }
    ])
    expect(reloaded1.groups[0]?.nextMember).toBe(2)

    // Remove member-1, restart (reload from disk), then add EXTRA -> must get member-2
    const saved2 = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: saved1.json['revision'],
        members: [{ key: 'agent-2', role: 'banker', names: ['Nurul Aina'], address: 'Aina' }]
      })
    })
    expect(saved2.status).toBe(200)
    const reloaded2 = loadGroupConfig(g.configFile)
    expect(reloaded2.groups[0]?.nextMember).toBe(2)
    expect(reloaded2.groups[0]?.members.map((m) => m.key)).toEqual(['agent-2'])

    // Add EXTRA after reloading config state
    extGroup.people.push({ ids: [EXTRA], bot: false })
    const r3 = await g.api('gateway/roster?chat=external')
    const extraHandle = (r3.json['people'] as { handle: string; lastFour: string }[]).find((p) =>
      p.lastFour.endsWith('1234')
    )!.handle
    const saved3 = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: groupRevision(reloaded2.groups[0]!),
        members: [
          { key: 'agent-2', role: 'banker', names: ['Nurul Aina'], address: 'Aina' },
          { handle: extraHandle, role: 'solicitor', names: ['Priya Devi'] }
        ]
      })
    })
    expect(saved3.status).toBe(200)
    expect(loadGroupConfig(g.configFile).groups[0]?.members.map((m) => m.key)).toEqual(['agent-2', 'member-2'])
  })
})

describe('former masking and clearing', () => {
  it('masks removed and renamed names (including address) until /forget confirm, dashboard Forget or --reset', async () => {
    const g = await setup()
    const r = await g.api('gateway/roster?chat=external')
    const saved = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['zenvra qorix'], address: 'kexlor' }]
      })
    })
    expect(saved.status).toBe(200)
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toEqual(['Gin Tan Jia Yi', 'Gin', 'Nurul Aina', 'Aina'])
    // Match the bridge group to the saved members so post() posts command replies.
    g.bridgeGroups[0]!.people = g.bridgeGroups[0]!.people.filter((p) => !p.ids.includes(BUYER))

    // Someone else types the removed person's name and renamed person's old name & address -> masked!
    g.say(EXT, AGENT, 'Gin Tan Jia Yi and Gin asked about Nurul Aina and Aina')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(1))
    const turn = g.external.turns[0]!
    expect(turn).not.toContain('Gin')
    expect(turn).not.toContain('Nurul Aina')
    expect(turn).not.toContain('Aina')
    expect(turn).toContain('sender=agent-2')

    // Lowercase rare names not in given-names.ts prove `former` itself masks them after rename.
    const rRename = await g.api('gateway/roster?chat=external')
    await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: rRename.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['other'], address: 'other' }]
      })
    })
    g.say(EXT, AGENT, 'tell zenvra qorix and kexlor about it')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(2))
    expect(g.external.turns[1]).not.toContain('zenvra')
    expect(g.external.turns[1]).not.toContain('qorix')
    expect(g.external.turns[1]).not.toContain('kexlor')

    // /forget confirm clears child first, then tokens, then former
    g.say(EXT, AGENT, '/forget')
    await vi.waitFor(() => expect(g.sent.at(-1)?.message).toBe(REPLIES.forgetAsk))
    g.say(EXT, AGENT, '/forget confirm')
    await vi.waitFor(() => expect(g.sent.at(-1)?.message).toBe(REPLIES.forgetDone))
    expect(g.external.state.forgets).toBe(1)
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBeUndefined()
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toBeUndefined()

    // Dashboard Forget also clears former
    const r2 = await g.api('gateway/roster?chat=external')
    await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r2.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['Aina Final'], address: 'Aini' }]
      })
    })
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toEqual(['other'])
    expect((await g.api('gateway/forget', { method: 'POST', body: JSON.stringify({ chat: 'external' }) })).status).toBe(
      200
    )
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toBeUndefined()

    // --reset also clears former
    const r3 = await g.api('gateway/roster?chat=external')
    await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r3.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['Aina Next'], address: 'Nini' }]
      })
    })
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toEqual(['Aina Final', 'Aini'])
    const failed = await resetGroups(g.config, g.state, g.configFile)
    expect(failed).toEqual([])
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toBeUndefined()
  })
})

describe('dashboard reads and old bridge', () => {
  it('returns found and roster with handles, lastFour, WhatsApp names, bot, memberKey and exact', async () => {
    const g = await setup()
    // Stranger writes so gateway learns their display name
    g.queue.push({
      unknown: true,
      chatId: OTHER,
      senderId: NEW_PERSON_LID,
      senderName: 'New Guy',
      ids: [NEW_PERSON_LID, NEW_PERSON]
    })
    // Push one for EXT too
    g.bridgeGroups[0]!.people.push({ ids: [BANKER], bot: false })
    g.queue.push({
      unknown: true,
      chatId: EXT,
      senderId: BANKER,
      senderName: 'Bank Officer',
      ids: [BANKER]
    })
    await vi.waitFor(() => expect(g.gateway.strangers(EXT)).toHaveLength(1))

    // Auth and origin guards
    expect((await g.api('gateway/found', { token: '' })).status).toBe(401)
    expect((await g.api('gateway/found', { headers: { origin: 'https://evil.example' } })).status).toBe(403)
    expect((await g.api('gateway/roster?chat=external', { token: 'b'.repeat(64) })).status).toBe(401)

    const found = await g.api('gateway/found')
    expect(found.status).toBe(200)
    expect(found.headers.get('cache-control')).toBe('no-store')
    expect(found.text).not.toContain('@')
    for (const id of [EXT, INT, OTHER, BUYER, AGENT, BANKER, NEW_PERSON])
      expect(found.text).not.toContain(id.split('@')[0]!)
    const foundGroups = found.json['groups'] as { handle: string; name: string; people: number; scope: string | null }[]
    expect(foundGroups.map(({ name, people, scope }) => ({ name, people, scope }))).toEqual([
      { name: 'Buyers Group', people: 4, scope: 'external' },
      { name: 'Staff Group', people: 2, scope: 'internal' },
      { name: 'Next Group', people: 3, scope: null }
    ])

    const roster = await g.api('gateway/roster?chat=external')
    expect(roster.status).toBe(200)
    expect(roster.headers.get('cache-control')).toBe('no-store')
    expect(roster.text).not.toContain('@')
    for (const id of [EXT, INT, OTHER, BUYER, AGENT, BANKER, NEW_PERSON])
      expect(roster.text).not.toContain(id.split('@')[0]!)
    expect(roster.json['exact']).toBe(false)
    const people = roster.json['people'] as {
      lastFour: string
      name: string | null
      bot: boolean
      memberKey: string | null
    }[]
    for (const p of people) expect(p.lastFour).not.toMatch(/\d{5,}/)
    expect(people.find((p) => p.lastFour.endsWith('9012'))).toMatchObject({
      name: 'Bank Officer',
      bot: false,
      memberKey: null
    })
    expect(people.find((p) => p.bot)).toMatchObject({ bot: true, memberKey: null })
    expect(people.find((p) => p.lastFour.endsWith('7890'))).toMatchObject({ memberKey: 'buyer-1' })

    // Removing the extra stranger makes exact true
    g.bridgeGroups[0]!.people.pop()
    expect((await g.api('gateway/roster?chat=external')).json['exact']).toBe(true)

    // Viewing another group by handle
    const otherHandle = foundGroups.find((item) => item.name === 'Next Group')!.handle
    const otherRoster = await g.api(`gateway/roster?chat=external&group=${otherHandle}`)
    expect(otherRoster.status).toBe(200)
    expect((otherRoster.json['group'] as { name: string }).name).toBe('Next Group')
    expect(otherRoster.json['exact']).toBe(false)
    expect((await g.api(`gateway/roster?chat=external&group=${'0'.repeat(32)}`)).status).toBe(404)
  })

  it('answers unsupported on the old bridge and changes nothing', async () => {
    const g = await setup({ oldBridge: true })
    const rev = groupRevision(g.config.groups[0]!)
    expect((await g.api('gateway/found')).json).toEqual({ state: 'unsupported' })
    expect((await g.api('gateway/roster?chat=external')).json).toEqual({ state: 'unsupported' })
    expect(
      (
        await g.api('gateway/members', {
          method: 'PUT',
          body: JSON.stringify({
            chat: 'external',
            expectedRevision: rev,
            members: [{ key: 'buyer-1', role: 'buyer', names: ['Changed'] }]
          })
        })
      ).json
    ).toEqual({ state: 'unsupported' })
    expect(
      (
        await g.api('gateway/group', {
          method: 'PUT',
          body: JSON.stringify({
            chat: 'external',
            expectedRevision: rev,
            group: '0'.repeat(32),
            members: [{ key: 'buyer-1', role: 'buyer', names: ['Changed'] }]
          })
        })
      ).json
    ).toEqual({ state: 'unsupported' })
    expect(g.config.groups[0]?.members[0]?.names).toEqual(['Gin Tan Jia Yi'])
  })
})

describe('PUT /api/gateway/members validation, races and rollback', () => {
  it('blocks a removed member on the next message and lets a dual-id person speak under both ids', async () => {
    const g = await setup()
    // Buyer heard under both phone and lid ids
    g.say(EXT, BUYER, 'from phone')
    g.say(EXT, BUYER_LID, 'from lid')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(2))
    expect(g.external.turns[0]).toContain('sender=buyer-1')
    expect(g.external.turns[1]).toContain('sender=buyer-1')

    // Remove buyer
    const r = await g.api('gateway/roster?chat=external')
    const saved = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['Nurul Aina'], address: 'Aina' }]
      })
    })
    expect(saved.status).toBe(200)
    // Next message from removed buyer (under phone or lid) is dropped
    g.say(EXT, BUYER, 'after removal phone')
    g.say(EXT, BUYER_LID, 'after removal lid')
    await g.settle(200)
    expect(g.external.turns).toHaveLength(2)
    expect(g.intake).toHaveLength(2)
  })

  it('rejects bad rows, reserved keys, unknown fields, stale revisions and concurrent writes', async () => {
    const g = await setup()
    const r = await g.api('gateway/roster?chat=external')
    const rev = r.json['revision'] as string
    const people = r.json['people'] as { handle: string; bot: boolean; memberKey: string | null }[]
    const botHandle = people.find((p) => p.bot)!.handle
    const buyerHandle = people.find((p) => p.memberKey === 'buyer-1')!.handle

    const put = (body: unknown) => g.api('gateway/members', { method: 'PUT', body: JSON.stringify(body) })
    // __proto__
    expect(
      (
        await g.api('gateway/members', {
          method: 'PUT',
          rawBody: `{"chat":"external","expectedRevision":"${rev}","members":[{"key":"buyer-1","role":"buyer","names":["Gin"]}],"__proto__":{"a":1}}`
        })
      ).status
    ).toBe(400)
    // unknown field
    expect(
      (
        await put({
          chat: 'external',
          expectedRevision: rev,
          extra: 1,
          members: [{ key: 'buyer-1', role: 'buyer', names: ['Gin'] }]
        })
      ).status
    ).toBe(400)
    // both key and handle
    expect(
      (
        await put({
          chat: 'external',
          expectedRevision: rev,
          members: [{ key: 'buyer-1', handle: buyerHandle, role: 'buyer', names: ['Gin'] }]
        })
      ).status
    ).toBe(400)
    // neither key nor handle
    expect(
      (await put({ chat: 'external', expectedRevision: rev, members: [{ role: 'buyer', names: ['Gin'] }] })).status
    ).toBe(400)
    // empty names
    expect(
      (await put({ chat: 'external', expectedRevision: rev, members: [{ key: 'buyer-1', role: 'buyer', names: [] }] }))
        .status
    ).toBe(400)
    // bot handle
    expect(
      (
        await put({
          chat: 'external',
          expectedRevision: rev,
          members: [{ handle: botHandle, role: 'buyer', names: ['Bot'] }]
        })
      ).status
    ).toBe(400)
    // duplicate person (key and handle)
    expect(
      (
        await put({
          chat: 'external',
          expectedRevision: rev,
          members: [
            { key: 'buyer-1', role: 'buyer', names: ['Gin'] },
            { handle: buyerHandle, role: 'banker', names: ['Gin Two'] }
          ]
        })
      ).status
    ).toBe(400)
    // buyer in internal scope
    const ri = await g.api('gateway/roster?chat=internal')
    expect(
      (
        await put({
          chat: 'internal',
          expectedRevision: ri.json['revision'],
          members: [{ key: 'agent-1', role: 'buyer', names: ['Aina'] }]
        })
      ).status
    ).toBe(400)

    // Two writes at once: exactly one succeeds, the other gets 409 stale_revision
    const w1 = put({
      chat: 'external',
      expectedRevision: rev,
      members: [{ key: 'buyer-1', role: 'buyer', names: ['First'] }]
    })
    const w2 = put({
      chat: 'external',
      expectedRevision: rev,
      members: [{ key: 'buyer-1', role: 'buyer', names: ['Second'] }]
    })
    const statuses = [(await w1).status, (await w2).status].sort()
    expect(statuses).toEqual([200, 409])
    expect(
      (
        await put({
          chat: 'external',
          expectedRevision: rev,
          members: [{ key: 'buyer-1', role: 'buyer', names: ['Stale'] }]
        })
      ).json
    ).toEqual({
      error: 'stale_revision'
    })
  })

  it('flushes a waiting file batch and waits for a running turn before saving', async () => {
    const g = await setup()
    const r = await g.api('gateway/roster?chat=external')
    // Start a slow turn
    g.external.state.delay = 250
    let turnStarted = false
    g.external.state.onTurn = () => {
      turnStarted = true
    }
    g.say(EXT, BUYER, 'running turn')
    await vi.waitFor(() => expect(turnStarted).toBe(true))
    // Also queue a waiting file batch
    const pdf = g.file(EXT, BUYER, 'payslip.pdf')
    await g.settle(30)
    // Change removes buyer while turn runs and file waits
    const savePromise = g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r.json['revision'],
        members: [{ key: 'agent-2', role: 'agent', names: ['Nurul Aina'] }]
      })
    })
    const saved = await savePromise
    expect(saved.status).toBe(200)
    // The waiting file batch was flushed and sent to Mortar before the save took effect
    expect(g.intake).toHaveLength(2)
    expect(existsSync(pdf)).toBe(false)
    // Next message from buyer is ignored
    g.say(EXT, BUYER, 'after change')
    await g.settle(150)
    expect(g.intake).toHaveLength(2)
  })

  it('rolls back allowed senders and keeps memory unchanged when writing allowed or config fails', async () => {
    const g = await setup()
    const beforeAllowed = readFileSync(g.allowedFile, 'utf8')
    const beforeConfig = readFileSync(g.configFile, 'utf8')
    const rev = (await g.api('gateway/roster?chat=external')).json['revision']

    // 1. Fail allowed file write
    mkdirSync(`${g.allowedFile}.next`)
    const fail1 = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: rev,
        members: [{ key: 'agent-2', role: 'agent', names: ['Nurul Aina'] }]
      })
    })
    expect([fail1.status, fail1.json]).toEqual([502, { error: 'not_saved' }])
    expect(readFileSync(g.allowedFile, 'utf8')).toBe(beforeAllowed)
    expect(readFileSync(g.configFile, 'utf8')).toBe(beforeConfig)
    expect(g.config.groups[0]?.members).toHaveLength(2)

    // Remove blocker and block config file write instead
    await import('node:fs/promises').then((fs) => fs.rmdir(`${g.allowedFile}.next`))
    mkdirSync(`${g.configFile}.next`)
    const fail2 = await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: rev,
        members: [{ key: 'agent-2', role: 'agent', names: ['Nurul Aina'] }]
      })
    })
    expect([fail2.status, fail2.json]).toEqual([502, { error: 'not_saved' }])
    expect(readFileSync(g.allowedFile, 'utf8')).toBe(beforeAllowed)
    expect(readFileSync(g.configFile, 'utf8')).toBe(beforeConfig)
    expect(g.config.groups[0]?.members).toHaveLength(2)

    // Next message from buyer still works
    g.say(EXT, BUYER, 'still allowed')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(1))
  })
})

describe('PUT /api/gateway/group', () => {
  it('refuses group_in_use and wrong role, restores mute if clear fails, and switches cleanly', async () => {
    const g = await setup()
    // Seed a token and a command switch and a former name on external
    g.state.forModel(EXT, 'Puan Salmah asked', [])
    g.state.setEnabled(EXT, 'help', false)
    const r0 = await g.api('gateway/roster?chat=external')
    await g.api('gateway/members', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: r0.json['revision'],
        members: [
          { key: 'buyer-1', role: 'buyer', names: ['Gin Tan'], address: 'Gina' },
          { key: 'agent-2', role: 'agent', names: ['Nurul Aina'], address: 'Aina' }
        ]
      })
    })
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBe('Salmah')
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toContain('Gin Tan Jia Yi')

    const found = (await g.api('gateway/found')).json['groups'] as { handle: string; name: string }[]
    const extHandle = found.find((item) => item.name === 'Buyers Group')!.handle
    const otherHandle = found.find((item) => item.name === 'Next Group')!.handle
    const intRoster = await g.api(`gateway/roster?chat=internal&group=${extHandle}`)
    const extRev = (await g.api('gateway/roster?chat=external')).json['revision'] as string

    // Refuse buyer's group for staff scope
    const inUse = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'internal',
        expectedRevision: intRoster.json['revision'],
        group: extHandle,
        members: [{ key: 'agent-1', role: 'agent', names: ['Aina'] }]
      })
    })
    expect([inUse.status, inUse.json]).toEqual([409, { error: 'group_in_use' }])

    // Refuse wrong role for internal scope
    const badRole = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'internal',
        expectedRevision: intRoster.json['revision'],
        group: otherHandle,
        members: [{ key: 'agent-1', role: 'buyer', names: ['Aina'] }]
      })
    })
    expect([badRole.status, badRole.json]).toEqual([400, { error: 'role_not_allowed' }])

    // Waiting file in old group
    const waitingPdf = g.file(EXT, BUYER, 'waiting.pdf')
    await g.settle(30)
    const otherRoster = await g.api(`gateway/roster?chat=external&group=${otherHandle}`)
    const newPersonHandle = (otherRoster.json['people'] as { handle: string; lastFour: string }[]).find((p) =>
      p.lastFour.endsWith('0123')
    )!.handle

    // Clearing fails -> mute restored, nothing else changes
    g.external.state.forgetStatus = 500
    const failedClear = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: extRev,
        group: otherHandle,
        members: [{ handle: newPersonHandle, role: 'buyer', names: ['New Buyer'], address: 'NB' }]
      })
    })
    expect([failedClear.status, failedClear.json]).toEqual([502, { error: 'not_cleared' }])
    expect(g.state.muted(EXT)).toBe(false)
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBe('Salmah')
    expect(g.config.groups[0]?.id).toBe(EXT)
    expect(existsSync(waitingPdf)).toBe(true)

    // Clearing succeeds -> old batch dropped (file removed), tokens and former cleared, new group muted with command switch kept
    g.external.state.forgetStatus = 200
    const switched = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: extRev,
        group: otherHandle,
        members: [{ handle: newPersonHandle, role: 'buyer', names: ['New Buyer'], address: 'NB' }]
      })
    })
    expect(switched.status).toBe(200)
    expect(existsSync(waitingPdf)).toBe(false)
    expect(g.config.groups[0]?.id).toBe(OTHER)
    expect(loadGroupConfig(g.configFile).groups[0]?.id).toBe(OTHER)
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toBeUndefined()
    expect(g.state.muted(OTHER)).toBe(true)
    expect(g.state.enabled(OTHER, 'help')).toBe(false)
    // Old [NAME_1] must NOT resolve in the new group
    expect(g.state.restoreNames(OTHER, '[NAME_1]')).toBeUndefined()
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBeUndefined()

    // The same press again, with the new revision: nothing is cleared or dropped a second time.
    const again = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: switched.json['revision'],
        group: otherHandle,
        members: [{ handle: newPersonHandle, role: 'buyer', names: ['New Buyer'], address: 'NB' }]
      })
    })
    expect([again.status, again.json]).toEqual([409, { error: 'same_group' }])
    expect(g.state.muted(OTHER)).toBe(true)
    expect(g.state.enabled(OTHER, 'help')).toBe(false)

    // Old group is ignored; new group is heard after unmute
    g.say(EXT, BUYER, 'old group message')
    await g.settle(100)
    expect(g.external.turns).toHaveLength(0)

    g.state.setMuted(OTHER, false)
    g.say(OTHER, NEW_PERSON_LID, 'hello from new group')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(1))
    expect(g.external.turns[0]).toContain('sender=member-1')

    // Verify no secret leaked into logs
    const joined = g.logs.join('\n')
    for (const secret of [
      EXT,
      INT,
      OTHER,
      BUYER,
      AGENT,
      NEW_PERSON,
      'Gin Tan',
      'New Buyer',
      otherHandle,
      extHandle,
      newPersonHandle
    ]) {
      expect(joined).not.toContain(secret)
    }
    // Audit events recorded
    expect(joined).toContain('gateway.members')
    expect(joined).toContain('gateway.group')
  })

  it('logs Phone start and stop and gateway writes without ids, names or handles', async () => {
    const g = await setup()
    await g.api('phone/start', { method: 'POST', body: JSON.stringify({ since: '2030-01-01T00:00:00.000Z' }) })
    await g.api('phone/stop', { method: 'POST', body: JSON.stringify({}) })
    await g.api('gateway/mute', { method: 'POST', body: JSON.stringify({ chat: 'external', on: true }) })
    await g.api('gateway/command', {
      method: 'POST',
      body: JSON.stringify({ chat: 'external', command: 'help', on: false })
    })
    const joined = g.logs.join('\n')
    expect(joined).toContain('gateway.phone_start')
    expect(joined).toContain('gateway.phone_stop')
    expect(joined).toContain('gateway.mute')
    expect(joined).toContain('gateway.command')
    expect(joined).not.toContain('@')
    expect(joined).not.toMatch(/\d{9}/)
  })

  it('cuts a number out of a group title, and offers none as a name', async () => {
    const g = await setup()
    g.bridgeGroups[0]!.name = 'BK-9009 +00 00-000 0000 on 28-12-2026'
    g.bridgeGroups[0]!.people.push({ ids: [BANKER], bot: false })
    g.queue.push({ unknown: true, chatId: EXT, senderId: BANKER, senderName: '~ 0000 000 0000', ids: [BANKER] })
    await vi.waitFor(() => expect(g.gateway.strangers(EXT)).toHaveLength(1))
    g.bridgeGroups[1]!.name = '0000/000+0000 – 0'
    const { json } = await g.api('gateway/roster?chat=external')
    expect(json['group']).toMatchObject({ name: 'BK-9009 …0000 on 28-12-2026' })
    expect(
      (json['people'] as { memberKey: string | null; name: string | null; bot: boolean }[]).filter((p) => p.name)
    ).toEqual([])
    const found = (await g.api('gateway/found')).json['groups'] as { name: string }[]
    expect(found.slice(0, 2).map((group) => group.name)).toEqual(['BK-9009 …0000 on 28-12-2026', '…0000'])
  })

  it('uses distinct per-process handles and keeps group unchanged when switch save fails', async () => {
    const g = await setup()
    const otherDashboard = createDashboard({
      config: g.config,
      state: g.state,
      clear: g.gateway.clear,
      ownerToken: TOKEN,
      siteDir: g.dir
    })
    await new Promise<void>((resolve) => otherDashboard.listen(0, '127.0.0.1', resolve))
    closers.push(() => {
      otherDashboard.closeAllConnections()
      otherDashboard.close()
    })
    const otherOrigin = `http://127.0.0.1:${(otherDashboard.address() as AddressInfo).port}`
    const h1 = ((await g.api('gateway/found')).json['groups'] as { handle: string }[])[0]!.handle
    const h2 = (
      (await (await fetch(`${otherOrigin}/api/gateway/found`, { headers: { 'x-tolongai-token': TOKEN } })).json()) as {
        groups: { handle: string }[]
      }
    ).groups[0]!.handle
    expect(h1).not.toBe(h2)

    const found = (await g.api('gateway/found')).json['groups'] as { handle: string; name: string }[]
    const otherHandle = found.find((item) => item.name === 'Next Group')!.handle
    const otherRoster = await g.api(`gateway/roster?chat=external&group=${otherHandle}`)
    const newPersonHandle = (otherRoster.json['people'] as { handle: string; lastFour: string }[]).find((p) =>
      p.lastFour.endsWith('0123')
    )!.handle
    const rev = otherRoster.json['revision'] as string
    const beforeAllowed = readFileSync(g.allowedFile, 'utf8')
    const beforeConfig = readFileSync(g.configFile, 'utf8')

    mkdirSync(`${g.configFile}.next`)
    const failed = await g.api('gateway/group', {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: rev,
        group: otherHandle,
        members: [{ handle: newPersonHandle, role: 'buyer', names: ['New Buyer'] }]
      })
    })
    expect([failed.status, failed.json]).toEqual([502, { error: 'not_saved' }])
    expect(g.config.groups[0]?.id).toBe(EXT)
    expect(readFileSync(g.allowedFile, 'utf8')).toBe(beforeAllowed)
    expect(readFileSync(g.configFile, 'utf8')).toBe(beforeConfig)
    expect(g.state.muted(EXT)).toBe(true)
  })

  it('answers when the state cannot be written during a switch, and takes the next change', async () => {
    const g = await setup()
    const found = (await g.api('gateway/found')).json['groups'] as { handle: string; name: string }[]
    const group = found.find((item) => item.name === 'Next Group')!.handle
    const roster = (await g.api(`gateway/roster?chat=external&group=${group}`)).json
    const people = roster['people'] as { handle: string; bot: boolean }[]
    const put = (path: string, extra: object, members: object[]) =>
      g.api(`gateway/${path}`, {
        method: 'PUT',
        body: JSON.stringify({
          chat: 'external',
          expectedRevision: groupRevision(g.config.groups[0]!),
          ...extra,
          members
        })
      })
    mkdirSync(`${g.stateFile}.next`)
    const row = { handle: people.find((person) => !person.bot)!.handle, role: 'buyer', names: ['New Buyer'] }
    const failed = await put('group', { group }, [row])
    expect([failed.status, failed.json]).toEqual([502, { error: 'not_saved' }])
    expect(g.config.groups[0]?.id).toBe(EXT)
    // Nothing was cleared, so the bot answers on.
    expect(g.external.state.forgets).toBe(0)
    expect(g.state.muted(EXT)).toBe(false)
    const kept = [{ key: 'buyer-1', role: 'buyer', names: ['Gin Tan Jia Yi'] }]
    expect((await put('members', {}, kept)).status).toBe(200)
  })
})

describe('a change while something else happens', () => {
  type Row = Record<string, unknown>
  const put = (g: Awaited<ReturnType<typeof setup>>, path: string, members: Row[], extra: Row = {}) =>
    g.api(`gateway/${path}`, {
      method: 'PUT',
      body: JSON.stringify({
        chat: 'external',
        expectedRevision: groupRevision(g.config.groups[0]!),
        ...extra,
        members
      })
    })
  const agentOnly = [{ key: 'agent-2', role: 'agent', names: ['Nurul Aina'], address: 'Aina' }]
  const next = async (g: Awaited<ReturnType<typeof setup>>) => {
    const found = (await g.api('gateway/found')).json['groups'] as { handle: string; name: string }[]
    const group = found.find((item) => item.name === 'Next Group')!.handle
    const people = (await g.api(`gateway/roster?chat=external&group=${group}`)).json['people'] as Row[]
    return {
      group,
      row: { handle: people.find((person) => !person['bot'])!['handle'], role: 'buyer', names: ['New Buyer'] }
    }
  }
  /** A turn that runs until the returned function is called. */
  const busy = async (g: Awaited<ReturnType<typeof setup>>) => {
    g.external.state.delay = 400
    const turns = g.external.turns.length
    g.say(EXT, AGENT, 'what is still needed')
    await vi.waitFor(() => expect(g.external.turns.length).toBeGreaterThan(turns))
  }

  it('drops a file whose sender or group went while its size was read', async () => {
    // The buyer goes along to the new group, but the file was sent in the old one.
    const sameBuyer = { key: 'buyer-1', role: 'buyer', names: ['Gin Tan Jia Yi'] }
    for (const change of ['members', 'group'] as const) {
      const g = await setup()
      const target = await next(g)
      let release!: () => void
      sizes.held = new Promise<void>((resolve) => {
        release = resolve
      })
      const asked = sizes.asked
      const path = g.file(EXT, BUYER, 'payslip.pdf')
      await vi.waitFor(() => expect(sizes.asked).toBeGreaterThan(asked))
      const saved =
        change === 'members'
          ? await put(g, 'members', agentOnly)
          : await put(g, 'group', [target.row, sameBuyer], { group: target.group })
      expect(saved.status).toBe(200)
      release()
      sizes.held = undefined
      await vi.waitFor(() => expect(existsSync(path)).toBe(false))
      await g.settle(300)
      expect(g.intake).toEqual([])
    }
  })

  it('does not hear a removed member whose message waited behind the save', async () => {
    const g = await setup()
    await busy(g)
    const before = g.intake.length
    const saving = put(g, 'members', agentOnly)
    await g.settle(60)
    g.say(EXT, BUYER, 'my salary changed')
    const path = g.file(EXT, BUYER, 'payslip.pdf')
    expect((await saving).status).toBe(200)
    await vi.waitFor(() => expect(existsSync(path)).toBe(false))
    await g.settle(200)
    expect(g.intake).toHaveLength(before)
  })

  it('does not bring back names that a chat cleared while the save waited', async () => {
    const g = await setup()
    expect(
      (await put(g, 'members', [{ key: 'buyer-1', role: 'buyer', names: ['Zenvra Qorix'] }, ...agentOnly])).status
    ).toBe(200)
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toContain('Gin Tan Jia Yi')
    g.say(EXT, AGENT, '/forget')
    await vi.waitFor(() => expect(g.sent.length).toBeGreaterThan(0))
    await busy(g)
    g.say(EXT, AGENT, '/forget confirm')
    await g.settle(40)
    expect(
      (await put(g, 'members', [{ key: 'buyer-1', role: 'buyer', names: ['Kexlor Vanti'] }, ...agentOnly])).status
    ).toBe(200)
    expect(g.external.state.forgets).toBe(1)
    expect(loadGroupConfig(g.configFile).groups[0]?.former).toEqual(['Zenvra Qorix'])
    expect(g.config.groups[0]?.former).toEqual(['Zenvra Qorix'])
  })

  it('has the new group muted on disk before the config names it', async () => {
    const g = await setup()
    const { group, row } = await next(g)
    g.state.setEnabled(EXT, 'help', false)
    const before = readFileSync(g.configFile, 'utf8')
    const open = g.state.openMuted
    let checked = false
    g.state.openMuted = (from, to) => {
      open(from, to)
      expect(readFileSync(g.configFile, 'utf8')).toBe(before)
      const restarted = createGroupState(g.stateFile)
      expect([restarted.muted(OTHER), restarted.enabled(OTHER, 'help')]).toEqual([true, false])
      checked = true
    }
    expect((await put(g, 'group', [row], { group })).status).toBe(200)
    expect(checked).toBe(true)
    expect(loadGroupConfig(g.configFile).groups[0]?.id).toBe(OTHER)
  })

  it('keeps the old group, muted, when the state fails after the child forgot', async () => {
    const g = await setup()
    const { group, row } = await next(g)
    g.external.state.onForget = () => mkdirSync(`${g.stateFile}.next`)
    const failed = await put(g, 'group', [row], { group })
    expect([failed.status, failed.json]).toEqual([502, { error: 'not_saved' }])
    expect(loadGroupConfig(g.configFile).groups[0]?.id).toBe(EXT)
    expect([g.config.groups[0]?.id, g.state.muted(EXT)]).toEqual([EXT, true])
  })

  it('gives a member no id of someone whose hidden id has the same digits', async () => {
    const g = await setup()
    const same = `${BUYER.split('@')[0]}@lid`
    g.bridgeGroups[0]!.people = [
      { ids: [same, EXTRA], bot: false },
      { ids: [AGENT], bot: false },
      { ids: [BOT_ID], bot: true }
    ]
    const roster = (await g.api('gateway/roster?chat=external')).json
    expect((roster['members'] as Row[])[0]).toMatchObject({ key: 'buyer-1', present: false })
    expect((roster['people'] as Row[])[0]).toMatchObject({ memberKey: null })
    expect(
      (await put(g, 'members', [{ key: 'buyer-1', role: 'buyer', names: ['Gin Tan Jia Yi'] }, ...agentOnly])).status
    ).toBe(200)
    expect(g.config.groups[0]?.members[0]?.ids).toEqual([BUYER, BUYER_LID])
  })

  it('hides a name that is also a word, where it is written as a name', async () => {
    const g = await setup()
    expect((await put(g, 'members', [{ key: 'buyer-1', role: 'buyer', names: ['Mei'] }, ...agentOnly])).status).toBe(
      200
    )
    g.say(EXT, AGENT, 'did Mei send the slip for bulan mei')
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(1))
    expect(g.external.turns[0]).toMatch(/did \[NAME_\d+\] send the slip for bulan mei/)
  })
})

it('names no line of a config file that is not valid YAML', () => {
  const file = join(tmpDir(), 'group.yml')
  writeFileSync(file, `groups:\n  - names: ['Gin Tan Jia Yi'\n   bad: ${BUYER}\n`)
  expect(() => loadGroupConfig(file)).toThrow('not valid YAML')
  expect(() => loadGroupConfig(file)).not.toThrow(/Gin|\d{5}/)
})

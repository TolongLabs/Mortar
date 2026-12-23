import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { REPLIES } from '../../src/group/commands.js'
import { type GroupGatewayConfig, loadGroupConfig } from '../../src/group/config.js'
import { createGroupGateway, type GatewayOptions, withLink } from '../../src/group/gateway.js'
import { createGroupState } from '../../src/group/state.js'
import { createLogger } from '../../src/records/logger.js'
import { queueModel, startApp } from '../support/app.js'
import { EXTERNAL_KEY, startMortarStub } from '../support/mortar-stub.js'
import { tmpDir } from '../support/tmp.js'

const EXT = '1234567890123456@g.us'
const INT = '12345678901234567@g.us'
const BOT = '123456789'
const BOT_LID = '123456789012345'
const ids = {
  buyer: '1234567890@s.whatsapp.net',
  agent: '12345678901@s.whatsapp.net',
  banker: '123456789012@s.whatsapp.net',
  stranger: '1234567890123@s.whatsapp.net'
}
const KEY = 'stub-intake-key-0000000000000001'

const closers: (() => Promise<unknown> | unknown)[] = []
afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close()
})

type StaffMember = Extract<GroupGatewayConfig['groups'][number], { scope: 'internal' }>['members'][number]

type Handler = (
  req: IncomingMessage,
  body: Buffer
) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>
async function serve(handler: Handler): Promise<string> {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const answer = await handler(req, Buffer.concat(chunks))
    if (req.socket.destroyed) return
    res.writeHead(answer.status ?? 200, { 'content-type': 'application/json' }).end(JSON.stringify(answer.body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const FACTS = { filed: ['Payslip'], alreadyOnFile: [], held: 0, refused: 0, needed: ['Tax Form'] }

/** `externalChild`: a running child's address, in place of the stub. */
async function setup(
  options: {
    externalChild?: string
    checkReply?: GatewayOptions['checkReply']
    dir?: string
    internalMembers?: StaffMember[]
    /** What the bot calls the buyer and the agent. */
    address?: { buyer: string; agent: string }
  } = {}
) {
  const dir = options.dir ?? tmpDir()
  const extra = options.internalMembers ?? []
  const called = (role: 'buyer' | 'agent') => (options.address ? { address: options.address[role] } : {})
  const media = join(dir, 'media')
  mkdirSync(media, { recursive: true })
  const queue: Record<string, unknown>[] = []
  const sent: { chatId: string; message: string }[] = []
  const members: Record<string, string[]> = {
    // The bridge can report a member by either id, and the bot with its device.
    [EXT]: [ids.buyer, ids.agent, ids.banker, `${BOT_LID}@lid`],
    [INT]: [ids.agent, ...extra.map((member) => member.ids[0] as string), `${BOT}@s.whatsapp.net`]
  }
  const bridge = await serve((req, body) => {
    if (req.url === '/messages') return { body: queue.splice(0) }
    if (req.url?.startsWith('/chat/')) {
      return { body: { participants: members[decodeURIComponent(req.url.slice('/chat/'.length))] ?? [] } }
    }
    sent.push(JSON.parse(body.toString()) as (typeof sent)[number])
    return { body: { success: true } }
  })

  const intake: {
    payload: { bookingId: string; messages: Record<string, unknown>[] }
    files: string[]
    auth?: string
  }[] = []
  let intakeAnswers: { status?: number; body: unknown }[] = []
  const mortar = await serve(async (req, body) => {
    const form = await new Response(new Uint8Array(body), {
      headers: { 'content-type': req.headers['content-type'] ?? '' }
    }).formData()
    const files = [...form.values()].flatMap((value) => (typeof value === 'string' ? [] : [value.name]))
    intake.push({
      payload: JSON.parse(form.get('payload') as string) as (typeof intake)[number]['payload'],
      files,
      ...(req.headers.authorization ? { auth: req.headers.authorization } : {})
    })
    const next = intakeAnswers.shift()
    // Status 0 stands for a lost connection.
    if (next?.status === 0) req.socket.destroy()
    return next ?? { body: { reply: 'Got your Payslip. Still needed: Tax Form.', facts: FACTS } }
  })

  const child = async () => {
    const turns: string[] = []
    const facts: unknown[] = []
    const state = { reply: undefined as string | undefined, forgets: 0, forgetStatus: 200, delay: 0 }
    const url = await serve(async (req, body) => {
      if (req.url === '/v1/agent/forget') {
        state.forgets++
        return { status: state.forgetStatus, body: {} }
      }
      const turn = JSON.parse(body.toString()) as { messages: { content: string }[]; mortar_facts?: unknown }
      const content = turn.messages[0]?.content ?? ''
      facts.push(turn.mortar_facts)
      turns.push(content)
      if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay))
      return { body: { choices: [{ message: { content: state.reply ?? 'NO_REPLY' } }] } }
    })
    return { url, turns, facts, state }
  }
  const external = await child()
  const internal = await child()

  const config: GroupGatewayConfig = {
    bridge,
    mortar: `${mortar}/api/intake/whatsapp`,
    mediaDirs: [media],
    stateFile: join(dir, 'state.json'),
    groups: [
      {
        id: EXT,
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        child: options.externalChild ?? external.url,
        childApi: external.url,
        members: [
          { role: 'buyer', ids: [ids.buyer, '12345678901234@lid'], names: ['Gin Tan Jia Yi'], ...called('buyer') },
          { role: 'agent', ids: [ids.agent], names: ['Nurul Aina'], ...called('agent') },
          { role: 'banker', ids: [ids.banker], names: [] }
        ]
      },
      {
        id: INT,
        scope: 'internal',
        profileId: 'nurul-aina',
        chat: 'internal',
        child: internal.url,
        childApi: internal.url,
        members: [{ role: 'agent', ids: [ids.agent], names: ['Nurul Aina'], ...called('agent') }, ...extra]
      }
    ]
  }
  const logs: string[] = []
  const state = createGroupState(config.stateFile)
  const gateway = createGroupGateway({
    config,
    state,
    intakeKey: KEY,
    logger: createLogger({ level: 'debug', module: 'group', sink: (line) => logs.push(line) }),
    childLines: new Set(['Something went wrong on my side.']),
    ...(options.checkReply ? { checkReply: options.checkReply } : {}),
    timing: {
      pollMs: 10,
      quietMs: 120,
      maxWaitMs: 2_000,
      childMs: options.externalChild ? 5_000 : 300,
      retryMs: [10, 10, 10]
    }
  })
  gateway.start()
  closers.push(() => gateway.stop())

  let seq = 0
  const say = (from: keyof typeof ids, body: string, extra: Record<string, unknown> = {}) => {
    queue.push({
      messageId: `3EB0${++seq}`,
      chatId: EXT,
      senderId: ids[from],
      senderName: 'Display Name',
      isGroup: true,
      body,
      hasMedia: false,
      mediaType: '',
      mediaUrls: [],
      mentionedIds: [],
      quotedParticipant: null,
      // Exactly as the bridge writes them: the colon before the device becomes an at sign.
      botIds: [`${BOT}@10@s.whatsapp.net`, `${BOT_LID}@10@lid`],
      timestamp: Math.floor(Date.now() / 1000),
      ...extra
    })
  }
  const mention = { mentionedIds: [`${BOT_LID}@lid`] }
  const file = (name: string, bytes = 'x', from: keyof typeof ids = 'buyer') => {
    const path = join(media, `doc_0123456789ab_${name}`)
    writeFileSync(path, bytes)
    say(from, '[document received]', { hasMedia: true, mediaType: 'document', mediaUrls: [path] })
    return path
  }
  const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))
  return {
    dir,
    media,
    say,
    file,
    mention,
    settle,
    sent,
    intake,
    external,
    internal,
    members,
    logs,
    state,
    config,
    queue,
    gateway,
    answer: (...answers: typeof intakeAnswers) => {
      intakeAnswers = answers
    }
  }
}

describe('what the gateway lets in', () => {
  it('drops other groups, unknown senders, old messages and repeats', async () => {
    const g = await setup()
    g.say('buyer', 'other group', { chatId: '123456789012345678@g.us', ...g.mention })
    g.say('buyer', 'direct', { chatId: ids.buyer, isGroup: false, ...g.mention })
    g.say('stranger', 'who am I', g.mention)
    g.say('buyer', 'old', { ...g.mention, timestamp: Math.floor(Date.now() / 1000) - 600 })
    g.say('buyer', 'no time', { ...g.mention, timestamp: 'never' })
    await g.settle()
    expect(g.intake).toEqual([])
    g.say('buyer', 'once', { messageId: 'SAME' })
    g.say('buyer', 'once', { messageId: 'SAME' })
    await g.settle()
    expect(g.intake).toHaveLength(1)
    expect(g.sent).toHaveLength(1)
  })

  it('keeps reading after a message with an unexpected shape', async () => {
    const g = await setup()
    g.queue.push({ nonsense: true })
    g.say('buyer', 'hello')
    await vi.waitFor(() => expect(g.intake).toHaveLength(1))
  })

  it('removes the file of a dropped message and never touches a path outside the media folders', async () => {
    const g = await setup()
    const dropped = g.file('banker.pdf', 'x', 'banker')
    const outside = join(g.dir, 'keep.txt')
    const link = join(g.media, 'link.pdf')
    writeFileSync(outside, 'secret')
    symlinkSync(outside, link)
    const media = { hasMedia: true, mediaType: 'document' }
    g.say('buyer', '[document received]', { ...media, mediaUrls: [outside] })
    g.say('buyer', '[document received]', { ...media, mediaUrls: [link] })
    await g.settle()
    expect(existsSync(dropped)).toBe(false)
    expect(readFileSync(outside, 'utf8')).toBe('secret')
    expect(g.intake).toEqual([])
  })
})

describe('papers', () => {
  it('sends files as one batch, removes them and posts one answer', async () => {
    const g = await setup()
    const paths = [g.file('payslip.pdf'), g.file('epf.pdf')]
    await g.settle(60)
    paths.push(g.file('letter.pdf'))
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.intake).toHaveLength(1)
    expect(g.intake[0]?.auth).toBe(`Bearer ${KEY}`)
    expect(g.intake[0]?.files).toEqual(['payslip.pdf', 'epf.pdf', 'letter.pdf'])
    expect(g.intake[0]?.payload.bookingId).toBe('BK-9009')
    expect(g.intake[0]?.payload.messages[2]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{64}$/),
      sentAt: expect.stringMatching(/Z$/),
      role: 'buyer',
      file: 'file2'
    })
    expect(paths.some(existsSync)).toBe(false)
    expect(g.sent[0]).toEqual({ chatId: EXT, message: 'Got your Payslip. Still needed: Tax Form.' })
    expect(g.external.facts).toEqual([FACTS])
    expect(g.external.turns[0]).not.toContain('Tax Form')
  })

  it('waits while anyone in the group is still writing', async () => {
    const g = await setup()
    g.file('payslip.pdf')
    let last = 0
    for (let i = 0; i < 8; i++) {
      await g.settle(40)
      last = Date.now()
      g.say('banker', 'talking')
    }
    expect(g.intake).toEqual([])
    await vi.waitFor(() => expect(g.intake).toHaveLength(1), { interval: 5 })
    expect(Date.now() - last).toBeGreaterThanOrEqual(120)
  })

  it('splits a batch over six files and leaves a file over 5 MB out', async () => {
    const g = await setup()
    const big = g.file('big.pdf', 'x'.repeat(5 * 1024 * 1024 + 1))
    for (let i = 0; i < 7; i++) g.file(`p${i}.pdf`)
    await vi.waitFor(() => expect(g.intake).toHaveLength(2))
    expect(g.intake.map((request) => request.files.length)).toEqual([6, 1])
    expect(existsSync(big)).toBe(false)
  })

  it('tries again when Mortar is busy, then posts once', async () => {
    const g = await setup()
    g.answer({ status: 503, body: {} }, { status: 429, body: {} })
    const path = g.file('payslip.pdf')
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.intake).toHaveLength(3)
    expect(existsSync(path)).toBe(false)
  })

  it('tries again after a lost connection, then posts once', async () => {
    const g = await setup()
    g.answer({ status: 0, body: {} })
    g.file('payslip.pdf')
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.intake).toHaveLength(2)
    expect(g.intake[1]?.payload).toEqual(g.intake[0]?.payload)
  })

  it('takes a phone number and an IC out of a file name', async () => {
    const g = await setup()
    g.file('012-3456789.pdf')
    // The bridge has already turned each space and plus sign into an underscore.
    g.file('012_345_6789.pdf')
    g.file('_60_12-345_6789.pdf')
    g.file('payslip_000000_00_9019.pdf')
    g.file('payslip_March.pdf')
    await vi.waitFor(() => expect(g.intake).toHaveLength(1))
    expect(g.intake[0]?.files).toEqual([
      'hidden.pdf',
      'hidden.pdf',
      'hidden.pdf',
      'payslip hidden.pdf',
      'payslip March.pdf'
    ])
  })

  it("posts the child's words for files only when they name every paper", async () => {
    const g = await setup()
    const ready = 'Got your Payslip. Still needed: Tax Form.'
    for (const [i, [words, posted]] of (
      [
        [
          'Thank you, the Payslip is in. We still need the Tax Form.',
          'Thank you, the Payslip is in. We still need the Tax Form.'
        ],
        ['Thank you, the Payslip is in.', ready],
        ['0', ready]
      ] as const
    ).entries()) {
      g.external.state.reply = words
      g.file(`payslip${i}.pdf`)
      await vi.waitFor(() => expect(g.sent).toHaveLength(i + 1))
      expect(g.sent[i]?.message).toBe(posted)
    }
  })

  it.each([
    ['every paper is in', { ...FACTS, needed: [] }],
    ['staff must check a file', { ...FACTS, held: 1 }],
    ['a file cannot be opened', { ...FACTS, refused: 1 }]
  ])("posts Mortar's own sentence when %s", async (_when, facts) => {
    const g = await setup()
    g.external.state.reply = 'The Payslip is in. We still need the Tax Form.'
    g.answer({ body: { reply: 'Ready sentence.', facts } })
    g.file('payslip.pdf')
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.sent[0]?.message).toBe('Ready sentence.')
    expect(g.external.turns).toEqual([])
  })

  it('stays silent and keeps the file when Mortar stays down or refuses', async () => {
    const down = Array.from({ length: 4 }, () => ({ status: 500, body: {} }))
    const g = await setup()
    g.answer(...down)
    const path = g.file('payslip.pdf')
    await vi.waitFor(() => expect(g.logs.join()).toContain('group.intake_failed'))
    expect(g.intake).toHaveLength(4)
    expect(existsSync(path)).toBe(true)
    g.answer({ status: 401, body: {} })
    g.file('epf.pdf')
    await vi.waitFor(() => expect(g.intake).toHaveLength(5))
    await g.settle()
    expect(g.intake).toHaveLength(5)
    expect(g.sent).toEqual([])
    expect(g.external.turns).toEqual([])
  })

  it('does not call the model or post on a null reply', async () => {
    const g = await setup()
    g.answer({ body: { reply: null, facts: FACTS } })
    g.say('buyer', 'ok thanks')
    await vi.waitFor(() => expect(g.intake).toHaveLength(1))
    await g.settle()
    expect(g.external.turns).toEqual([])
    expect(g.sent).toEqual([])
  })
})

describe('tokens', () => {
  it('hides personal values from the child and keeps names for Mortar', async () => {
    const g = await setup()
    g.external.state.reply = 'Thank you [NAME_1], the Tax Form is still needed.'
    g.say('buyer', `@${BOT_LID} I am Gin Tan Jia Yi, IC 000000-00-9019, call 012-345 6789`, g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    const turn = g.external.turns[0] ?? ''
    expect(turn).toMatch(/\[NAME_1\].*\[IC_1\].*\[PHONE_1\]/)
    for (const secret of ['Gin', '9019', '6789', '1234567890', 'Display Name', '@g.us', BOT_LID]) {
      expect(turn.replace('BK-9009', '')).not.toContain(secret)
    }
    expect(turn).toContain('chat=external sender=buyer-1')
    const text = g.intake[0]?.payload.messages[0]?.['text']
    expect(text).toContain('Gin Tan Jia Yi')
    expect(text).toMatch(/\[IC_1\].*\[PHONE_1\]/)
    // A name token goes back to the name.
    expect(g.sent[0]?.message).toBe('Thank you Gin Tan Jia Yi, the Tax Form is still needed.')
  })

  it.each(['Your IC is [IC_1].', 'Hello [NAME_9].', 'Something went wrong on my side.', 'x'.repeat(1_600)])(
    'posts Mortar\'s sentence instead of "%.30s"',
    async (reply) => {
      const g = await setup()
      g.external.state.reply = reply
      g.say('buyer', 'IC 000000-00-9019, what is missing?', g.mention)
      await vi.waitFor(() => expect(g.sent).toHaveLength(1))
      expect(g.sent[0]?.message).toBe('Got your Payslip. Still needed: Tax Form.')
    }
  )

  it('keeps two people with one surname apart', async () => {
    const g = await setup()
    const names = ['Gin Tan Jia Yi', 'Tan Mei Ling']
    const hidden = g.state.forModel(EXT, 'Tan Mei Ling says ok', names)
    expect(hidden).toBe('[NAME_1] says ok')
    expect(g.state.restoreNames(EXT, hidden)).toBe('Tan Mei Ling says ok')
  })

  it.each([
    ['陈大文', '李小明'],
    ['முருகன்', 'குமார்'],
    ['陈大文', 'Tan Mei Ling']
  ])('keeps %s and %s apart', async (one, two) => {
    const g = await setup()
    const hidden = g.state.forModel(EXT, `${one}, then ${two}`, [one, two])
    expect(hidden).toMatch(/^\[NAME_\d\], then \[NAME_\d\]$/)
    expect(g.state.restoreNames(EXT, hidden)).toBe(`${one}, then ${two}`)
  })

  it.each([
    '012.345.6789',
    '012.345.67.89',
    '0123.45.67.89',
    '(012).345.67.89',
    '012/345/6789',
    '+60 12.345.67.89',
    '01.2345.6789',
    '+60.12.345.67.89',
    '03.1234.56.78',
    '(012) 345 6789',
    '+60 (12) 345-6789',
    '(03) 1234 5678',
    '012-345 6789'
  ])('hides the phone number %s from the child and from Mortar', async (phone) => {
    const g = await setup()
    expect(g.state.forModel(EXT, `Call ${phone} today`, [])).toBe('Call [PHONE_1] today')
    expect(g.state.forMortar(EXT, `Call ${phone} today`, [])).toBe('Call [PHONE_1] today')
  })

  it('hides an IC written with dots', async () => {
    const g = await setup()
    expect(g.state.forModel(EXT, 'IC 000000.00.9019 ok', [])).toBe('IC [IC_1] ok')
  })

  it('hides a Chinese name inside a sentence with no spaces', async () => {
    const g = await setup()
    expect(g.state.forModel(EXT, '我是陈大文先生', ['陈大文'])).toBe('我是[NAME_1]先生')
  })

  it('keeps an amount before a year an amount', async () => {
    const g = await setup()
    expect(g.state.forMortar(EXT, 'Price 650000.00 2026 launch', [])).toBe('Price 650000.00 2026 launch')
  })

  it('leaves a dotted date and its time readable', async () => {
    const g = await setup()
    for (const text of [
      'Signed 01.12.2026',
      '01-12-2026-1030',
      '01.12.2026.10.30',
      '01-05-12-2026',
      'Version 1.0.12.345.678'
    ]) {
      expect(g.state.forModel(EXT, text, [])).toBe(text)
    }
    expect(g.state.forModel(EXT, 'Signed 12.03.2026 1030', [])).toBe('Signed 12.03.2026 1030')
  })

  it('does not let a member type a token', async () => {
    const g = await setup()
    g.external.state.reply = 'Noted.'
    g.say('buyer', 'Gin Tan Jia Yi here', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    g.say('banker', 'who is [NAME_1]?', g.mention)
    await vi.waitFor(() => expect(g.external.turns).toHaveLength(2))
    expect(g.external.turns[1]).toContain('who is (NAME_1)?')
  })

  it('keeps the map across a restart, in a private file', async () => {
    const g = await setup()
    const first = g.state.forModel(EXT, 'Puan Salmah asked', [])
    const again = createGroupState(g.config.stateFile)
    expect(again.forModel(EXT, 'Encik Rahman asked', [])).not.toBe(first)
    expect(again.restoreNames(EXT, '[NAME_1]')).toBe('Salmah')
    expect(again.restoreNames(INT, '[NAME_1]')).toBeUndefined()
    expect(statSync(g.config.stateFile).mode & 0o777).toBe(0o600)
  })
})

describe('mentions', () => {
  it('answers a banker through the child alone', async () => {
    const g = await setup()
    g.external.state.reply = 'The Tax Form is still needed.'
    g.say('banker', 'not for the bot')
    g.say('banker', 'which papers are in?', { quotedParticipant: `${BOT}@s.whatsapp.net` })
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.external.turns).toHaveLength(1)
    expect(g.external.turns[0]).toContain('From: the banker')
    expect(g.intake).toEqual([])
  })

  it('gives one phone its own role in each group', async () => {
    const shared = { role: 'agent' as const, ids: [ids.buyer], names: [] }
    const { say, sent, internal, external, intake, mention } = await setup({ internalMembers: [shared] })
    say('buyer', '/mute')
    await vi.waitFor(() => expect(sent).toEqual([{ chatId: EXT, message: REPLIES.staffOnly }]))
    say('buyer', 'my payslip is coming')
    await vi.waitFor(() => expect(intake[0]?.payload.messages[0]).toMatchObject({ role: 'buyer' }))

    internal.state.reply = 'BK-9009 is waiting for papers.'
    say('buyer', 'What is next for Gin Tan Jia Yi, BK-9009?', { ...mention, chatId: INT })
    await vi.waitFor(() => expect(sent).toContainEqual({ chatId: INT, message: 'BK-9009 is waiting for papers.' }))
    expect(internal.turns[0]).toContain('From: the agent')
    expect(internal.turns[0]).toContain('BK-9009')
    expect(internal.turns[0]).not.toMatch(/Gin|Jia Yi/)
    expect(external.turns.join()).not.toContain('What is next')
    say('buyer', '/mute', { chatId: INT })
    await vi.waitFor(() => expect(sent).toContainEqual({ chatId: INT, message: REPLIES.mute }))
  })

  const CALLED = { buyer: 'Gin', agent: 'Aina' }

  it('gives the child a token for the form of address and puts the name back', async () => {
    const g = await setup({ address: CALLED })
    g.external.state.reply = 'Hi [NAME_1], the Tax Form is still needed.'
    g.say('buyer', 'What is missing?', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.external.turns[0]).toContain('Address them as: [NAME_1]')
    expect(g.external.turns[0]).not.toContain('Gin')
    expect(g.sent[0]?.message).toBe('Hi Gin, the Tax Form is still needed.')
  })

  it("thanks the buyer above Mortar's own list, and sets its labels in bold", async () => {
    const g = await setup({ address: CALLED })
    g.answer({
      body: { reply: 'Received: Tax Form\nAll 6 on file: IC Copy, Tax Form', facts: { ...FACTS, needed: [] } }
    })
    g.file('tax.pdf')
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.sent[0]?.message).toBe('Thanks Gin.\n*Received:* Tax Form\n*All 6 on file:* IC Copy, Tax Form')
  })

  it('links a paper list to its booking in the internal group only', async () => {
    const g = await setup()
    const list = 'Received today: Payslip\nOn file: IC Copy'
    g.internal.state.reply = list
    g.external.state.reply = list
    g.say('agent', 'get me the documents for BK-9009', { chatId: INT, ...g.mention })
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    const site = new URL(g.config.mortar).origin
    expect(g.sent[0]?.message).toBe(`*Received today:* Payslip\n*On file:* IC Copy\n*Open:* ${site}/bookings/BK-9009`)
    g.internal.state.reply = 'I can only see bookings on your desk, and BK-0001 is not one.'
    g.say('agent', 'get me the documents for BK-0001', { chatId: INT, ...g.mention })
    await vi.waitFor(() => expect(g.sent).toHaveLength(2))
    expect(g.sent[1]?.message).not.toContain('/bookings/')
    for (const [reply, asked] of [
      ['BK-0001 is on another desk.\nStill needed: the booking ID.', 'BK-0001'],
      ['For BK-9009:\nOn file: IC Copy', 'BK-1234']
    ] as const) {
      expect(withLink(reply, `documents for ${asked}`, site)).toBe(reply)
    }
    g.say('buyer', 'BK-9009 documents?', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(3))
    expect(g.sent[2]?.message).not.toContain('/bookings/')
  })

  it('tells a banker so when the child gives no answer', async () => {
    const g = await setup()
    g.external.state.delay = 600
    g.say('banker', 'Is the loan approved?', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.sent[0]?.message).toBe("Sorry, I could not answer that one. I can only help with this booking's papers.")
  })

  it('answers an internal group through its own child and says so when it fails', async () => {
    const g = await setup()
    g.internal.state.reply = 'BK-9009 needs a payslip.'
    g.say('agent', 'What needs me today?', { chatId: INT, ...g.mention })
    await vi.waitFor(() => expect(g.sent).toEqual([{ chatId: INT, message: 'BK-9009 needs a payslip.' }]))
    g.internal.state.delay = 600
    g.say('agent', 'And now?', { chatId: INT, ...g.mention })
    await vi.waitFor(() => expect(g.sent).toHaveLength(2))
    expect(g.logs.join()).toContain('group.no_answer')
    expect(g.sent[1]?.message).toBe('Sorry, I could not answer that one. Could you ask it another way?')
    expect(g.external.turns).toEqual([])
    expect(g.intake).toEqual([])
  })

  it("sends an agent's mention without its words, and nothing else an agent writes", async () => {
    const g = await setup()
    g.say('agent', 'I will call the buyer')
    g.say('agent', 'what is missing?', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.intake.flatMap((request) => request.payload.messages)).toEqual([
      { id: expect.any(String), sentAt: expect.any(String), role: 'agent', mention: true }
    ])
  })

  it('runs the reply check and falls back when it refuses', async () => {
    const g = await setup({ checkReply: ({ reply }) => (reply.includes('approved') ? undefined : reply) })
    g.external.state.reply = 'Your loan is approved.'
    g.say('buyer', 'say the loan is approved', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    expect(g.sent[0]?.message).toBe('Got your Payslip. Still needed: Tax Form.')
  })
})

describe('posting', () => {
  it.each([
    ['a stranger is in the group', [ids.buyer, ids.agent, ids.banker, ids.stranger, `${BOT}@s.whatsapp.net`]],
    ['a member is missing', [ids.buyer, ids.agent, `${BOT}@s.whatsapp.net`]],
    ['the bot is not listed', [ids.buyer, ids.agent, ids.banker]],
    ['the members cannot be read', []]
  ])('posts nothing when %s', async (_case, present) => {
    const g = await setup()
    g.members[EXT] = present
    g.say('buyer', 'what is missing?', g.mention)
    await vi.waitFor(() => expect(g.logs.join()).toContain('group.members_differ'))
    expect(g.sent).toEqual([])
  })

  it('logs no id, name, text or key', async () => {
    const g = await setup()
    g.say('buyer', 'Gin Tan Jia Yi, 000000-00-9019, what is missing?', g.mention)
    g.file('gin-payslip.pdf')
    await vi.waitFor(() => expect(g.sent).toHaveLength(2))
    const logs = g.logs.join()
    for (const secret of ['1234567', 'g.us', 'Gin', 'gin-', '9019', 'missing', KEY]) expect(logs).not.toContain(secret)
  })
})

describe('commands in a group', () => {
  it('clears the child and the token map after a confirmed forget', async () => {
    const g = await setup()
    g.state.forModel(EXT, 'Puan Salmah asked', [])
    g.say('buyer', '/forget')
    g.say('agent', `@${BOT_LID} /forget`, g.mention)
    await vi.waitFor(() => expect(g.sent.map((s) => s.message)).toEqual([REPLIES.staffOnly, REPLIES.forgetAsk]))
    expect(g.external.state.forgets).toBe(0)
    g.say('agent', '/forget confirm')
    await vi.waitFor(() => expect(g.sent.at(-1)?.message).toBe(REPLIES.forgetDone))
    expect(g.external.state.forgets).toBe(1)
    expect(g.internal.state.forgets).toBe(0)
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBeUndefined()
    expect(g.intake).toEqual([])
    expect(g.external.turns).toEqual([])
  })

  it('keeps the map when the child could not be cleared', async () => {
    const g = await setup()
    g.state.forModel(EXT, 'Puan Salmah asked', [])
    g.external.state.forgetStatus = 500
    g.say('agent', '/forget')
    g.say('agent', '/forget confirm')
    await vi.waitFor(() => expect(g.sent.at(-1)?.message).toBe(REPLIES.forgetFailed))
    expect(g.state.restoreNames(EXT, '[NAME_1]')).toBe('Salmah')
  })

  it('still files papers in a muted group, and says nothing', async () => {
    const g = await setup()
    g.say('agent', '/mute')
    await vi.waitFor(() => expect(g.sent).toHaveLength(1))
    g.file('payslip.pdf')
    g.say('banker', 'hello?', g.mention)
    await vi.waitFor(() => expect(g.intake).toHaveLength(1))
    await g.settle()
    expect(g.sent).toHaveLength(1)
    expect(g.external.turns).toEqual([])
  })
})

describe('with a real child', () => {
  it('carries a turn, a name and a forget through the core', async () => {
    const mortar = await startMortarStub()
    const model = queueModel([{ text: 'Thank you [NAME_1], the Tax Form is still needed.' }])
    const child = await startApp(model, {
      env: { MORTAR_KEY: EXTERNAL_KEY },
      config: (config) => {
        config.agent = { scope: 'external', chat: 'external', mortarUrl: mortar.url, booking: 'BK-9009' }
      }
    })
    const g = await setup({ externalChild: child.baseUrl })
    g.say('buyer', 'Gin Tan Jia Yi here, IC 000000-00-9019, phone 012.345.6789. What is missing?', g.mention)
    await vi.waitFor(() => expect(g.sent).toHaveLength(1), { timeout: 5_000 })
    expect(g.sent[0]?.message).toBe('Thank you Gin Tan Jia Yi, the Tax Form is still needed.')

    const kept = () =>
      child.app.storage.read((db) => JSON.stringify(db.prepare('SELECT content FROM session_message').all()))
    expect(kept()).toContain('[NAME_1]')
    expect(kept()).not.toMatch(/Gin|9019|6789/)
    g.say('agent', '/forget')
    g.say('agent', '/forget confirm')
    await vi.waitFor(() => expect(g.sent.at(-1)?.message).toBe(REPLIES.forgetDone), { timeout: 5_000 })
    expect(kept()).toBe('[]')
  })
})

describe('the config', () => {
  it('reads the example', () => {
    expect(loadGroupConfig('group.example.yml').groups).toHaveLength(2)
  })

  it('names a wrong field without its value', () => {
    const file = join(tmpDir(), 'group.yml')
    const example = readFileSync('group.example.yml', 'utf8')
    writeFileSync(file, example.replace('1234567890@s.whatsapp.net', 'phone-1234'))
    expect(() => loadGroupConfig(file)).toThrow(/members\.0\.ids\.0/)
    expect(() => loadGroupConfig(file)).not.toThrow(/1234/)
  })
})

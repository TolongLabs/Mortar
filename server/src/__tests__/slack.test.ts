import { afterAll, expect, mock, spyOn, test } from 'bun:test'
import { createHmac } from 'node:crypto'
import { STORIES, profileFor } from '@mortar/core'
import { createApp, type AppOptions } from '../app'
import type { ActionRecord } from '../../db'
import { createAssistant } from '../assistant'
import { MAX_QUESTION_CHARS } from '../assistant/guardrails'
import { actionMessage, scrub } from '../slack-interactions'

const signingSecret = 'a'.repeat(32)
const botToken = 'xoxb-test-bot-token-ab12'
const profile = profileFor('sales-nurul-aina')!
const slack = { signingSecret, botToken, profile }
const mortar = { ...profileFor('manager')!, name: 'Mortar' }
const NOW = 1_800_000_000
const EVENTS = 'https://test/api/slack/events'
const HOOK = 'https://hooks.slack.com/commands/test/response'
const QUESTION = 'Which bookings are stalled?'
const ANSWER = 'Test answer'
const FOOTER =
  '_From Mortar data. Nothing in Mortar was changed._\nTo make changes from Slack, ask a Manager to link your Slack account.'
const UNAVAILABLE = 'Mortar could not answer right now. Try again in a minute.'
const CHALLENGE = JSON.stringify({ type: 'url_verification', challenge: 'test challenge' })
const output: string[] = []
const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
  spyOn(console, method).mockImplementation((...args) => output.push(Bun.inspect(args, { depth: 10 })))
)
afterAll(() => {
  for (const spy of spies) spy.mockRestore()
  for (const value of [signingSecret, botToken, QUESTION, ANSWER, HOOK]) expect(output.join('\n')).not.toContain(value)
})

function callback(id = 'Ev1', fields: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: 'event_callback',
    team_id: 'T1',
    event_id: id,
    authorizations: [{ is_bot: true, user_id: 'UBOT' }],
    event: { type: 'app_mention', user: 'U1', text: ` <@UBOT> ${QUESTION} `, channel: 'C1', ts: '12.34', ...fields }
  })
}

function command(response_url = HOOK, text = QUESTION, trigger_id = `${response_url}:${text}`) {
  return new URLSearchParams({ team_id: 'T2', command: '/mortar', text, response_url, trigger_id }).toString()
}

function signed(body: string, timestamp = String(NOW), form = false) {
  const signature = createHmac('sha256', signingSecret).update(`v0:${timestamp}:${body}`).digest('hex')
  return new Request(EVENTS, {
    method: 'POST',
    body,
    headers: {
      'content-type': form ? 'application/x-www-form-urlencoded; charset=utf-8' : 'application/json',
      'x-slack-request-timestamp': timestamp,
      'x-slack-signature': `v0=${signature}`
    }
  })
}

function fixture(options: Partial<AppOptions> = {}) {
  const answerAs = mock<NonNullable<AppOptions['slackAnswerAs']>>(async () => ({ answer: ANSWER }))
  const slackFetch = mock<NonNullable<AppOptions['slackFetch']>>(async () => Response.json({ ok: true }))
  let time = NOW
  const app = createApp({
    db: {} as AppOptions['db'],
    jev: {} as AppOptions['jev'],
    slack,
    slackFetch,
    slackAnswerAs: answerAs,
    now: () => new Date(time * 1000),
    ...options
  })
  const deliver = async (req: Request) => {
    const response = await app.fetch(req)
    if (!response) throw new Error('Missing route')
    return response
  }
  const event = (id?: string, fields?: Record<string, unknown>, retry = false) => {
    const req = signed(callback(id, fields), String(time))
    if (retry) req.headers.set('x-slack-retry-num', '1')
    return deliver(req)
  }
  const slash = (url?: string, text?: string, trigger?: string) =>
    deliver(signed(command(url, text, trigger), String(time), true))
  const post = (index = 0) => {
    const [url, init] = slackFetch.mock.calls[index]!
    return { url, init, body: JSON.parse(String(init.body)) }
  }
  return { deliver, event, slash, answerAs, slackFetch, post, advance: (seconds: number) => (time += seconds) }
}

test('Slack is not a public route until configured', async () => {
  const response = await fixture({ slack: null }).event()
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'no route POST /api/slack/events' })
})

test('rejects missing, short and incorrect signatures before parsing or remembering an event', async () => {
  const { deliver, answerAs, event } = fixture()
  for (const signature of [null, 'v0=short', `v0=${'0'.repeat(64)}`]) {
    const req = signed(callback())
    if (signature) req.headers.set('x-slack-signature', signature)
    else req.headers.delete('x-slack-signature')
    const response = await deliver(req)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'bad signature' })
  }
  const malformed = new Request(EVENTS, { method: 'POST', body: '{', headers: signed(CHALLENGE).headers })
  expect((await deliver(malformed)).status).toBe(401)
  expect(answerAs).not.toHaveBeenCalled()
  expect((await event()).status).toBe(200)
  expect(answerAs).toHaveBeenCalledTimes(1)
})

test('requires an integer timestamp within five minutes in either direction', async () => {
  const { deliver } = fixture()
  for (const stamp of ['', 'NaN', `${NOW}.1`, String(NOW - 301), String(NOW + 301)]) {
    const req = signed(CHALLENGE, stamp)
    if (!stamp) req.headers.delete('x-slack-request-timestamp')
    const response = await deliver(req)
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'stale request' })
  }
  for (const stamp of [NOW - 300, NOW, NOW + 300]) {
    const response = await deliver(signed(CHALLENGE, String(stamp)))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ challenge: 'test challenge' })
  }
})

test('caps streamed raw bytes at 64 KiB without relying on content length', async () => {
  const { deliver } = fixture()
  const full = CHALLENGE.padEnd(64 * 1024)
  expect((await deliver(signed(full))).status).toBe(200)
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(64 * 1024 - 1))
      controller.enqueue(new TextEncoder().encode('é'))
      controller.close()
    }
  })
  const response = await deliver(new Request(EVENTS, { method: 'POST', body: stream, headers: signed(full).headers }))
  expect(response.status).toBe(413)
})

test('a retry is ignored only when its event was received, and the id expires after ten minutes', async () => {
  const { event, answerAs, advance } = fixture()
  expect((await event()).status).toBe(200)
  expect((await event('Ev1', {}, true)).status).toBe(200)
  expect(answerAs).toHaveBeenCalledTimes(1)
  expect((await event('Ev2', {}, true)).status).toBe(200)
  expect(answerAs).toHaveBeenCalledTimes(2)
  advance(599)
  await event()
  expect(answerAs).toHaveBeenCalledTimes(2)
  advance(1)
  await event()
  expect(answerAs).toHaveBeenCalledTimes(3)
})

test('dedupe retains the newest 5000 ids and evicts the oldest first', async () => {
  const { event, answerAs } = fixture()
  for (let index = 0; index < 5000; index++) await event(String(index))
  await event('0')
  expect(answerAs).toHaveBeenCalledTimes(5000)
  await event('5000')
  await event('1')
  expect(answerAs).toHaveBeenCalledTimes(5001)
  await event('0')
  expect(answerAs).toHaveBeenCalledTimes(5002)
})

test('ignores bot messages, subtypes, the app user and unrelated events', async () => {
  const { event, answerAs, slackFetch } = fixture()
  const ignored = [
    { bot_id: 'B1' },
    { subtype: 'message_changed' },
    { user: 'UBOT' },
    { type: 'message', channel_type: 'channel' },
    { type: 'reaction_added' }
  ]
  for (const [index, fields] of ignored.entries()) expect((await event(String(index), fields)).status).toBe(200)
  await Bun.sleep(0)
  expect(answerAs).not.toHaveBeenCalled()
  expect(slackFetch).not.toHaveBeenCalled()
})

test('acknowledges before an answer, answers as Mortar across all bookings and posts scrubbed text in the mention thread', async () => {
  const { event, answerAs, slackFetch, post } = fixture()
  let finish!: (value: { answer: string }) => void
  answerAs.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  expect((await event('Ev1', { thread_ts: '10.01' })).status).toBe(200)
  expect(answerAs.mock.calls).toEqual([[mortar, QUESTION, 'slack:T1']])
  expect(slackFetch).not.toHaveBeenCalled()
  finish({
    answer:
      '000000-00-1234 +60 00-000 1234 [BK-0001](/bookings/BK-0001) 012-345 6789 0123456789 000000001234 000000 00 1234 IC_000000-00-9001 +60 (00) 000 9001 00.000.0000 <!channel>'
  })
  await Bun.sleep(0)
  expect(slackFetch).toHaveBeenCalledTimes(1)
  const { url, init, body } = post()
  const payload = JSON.stringify(body)
  for (const contact of [
    '000000-00-1234',
    '+60 00-000 1234',
    '012-345 6789',
    '0123456789',
    '000000001234',
    '000000 00 1234',
    'IC_000000-00-9001',
    '000000-00-9001',
    '+60 (00) 000 9001',
    '00.000.0000'
  ])
    expect(payload).not.toContain(contact)
  expect(url).toBe('https://slack.com/api/chat.postMessage')
  expect(init.method).toBe('POST')
  expect(init.signal).toBeInstanceOf(AbortSignal)
  expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${botToken}`)
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')
  expect(body).toEqual({
    channel: 'C1',
    thread_ts: '10.01',
    text: `[IC hidden] [phone hidden] BK-0001 [phone hidden] [phone hidden] [IC hidden] [IC hidden] IC_[IC hidden] [phone hidden] [phone hidden] &lt;!channel&gt;\n${FOOTER}`
  })
})

test('scrub hides ICs after letters or underscores and phones with brackets or dots in the whole outgoing payload', () => {
  const contacts = [
    '000000-00-9001',
    'IC_000000-00-9001',
    'buyer000000-00-9001',
    '+60 (00) 000 9001',
    '+60(00)000.9001',
    '00.000.0000',
    '(00) 000.9001',
    '012.345.6789'
  ]
  expect(scrub(contacts.join(' '))).toBe(
    '[IC hidden] IC_[IC hidden] buyer[IC hidden] [phone hidden] [phone hidden] [phone hidden] [phone hidden] [phone hidden]'
  )
  const payload = actionMessage(`Call ${contacts.join(' ')}`, [
    {
      id: 'a',
      bookingId: 'BK-0001',
      title: 'Call buyer',
      summary: `Ring ${contacts.join(' ')}`,
      expiresAt: new Date().toISOString()
    }
  ])
  const serialized = JSON.stringify(payload)
  for (const contact of contacts) expect(serialized).not.toContain(contact)
  expect(serialized).toContain('[IC hidden]')
  expect(serialized).toContain('[phone hidden]')
})

test('starts a new mention thread but never threads a DM, and caps the stripped question', async () => {
  const { event, answerAs, post } = fixture()
  await event()
  const text = 'x'.repeat(MAX_QUESTION_CHARS)
  const response = await event('DM', {
    type: 'message',
    channel_type: 'im',
    channel: 'D1',
    text: ` <@U1><@U2> ${text}y`,
    thread_ts: '10.01'
  })
  expect(response.status).toBe(200)
  await Bun.sleep(0)
  expect(answerAs.mock.calls[1]).toEqual([mortar, text, 'slack:T1'])
  expect(post().body).toEqual({ channel: 'C1', thread_ts: '12.34', text: `${ANSWER}\n${FOOTER}` })
  expect(post(1).body).toEqual({ channel: 'D1', text: `${ANSWER}\n${FOOTER}` })
})

test('signed form commands acknowledge immediately and respond only to Slack, without the bot token', async () => {
  const { deliver, slash, answerAs, slackFetch, post } = fixture()
  const bad = signed(command(), String(NOW), true)
  bad.headers.set('x-slack-signature', signed(CHALLENGE).headers.get('x-slack-signature')!)
  expect((await deliver(bad)).status).toBe(401)
  expect(await (await slash(HOOK, '  ')).json()).toEqual({
    response_type: 'ephemeral',
    text: 'Ask a question, for example: /mortar Which bookings are stalled over 10 days?'
  })
  const ack = { response_type: 'ephemeral', text: 'Working on it.' }
  for (const url of [
    'https://hooks.slack.com.example.test/',
    'https://elsewhere.test/',
    'http://hooks.slack.com/test'
  ]) {
    expect(await (await slash(url)).json()).toEqual(ack)
  }
  await Bun.sleep(0)
  expect(answerAs).not.toHaveBeenCalled()
  expect(slackFetch).not.toHaveBeenCalled()
  let finish!: (value: { answer: string }) => void
  answerAs.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const response = await slash()
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual(ack)
  expect(answerAs.mock.calls).toEqual([[mortar, QUESTION, 'slack:T2']])
  expect(slackFetch).not.toHaveBeenCalled()
  finish({ answer: ANSWER })
  await Bun.sleep(0)
  expect(slackFetch).toHaveBeenCalledTimes(1)
  const { url, init, body } = post()
  expect(url).toBe(HOOK)
  expect(init.method).toBe('POST')
  expect(new Headers(init.headers).has('authorization')).toBe(false)
  expect(body).toEqual({ response_type: 'ephemeral', text: `${ANSWER}\n${FOOTER}` })
})

test('busy, unavailable and thrown answers still reach the original destination without error details', async () => {
  const { event, slash, answerAs, post } = fixture()
  const before = output.length
  answerAs
    .mockResolvedValueOnce({ busy: true })
    .mockResolvedValueOnce({ unavailable: true })
    .mockRejectedValueOnce(new Error(`${QUESTION} ${botToken} ${signingSecret}`))
  await event('limited')
  await event('unavailable')
  await slash()
  await Bun.sleep(0)
  expect(post().body.text).toBe('Mortar is busy. Try again in a minute.')
  expect(post(1).body.text).toBe(UNAVAILABLE)
  expect(post(2).url).toBe(HOOK)
  expect(post(2).body.text).toBe(UNAVAILABLE)
  expect(output.slice(before)).toEqual([Bun.inspect(['slack: answer failed'])])
})

test('a failed chat delivery retries with the failure line in the same thread', async () => {
  const { event, slackFetch, post } = fixture()
  slackFetch.mockResolvedValueOnce(Response.json({ ok: false, error: botToken }))
  await event()
  await Bun.sleep(0)
  expect(slackFetch).toHaveBeenCalledTimes(2)
  expect(post(1).body).toEqual({ channel: 'C1', thread_ts: '12.34', text: UNAVAILABLE })
})

test('answerAs validates questions, needs a model and shares the existing limiter by team key', async () => {
  const db = {
    snapshot: async () => ({
      meta: { referenceDate: '2026-09-18' },
      bookings: [],
      applications: [],
      events: [],
      messages: [],
      tasks: [],
      extractions: [],
      signals: [],
      nextActions: []
    })
  } as unknown as AppOptions['db']
  const offline = createAssistant({ db, apiKey: null })
  expect(await offline.answerAs(profile, QUESTION, 'slack:T1')).toEqual({ unavailable: true })
  const model = mock(async () => Response.json({ candidates: [{ content: { parts: [{ text: ANSWER }] } }] }))
  const assistant = createAssistant({ db, apiKey: 'test-key', fetchImpl: model as unknown as typeof fetch })
  for (const invalid of [' ', 'x'.repeat(MAX_QUESTION_CHARS + 1)]) {
    expect(await assistant.answerAs(profile, invalid, 'slack:T1')).toEqual({ unavailable: true })
  }
  expect(model).not.toHaveBeenCalled()
  for (let count = 0; count < 8; count++)
    expect(await assistant.answerAs(profile, QUESTION, 'slack:T1')).toEqual({ answer: ANSWER })
  expect(await assistant.answerAs(profile, QUESTION, 'slack:T1')).toEqual({ busy: true })
  expect(await assistant.answerAs(profile, QUESTION, 'slack:T2')).toEqual({ answer: ANSWER })
  const req = new Request('https://test/api/assistant', {
    method: 'POST',
    headers: { 'cf-connecting-ip': 'slack:T1' },
    body: JSON.stringify({ question: QUESTION })
  })
  expect((await assistant({ req, profile })).status).toBe(429)
  expect(model).toHaveBeenCalledTimes(9)
})

test('a replayed signed command is answered once', async () => {
  const { slash, answerAs } = fixture()
  expect(await (await slash(HOOK, QUESTION, 'trigger-1')).json()).toMatchObject({ text: 'Working on it.' })
  expect(await (await slash(HOOK, QUESTION, 'trigger-1')).json()).toEqual({})
  expect(await (await slash(HOOK, QUESTION, 'trigger-2')).json()).toMatchObject({ text: 'Working on it.' })
  await Bun.sleep(0)
  expect(answerAs).toHaveBeenCalledTimes(2)
})

function interaction(
  member: string,
  value: string,
  action_id = 'approve',
  timestamp = NOW,
  blocks?: unknown[],
  messageTs = '1700000000.000001'
) {
  const payload = JSON.stringify({
    type: 'block_actions',
    user: { id: member },
    team: { id: 'T1' },
    channel: { id: 'C1' },
    response_url: HOOK,
    actions: [{ action_id, value }],
    ...(blocks ? { message: { ts: messageTs, blocks } } : {})
  })
  const req = signed(new URLSearchParams({ payload }).toString(), String(timestamp), true)
  return new Request(EVENTS.replace('events', 'interactions'), req)
}

test('Slack interactions require a fresh signed body within the same byte limit', async () => {
  const { deliver, slackFetch } = fixture()
  const bad = interaction('U1', 'a')
  bad.headers.delete('x-slack-signature')
  expect((await deliver(bad)).status).toBe(401)
  expect((await deliver(interaction('U1', 'a', 'approve', NOW - 301))).status).toBe(401)
  expect((await deliver(interaction('U1', 'x'.repeat(65536)))).status).toBe(413)
  expect(slackFetch).not.toHaveBeenCalled()
})

test('linked Slack proposals use the requester scope and only their still-linked click executes once', async () => {
  const booking = { ...STORIES[0]!.booking, salesOwner: profile.name }
  const snapshot = {
    meta: { referenceDate: '2026-09-18' },
    bookings: [booking, { ...booking, id: 'BK-9999', salesOwner: 'Other' }],
    applications: [],
    events: [],
    // A title a person typed: the one way a phone number still reaches a card.
    tasks: [booking.id, 'BK-9999'].map((bookingId) => ({
      id: `TASK-${bookingId}`,
      bookingId,
      title: 'Call +60 00-000 9001 <!channel>',
      ownerRole: 'sales_admin',
      ownerName: profile.name,
      dueOn: '2026-09-21',
      status: 'open'
    })),
    messages: [],
    playbooks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
  const rows = new Map<string, ActionRecord>()
  const links: Record<string, string> = { U1: profile.id, U2: profile.id }
  const updateTaskStatus = mock(async (id: string) => snapshot.tasks.find((task) => task.id === id))
  const decide = mock(
    async (id: string, actor: string, decision: string, _now: Date, _cutoff: Date, conversation: string) => {
      const row = rows.get(id)!
      if (row.requestedBy !== actor || row.conversation !== conversation) return { status: 'forbidden' }
      if (used.has(id)) return { status: 'used' }
      used.add(id)
      return { ...row, status: decision }
    }
  )
  const used = new Set<string>()
  const db = {
    snapshot: async () => snapshot,
    caseData: async () => snapshot,
    getBooking: async () => booking,
    updateTaskStatus,
    slackLinks: { list: async () => links, requester: async (id: string) => rows.get(id) },
    actions: {
      expire: async () => undefined,
      insert: async (row: ActionRecord) => rows.set(row.id, row),
      decide,
      finish: async () => undefined
    }
  } as unknown as AppOptions['db']
  const calls = [booking.id, 'BK-9999'].map((bookingId) => ({
    functionCall: { name: 'propose_complete_task', args: { taskId: `TASK-${bookingId}` } }
  }))
  const model = mock(async () =>
    Response.json({
      candidates: [{ content: { parts: calls.length ? calls.splice(0) : [{ text: 'Approve 000000-00-9001?' }] } }]
    })
  )
  const { event, deliver, post, slackFetch } = fixture({
    db,
    slackAnswerAs: undefined,
    assistant: { apiKey: 'test', fetchImpl: model as unknown as typeof fetch }
  })
  await event()
  await Bun.sleep(0)
  const blocks = post().body.blocks
  expect(blocks).toHaveLength(4)
  expect(blocks[0].text.text).toContain('[IC hidden]')
  expect(blocks[1].text.text).toContain('[phone hidden] &lt;!channel&gt;')
  expect(JSON.stringify(post().body)).not.toContain('000000-00-9001')
  expect(JSON.stringify(post().body)).not.toContain('+60 00-000 9001')
  const [id] = rows.keys()
  expect(rows.get(id!)).toMatchObject({
    requestedBy: profile.id,
    channel: 'slack',
    conversation: 'T1:U1',
    bookingId: booking.id
  })
  expect(blocks[2].elements).toMatchObject([
    { action_id: 'approve', style: 'primary', value: id },
    { action_id: 'cancel', value: id }
  ])
  await deliver(interaction('U2', id!))
  await Bun.sleep(0)
  expect(post(1).body).toMatchObject({ response_type: 'ephemeral', replace_original: false })
  delete links.U1
  await deliver(interaction('U1', id!))
  await Bun.sleep(0)
  expect(post(2).body.response_type).toBe('ephemeral')
  expect(decide).not.toHaveBeenCalled()
  links.U1 = profile.id
  const responses = await Promise.all([deliver(interaction('U1', id!)), deliver(interaction('U1', id!))])
  expect(responses.map((r) => r.status)).toEqual([200, 200])
  await Bun.sleep(0)
  expect(updateTaskStatus).toHaveBeenCalledTimes(1)
  expect(
    slackFetch.mock.calls.slice(3).filter(([, init]) => JSON.parse(String(init.body)).replace_original)
  ).toHaveLength(1)
  expect(slackFetch.mock.calls.slice(3).map(([url, init]) => [url, JSON.parse(String(init.body))])).toContainEqual([
    HOOK,
    { replace_original: true, text: 'Done, approved by ' + profile.name }
  ])
})

test('slash proposals stay ephemeral and Cancel closes the action without dispatch', async () => {
  const decide = mock(async () => ({ status: 'cancelled', kind: 'propose_add_task', args: {} }))
  const finish = mock()
  const db = {
    slackLinks: {
      list: async () => ({ U1: profile.id }),
      requester: async () => ({ requestedBy: profile.id, conversation: 'T1:U1' })
    },
    actions: { decide, finish }
  } as unknown as AppOptions['db']
  const { deliver, post, answerAs } = fixture({ db })
  answerAs.mockResolvedValueOnce({
    answer: ANSWER,
    actions: [
      { id: 'a', bookingId: 'BK-0001', title: 'Call buyer', summary: 'Call buyer', expiresAt: new Date().toISOString() }
    ]
  })
  const form = new URLSearchParams(command())
  form.set('team_id', 'T1')
  form.set('user_id', 'U1')
  await deliver(signed(form.toString(), String(NOW), true))
  await Bun.sleep(0)
  expect(post().body.response_type).toBe('ephemeral')
  expect(post().body.blocks[2].elements[1].action_id).toBe('cancel')
  await deliver(interaction('U1', 'a', 'cancel'))
  await Bun.sleep(0)
  expect(decide).toHaveBeenCalledWith('a', profile.id, 'cancelled', expect.any(Date), expect.any(Date), 'T1:U1')
  expect(finish).not.toHaveBeenCalled()
  expect(post(1).body).toEqual({ replace_original: true, text: 'Cancelled.' })
})

test('concurrent clicks on two buttons of one card keep both results and restore no buttons', async () => {
  const booking = { ...STORIES[0]!.booking, salesOwner: profile.name }
  const snapshot = {
    meta: { referenceDate: '2026-09-18' },
    bookings: [booking],
    applications: [],
    events: [],
    tasks: [],
    messages: [],
    playbooks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
  const args = {
    bookingId: booking.id,
    title: 'Call buyer',
    ownerName: profile.name,
    ownerRole: 'sales_admin',
    dueOn: '2026-09-21',
    action: 'call_buyer'
  }
  const rows = new Map(
    ['a', 'b'].map((id) => [
      id,
      {
        id,
        kind: 'propose_add_task',
        args,
        bookingId: booking.id,
        requestedBy: profile.id,
        channel: 'slack',
        conversation: 'T1:U1',
        createdAt: new Date()
      }
    ])
  )
  const used = new Set<string>()
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  const decide = mock(
    async (id: string, actor: string, decision: string, _now: Date, _cutoff: Date, conversation: string) => {
      if (id === 'a') await gate
      const row = rows.get(id)!
      if (row.requestedBy !== actor || row.conversation !== conversation) return { status: 'forbidden' }
      if (used.has(id)) return { status: 'used' }
      used.add(id)
      return { ...row, status: decision }
    }
  )
  const insertTask = mock(async (task: object) => task)
  const db = {
    snapshot: async () => snapshot,
    caseData: async () => snapshot,
    getBooking: async () => booking,
    insertTask,
    slackLinks: {
      list: async () => ({ U1: profile.id }),
      requester: async (id: string) => rows.get(id)
    },
    actions: { expire: async () => undefined, insert: async () => undefined, decide, finish: async () => undefined }
  } as unknown as AppOptions['db']
  const { deliver, post, slackFetch } = fixture({ db })
  const sectionBlock = (text: string) => ({ type: 'section', text: { type: 'mrkdwn', text } })
  const buttons = (value: string) => ({
    type: 'actions',
    elements: [
      { type: 'button', action_id: 'approve', value, text: { type: 'plain_text', text: 'Approve' } },
      { type: 'button', action_id: 'cancel', value, text: { type: 'plain_text', text: 'Cancel' } }
    ]
  })
  const card = [
    sectionBlock('Answer'),
    sectionBlock('Mortar wants to: First'),
    buttons('a'),
    sectionBlock('Mortar wants to: Second'),
    buttons('b'),
    sectionBlock('Footer')
  ]
  const responses = await Promise.all([
    deliver(interaction('U1', 'a', 'approve', NOW, card, '1700000000.000010')),
    deliver(interaction('U1', 'b', 'cancel', NOW, card, '1700000000.000010'))
  ])
  expect(responses.map((r) => r.status)).toEqual([200, 200])
  await Bun.sleep(0)
  expect(slackFetch).not.toHaveBeenCalled()
  expect(decide).toHaveBeenCalledTimes(1)
  release()
  for (let attempt = 0; attempt < 20 && slackFetch.mock.calls.length < 2; attempt++) await Bun.sleep(0)
  expect(slackFetch).toHaveBeenCalledTimes(2)
  expect(insertTask).toHaveBeenCalledTimes(1)
  const first = post(0).body
  const second = post(1).body
  expect(JSON.stringify(first.blocks)).toContain('Done, approved by ' + profile.name)
  expect(JSON.stringify(first.blocks)).toContain('"value":"b"')
  expect(JSON.stringify(first.blocks)).not.toContain('"value":"a"')
  const finalText = JSON.stringify(second.blocks)
  expect(finalText).toContain('Done, approved by ' + profile.name)
  expect(finalText).toContain('Cancelled.')
  expect(second.blocks.filter((b: { type: string }) => b.type === 'actions')).toEqual([])
  expect(second.text).toBe('Cancelled.')
})

test('a failed requester lookup answers ephemerally and never replaces the shared card', async () => {
  const decide = mock(async () => ({ status: 'approved', kind: 'propose_add_task', args: {} }))
  const db = {
    slackLinks: {
      list: async () => ({ U1: profile.id }),
      requester: mock(async () => {
        throw new Error('lookup failed SECRET')
      })
    },
    actions: { expire: async () => undefined, insert: async () => undefined, decide, finish: async () => undefined }
  } as unknown as AppOptions['db']
  const { deliver, post } = fixture({ db })
  const sectionBlock = (text: string) => ({ type: 'section', text: { type: 'mrkdwn', text } })
  const buttons = (value: string) => ({
    type: 'actions',
    elements: [{ type: 'button', action_id: 'approve', value, text: { type: 'plain_text', text: 'Approve' } }]
  })
  const card = [sectionBlock('Answer'), sectionBlock('Mortar wants to: First'), buttons('a'), buttons('b')]
  await deliver(interaction('U1', 'a', 'approve', NOW, card, '1700000000.000011'))
  await Bun.sleep(0)
  await Bun.sleep(0)
  expect(post(0).body).toEqual({
    response_type: 'ephemeral',
    replace_original: false,
    text: 'Could not run this action.'
  })
  expect(decide).not.toHaveBeenCalled()
  expect(JSON.stringify(post(0).body)).not.toContain('SECRET')
  expect(JSON.stringify(post(0).body)).not.toContain('blocks')
})

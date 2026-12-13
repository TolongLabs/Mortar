import { afterAll, expect, mock, spyOn, test } from 'bun:test'
import { createHmac } from 'node:crypto'
import { profileFor } from '@mortar/core'
import { createApp, type AppOptions } from '../app'
import { createAssistant } from '../assistant'
import { MAX_QUESTION_CHARS } from '../assistant/guardrails'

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
const FOOTER = '_From Mortar data. Nothing in Mortar was changed._'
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
      '000000-00-1234 +60 00-000 1234 [BK-0001](/bookings/BK-0001) 012-345 6789 0123456789 000000001234 000000 00 1234 <!channel>'
  })
  await Bun.sleep(0)
  expect(slackFetch).toHaveBeenCalledTimes(1)
  const { url, init, body } = post()
  expect(url).toBe('https://slack.com/api/chat.postMessage')
  expect(init.method).toBe('POST')
  expect(init.signal).toBeInstanceOf(AbortSignal)
  expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${botToken}`)
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')
  expect(body).toEqual({
    channel: 'C1',
    thread_ts: '10.01',
    text: `[IC hidden] [phone hidden] BK-0001 [phone hidden] [phone hidden] [IC hidden] [IC hidden] &lt;!channel&gt;\n${FOOTER}`
  })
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

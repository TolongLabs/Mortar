/** The streamed reply: reading Anthropic's events, and what the stream route releases from them. */
import { describe, expect, test } from 'bun:test'
import type { Snapshot, StaffProfile } from '@mortar/core'
import type { ActionRecord, Database } from '../../../db/index'
import { createActions } from '../actions'
import { createAssistant, type AssistantStreamEvent } from '../index'
import { callModel, modelTarget, TOO_SLOW, type ModelCall } from '../model'

type Event = Record<string, unknown>
/** A step of a scripted reply: an event to send, or a wait before the next one. */
type Step = Event | Promise<void>

const start: Event = { type: 'message_start', message: { content: [] } }
const textStart = (index: number): Event => ({
  type: 'content_block_start',
  index,
  content_block: { type: 'text', text: '' }
})
const toolStart = (index: number, name: string): Event => ({
  type: 'content_block_start',
  index,
  content_block: { type: 'tool_use', id: `toolu_${index}`, name, input: {} }
})
const delta = (index: number, text: string): Event => ({
  type: 'content_block_delta',
  index,
  delta: { type: 'text_delta', text }
})
const json = (index: number, partial_json: string): Event => ({
  type: 'content_block_delta',
  index,
  delta: { type: 'input_json_delta', partial_json }
})
const blockStop = (index: number): Event => ({ type: 'content_block_stop', index })
const stop = (stop_reason: string): Event[] => [
  { type: 'message_delta', delta: { stop_reason } },
  { type: 'message_stop' }
]
const words = (...pieces: string[]): Step[] => [start, textStart(0), ...pieces.map((p) => delta(0, p))]
const said = (...pieces: string[]): Step[] => [...words(...pieces), blockStop(0), ...stop('end_turn')]
const toolCall = (name: string, args: unknown, index = 0): Step[] => [
  toolStart(index, name),
  json(index, ''),
  json(index, JSON.stringify(args)),
  blockStop(index),
  ...stop('tool_use')
]
const LOOK: Step[] = [start, ...toolCall('find_bookings', {})]

const wire = (event: Event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
const bytes = (text: string) => new TextEncoder().encode(text)

/** A stand-in for the API: one scripted reply for each call, ended by the request's signal as `fetch` is. */
function upstream(...replies: Step[][]) {
  const seen = {
    bodies: [] as Record<string, unknown>[],
    suggestionBodies: [] as Record<string, unknown>[],
    signals: [] as AbortSignal[],
    cancelled: 0
  }
  const fetchImpl = (async (_url: unknown, init: RequestInit) => {
    const parsed = JSON.parse(String(init.body)) as Record<string, unknown>
    if (parsed.output_config) {
      seen.suggestionBodies.push(parsed)
      return Response.json({
        content: [{ type: 'text', text: JSON.stringify({ questions: [] }) }],
        stop_reason: 'end_turn'
      })
    }
    seen.bodies.push(parsed)
    seen.signals.push(init.signal!)
    const steps = [...replies[seen.bodies.length - 1]!]
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        init.signal!.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')))
      },
      async pull(controller) {
        for (let step = steps.shift(); step; step = steps.shift()) {
          if (step instanceof Promise) await step
          else return controller.enqueue(bytes(wire(step)))
        }
        // Left open: a reply ends at `message_stop`, not at the end of the body.
        if (replies[seen.bodies.length - 1]!.some((s) => !(s instanceof Promise) && s.type === 'message_stop')) return
        controller.close()
      },
      cancel() {
        seen.cancelled += 1
      }
    })
    return new Response(body)
  }) as unknown as typeof fetch
  return { seen, fetchImpl }
}

const target = modelTarget({ provider: 'anthropic', apiKey: 'test' })!
const call: ModelCall = {
  systemInstruction: 'You are Mortar.',
  contents: [{ role: 'user', parts: [{ text: 'Hello' }] }],
  tools: [],
  signal: AbortSignal.timeout(5_000)
}

/** Every event kind the reader meets, with characters of two, three and four bytes. */
const RECORDED: Event[] = [
  start,
  textStart(0),
  { type: 'ping' },
  delta(0, 'Checking José’s 文件 '),
  delta(0, '\u{1F4C4}.'),
  blockStop(0),
  textStart(1),
  delta(1, 'One moment.'),
  blockStop(1),
  toolStart(2, 'find_bookings'),
  json(2, ''),
  json(2, '{"text": "林'),
  json(2, '伟豪"}'),
  blockStop(2),
  { type: 'something_new' },
  ...stop('tool_use')
]

async function read(chunks: Uint8Array[]) {
  const pieces: string[] = []
  const fetchImpl = (async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk)
          controller.close()
        }
      })
    )) as unknown as typeof fetch
  const response = await callModel(target, { ...call, fetchImpl, onText: (piece) => pieces.push(piece) })
  return { pieces, response }
}

describe('reading the streamed reply', () => {
  const recorded = bytes(RECORDED.map(wire).join(''))
  const expected = {
    pieces: ['Checking José’s 文件 ', '\u{1F4C4}.', ' One moment.'],
    response: {
      candidates: [
        {
          content: {
            parts: [
              { text: 'Checking José’s 文件 \u{1F4C4}.' },
              { text: 'One moment.' },
              { functionCall: { id: 'toolu_2', name: 'find_bookings', args: { text: '林伟豪' } } }
            ]
          },
          finishReason: 'tool_use'
        }
      ]
    }
  }

  test('gives the same events wherever the bytes are split', async () => {
    expect(await read([recorded])).toEqual(expected)
    for (let i = 1; i < recorded.length; i++)
      expect(await read([recorded.slice(0, i), recorded.slice(i)])).toEqual(expected)
    expect(await read(Array.from(recorded, (byte) => new Uint8Array([byte])))).toEqual(expected)
  })

  const run = async (reply: Step[]) => {
    const api = upstream(reply)
    const result = await callModel(target, { ...call, fetchImpl: api.fetchImpl, onText: () => {} }).catch(
      (e: Error) => e.message
    )
    return { result, ...api.seen }
  }

  test('a refusal is no answer, and a call cut off by the token cap never runs', async () => {
    expect((await run([...words('partial'), ...stop('refusal')])).result).toEqual({
      promptFeedback: { blockReason: 'refusal' }
    })
    const half = [start, toolStart(0, 'propose_add_task'), json(0, '{"bookingId": "BK-'), ...stop('max_tokens')]
    expect((await run(half)).result).toEqual({})
  })

  test('an error event fails the call, names only its kind, and ends the request', async () => {
    const error = { type: 'error', error: { type: 'overloaded_error', message: 'Test Buyer 9001' } }
    const failed = await run([...words('partial'), error, new Promise<void>(() => {})])
    expect(failed.result).toBe('anthropic stream overloaded_error')
    expect(failed.cancelled).toBe(1)
  })

  test('a reply that stops short is a failure', async () => {
    expect((await run(words('partial'))).result).toBe('anthropic stream ended early')
  })

  test('only a caller that asks for pieces is sent a stream', async () => {
    const api = upstream(said('Hello'))
    await callModel(target, { ...call, fetchImpl: api.fetchImpl, onText: () => {} })
    expect(api.seen.bodies[0]!.stream).toBe(true)
    const plain = upstream([])
    await callModel(target, { ...call, fetchImpl: plain.fetchImpl }).catch(() => {})
    expect(plain.seen.bodies[0]).not.toHaveProperty('stream')
  })

  test('the deadline reads as too slow', async () => {
    const api = upstream([...words('partial'), new Promise<void>(() => {})])
    const signal = AbortSignal.timeout(50)
    const failed = await callModel(target, { ...call, signal, fetchImpl: api.fetchImpl, onText: () => {} }).catch(
      (e: Error) => e.message
    )
    expect(failed).toBe(TOO_SLOW)
  })
})

const PROFILE: StaffProfile = { id: 'manager', name: 'Robert Khoo', persona: 'manager' }
const NAME = 'Raymond Tan Wei Hong'
const BOOKING = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: { name: NAME, ic: '000000-00-9001', phone: '+60 00-000 9001' },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}
const TASK = {
  bookingId: 'BK-9001',
  title: 'Call the buyer',
  action: 'call_buyer',
  ownerRole: 'sales_admin',
  dueOn: '2026-09-21'
}
const QUESTION = `What is BK-9001 waiting on for ${NAME}?`

function assistantOn(fetchImpl: typeof fetch, options: { timeoutMs?: number; provider?: 'anthropic' | 'gemini' } = {}) {
  const rows = new Map<string, string>()
  const db = {
    async snapshot() {
      return {
        meta: { referenceDate: '2026-09-18' },
        bookings: [BOOKING],
        applications: [],
        events: [],
        tasks: [],
        messages: [],
        extractions: [],
        signals: [],
        nextActions: [],
        playbooks: []
      } as unknown as Snapshot
    },
    actions: {
      async expire() {},
      async insert({ id }: ActionRecord) {
        rows.set(id, 'pending')
      },
      async decide(id: string, _actor: string, decision: string) {
        rows.set(id, decision)
      },
      async finish() {}
    }
  } as unknown as Database
  const now = () => new Date('2026-09-18T04:00:00Z')
  const actions = createActions(db, now, async () => new Response())
  const assistant = createAssistant({ db, apiKey: 'test', provider: 'anthropic', actions, fetchImpl, ...options })
  return { assistant, rows }
}

const request = (path: string, signal?: AbortSignal) =>
  new Request(`http://test${path}`, {
    method: 'POST',
    signal,
    body: JSON.stringify({ question: QUESTION, conversation: 'chat' })
  })

/** The route's events one at a time, so a test can see what has arrived before the reply goes on. */
async function open(
  assistant: ReturnType<typeof assistantOn>['assistant'],
  signal?: AbortSignal,
  req = request('/api/assistant/stream', signal)
) {
  const response = await assistant.stream!({ req, profile: PROFILE })
  const reader = response.body!.getReader()
  const events: AssistantStreamEvent[] = []
  const next = async () => {
    const { value, done } = await reader.read()
    if (done) return null
    const event = JSON.parse(new TextDecoder().decode(value).slice(6)) as AssistantStreamEvent
    events.push(event)
    return event
  }
  const until = async (type: AssistantStreamEvent['type']) => {
    for (let e = await next(); e; e = await next()) if (e.type === type) return e
    throw new Error(`no ${type}`)
  }
  const rest = async () => {
    while (await next());
    return events
  }
  return { response, reader, events, next, until, rest }
}
const ask = async (...replies: Step[][]) => (await open(assistantOn(upstream(...replies).fetchImpl).assistant)).rest()

/** What the page holds after these events. */
const held = (events: AssistantStreamEvent[]) =>
  events.reduce((text, e) => (e.type === 'delta' ? text + e.text : e.type === 'reset' ? '' : text), '')
const answerIn = (events: AssistantStreamEvent[]) => {
  const found = events.find((e) => e.type === 'answer')
  return found?.type === 'answer' ? found.answer.answer : null
}
const kinds = (events: AssistantStreamEvent[]) => events.map((e) => e.type)
const later = () => {
  let go = () => {}
  const wait = new Promise<void>((resolve) => (go = resolve))
  return { wait, go }
}
const never = new Promise<void>(() => {})

const CLAIM = "I've proposed it, it is waiting on the card."
const PROPOSE: Step[] = [start, ...toolCall('propose_add_task', TASK)]
const MADE = 'The task is waiting for your approval.'

test('a question that names a shape is asked once more when nothing was drawn, and only once', async () => {
  const memo: Step[] = [start, ...toolCall('show_document', { form: 'memo', title: 'Handover', body: 'Call Gin.' })]
  const asking = (question: string) =>
    new Request('http://test/api/assistant/stream', { method: 'POST', body: JSON.stringify({ question }) })
  const run = async (question: string, ...replies: Step[][]) => {
    const api = upstream(...replies)
    const events = await (await open(assistantOn(api.fetchImpl).assistant, undefined, asking(question))).rest()
    return { events, bodies: api.seen.bodies }
  }
  const drawn = await run('Write me a memo', said('The memo is ready.'), memo, said('Check the date.'))
  expect(JSON.stringify(drawn.bodies[1]!.messages)).toContain('Nothing was drawn')
  expect(kinds(drawn.events)).toContain('block')
  expect(answerIn(drawn.events)).toBe('Check the date.')
  expect(JSON.stringify(drawn.events)).not.toContain('memo is ready')
  const never = await run('Write me a memo', said('It is ready.'), said('Who is it for?'))
  expect(never.bodies).toHaveLength(2)
  expect(answerIn(never.events)).toBe('Who is it for?')
  const bad: Step[] = [start, ...toolCall('show_document', { form: 'memo', title: 'Handover', body: '' })]
  const refused = await run('Write me a memo', bad, said('In words, then.'), memo, said('Check the date.'))
  expect(answerIn(refused.events)).toBe('Check the date.')
  expect((await run('Which bank is slowest?', said('Apex Bank.'))).bodies).toHaveLength(1)
})

describe('an answer that claims a card nobody made', () => {
  const run = async (...replies: Step[][]) => {
    const api = upstream(...replies)
    const { assistant, rows } = assistantOn(api.fetchImpl)
    const events = await (await open(assistant)).rest()
    return { events, rows, bodies: api.seen.bodies }
  }

  test('is asked once more, and the real call gets its card and keeps its sentence', async () => {
    const { events, rows, bodies } = await run(said(CLAIM), PROPOSE, said(MADE))
    expect(bodies).toHaveLength(3)
    expect(JSON.stringify(bodies[1]!.messages)).toContain('No card exists')
    expect([...rows.values()]).toEqual(['pending'])
    expect(answerIn(events)).toBe(MADE)
    expect(held(events)).toBe(MADE)
    // Held until the round ended, so the false words were never sent at all.
    expect(JSON.stringify(events)).not.toContain('proposed it')
  })

  test('twice gives the plain fallback and no third call', async () => {
    const { events, rows, bodies } = await run(said(CLAIM), said(CLAIM))
    expect(bodies).toHaveLength(2)
    expect(rows.size).toBe(0)
    expect(answerIn(events)).toStartWith("Mortar's data does not hold the answer")
    expect(held(events)).toBe(answerIn(events)!)
  })

  test('is taken back off the stream before it is asked again', async () => {
    const { events } = await run(LOOK, said('Gin owes 4 papers. ', CLAIM), said('No change was made.'))
    expect(kinds(events).slice(2)).toEqual(['delta', 'reset', 'delta', 'answer'])
    expect(JSON.stringify(events)).not.toContain('proposed it')
    expect(held(events)).toBe('No change was made.')
    expect(answerIn(events)).toBe('No change was made.')
  })

  test('repeated after the reminder never reaches the page in part either', async () => {
    const { events } = await run(said(CLAIM), said('It is waiting for your ', 'approval.'))
    expect(JSON.stringify(events)).not.toContain('waiting for your')
    expect(held(events)).toStartWith("Mortar's data does not hold the answer")
  })

  test('in the last round is still asked again', async () => {
    const { events, rows, bodies } = await run(LOOK, LOOK, LOOK, said(CLAIM), PROPOSE, said(MADE))
    expect(bodies).toHaveLength(6)
    expect([...rows.values()]).toEqual(['pending'])
    expect(held(events)).toBe(MADE)
  })

  test('may say a document is on the card once one is shown, but not that an approval waits', async () => {
    const memo: Step[] = [start, ...toolCall('show_document', { form: 'memo', title: 'Handover', body: 'Call Gin.' })]
    const shown = await run(memo, said('The memo is on the card.'))
    expect(shown.bodies).toHaveLength(2)
    expect(answerIn(shown.events)).toBe('The memo is on the card.')
    for (const claim of [
      MADE,
      'The task is on the card for your approval.',
      'The memo and the task are on the card.',
      'The memo and the reminder are on the card.',
      'The memo follow-up is on the card.'
    ]) {
      const claimed = await run(memo, said(claim), said('Check the memo first.'))
      expect(claimed.bodies).toHaveLength(3)
      expect(answerIn(claimed.events)).toBe('Check the memo first.')
    }
  })

  test('after a proposal the tool refused is not believed either', async () => {
    const refused: Step[] = [start, ...toolCall('propose_add_task', { ...TASK, bookingId: 'BK-7777' })]
    const { events, rows, bodies } = await run(refused, said(CLAIM), said(CLAIM))
    expect(bodies).toHaveLength(3)
    expect(rows.size).toBe(0)
    expect(held(events)).toStartWith("Mortar's data does not hold the answer")
  })

  test.each([
    'It is waiting for your approval.',
    'It is awaiting your approval.',
    'That is pending your approval.',
    'The details are on the card.',
    'I put up a card for it.',
    'I\u2019ve proposed the task.',
    'I am proposing the task.',
    'It is waiting for **your approval**.',
    'Nothing else changed, it is on the card.',
    'I did not change the date but it is on the card.',
    'Nothing changed and it is on the card.'
  ])('is caught when it reads "%s"', async (claim) => {
    const { bodies } = await run(said(claim), said('No change was made.'))
    expect(bodies).toHaveLength(2)
  })

  test.each([
    'Nothing is waiting for your approval.',
    'No task is pending your approval.',
    "It isn't on the card.",
    'I have **proposed** nothing.'
  ])('is not seen in the denial "%s"', async (denial) => {
    const { events, bodies } = await run(LOOK, said(denial))
    expect(bodies).toHaveLength(2)
    expect(held(events)).toBe(denial)
    expect(answerIn(events)).toBe(denial)
  })

  test('is caught where the person can propose nothing, as in an unlinked Slack question', async () => {
    const replies = [CLAIM, CLAIM]
    const fetchImpl = (async () =>
      Response.json({
        content: [{ type: 'text', text: replies.shift() }],
        stop_reason: 'end_turn'
      })) as unknown as typeof fetch
    const { assistant } = assistantOn(fetchImpl)
    const answered = await assistant.answerAs(PROFILE, QUESTION, 'slack:test')
    expect(answered).toEqual({ answer: expect.stringContaining('does not hold the answer') })
    expect(replies).toHaveLength(0)
  })
})

describe('what the stream route releases', () => {
  test('before any tool has returned, the text is held until the round ends and sent whole', async () => {
    const api = upstream(said('Which booking ', 'do you mean?'))
    const events = await (await open(assistantOn(api.fetchImpl).assistant)).rest()
    expect(kinds(events)).toEqual(['delta', 'answer'])
    expect(held(events)).toBe(answerIn(events)!)
    expect(answerIn(events)).toBe('Which booking do you mean?')
  })

  test('after a tool has returned, each piece arrives before the reply ends', async () => {
    const more = later()
    const end = later()
    const api = upstream(LOOK, [
      ...words('BK-9001 waits '),
      more.wait,
      delta(0, 'on a payslip.'),
      end.wait,
      ...stop('end_turn')
    ])
    const stream = await open(assistantOn(api.fetchImpl).assistant)
    expect(await stream.until('delta')).toEqual({ type: 'delta', text: 'BK-9001 waits' })
    more.go()
    expect(await stream.next()).toEqual({ type: 'delta', text: ' on a payslip.' })
    end.go()
    const events = await stream.rest()
    expect(kinds(events)).toEqual(['tool_call', 'tool_result', 'delta', 'delta', 'answer'])
    expect(held(events)).toBe(answerIn(events)!)
    expect(events.map((e) => e.type)).not.toContain('reset')
  })

  test('the pieces join to the trimmed answer across text blocks and the cut-short line', async () => {
    const events = await ask(LOOK, [
      ...words('  \n', 'First line.  ', '\n', 'Second ', ' '),
      blockStop(0),
      textStart(1),
      delta(1, 'Third.  '),
      ...stop('max_tokens')
    ])
    expect(answerIn(events)).toBe('First line.  \nSecond   Third. This answer was cut short.')
    expect(held(events)).toBe(answerIn(events)!)
  })

  test('an ending the gate held back is still said', async () => {
    // The last "an" could go on to be a token, so it is only released once the reply has ended.
    const events = await ask(LOOK, said('It waits on the ', 'loan'))
    expect(answerIn(events)).toBe('It waits on the loan')
    expect(held(events)).toBe('It waits on the loan')
  })

  test('words ahead of a tool call are taken back', async () => {
    const events = await ask(
      LOOK,
      [...words('Let me look again.'), blockStop(0), ...toolCall('find_bookings', {}, 1)],
      said('BK-9001 waits on a payslip.')
    )
    expect(kinds(events)).toEqual([
      'tool_call',
      'tool_result',
      'delta',
      'reset',
      'tool_call',
      'tool_result',
      'delta',
      'answer'
    ])
    expect(held(events)).toBe(answerIn(events)!)
  })

  test('a refusal after some text takes it back, then gives the usual answer', async () => {
    const events = await ask(LOOK, [...words('BK-9001 is '), ...stop('refusal')])
    expect(kinds(events).slice(2)).toEqual(['delta', 'reset', 'delta', 'answer'])
    expect(answerIn(events)).toStartWith("Mortar's data does not hold the answer")
    expect(held(events)).toBe(answerIn(events)!)
  })

  test.each([
    ['an error', { type: 'error', error: { type: 'overloaded_error' } }, 30_000],
    ['the deadline', never, 150]
  ] as const)('%s after some text takes it back, then reports the failure', async (_what, step, timeoutMs) => {
    const api = upstream(LOOK, [...words('BK-9001 is '), step])
    const events = await (await open(assistantOn(api.fetchImpl, { timeoutMs }).assistant)).rest()
    expect(kinds(events).slice(2)).toEqual(['delta', 'reset', 'error'])
    expect(held(events)).toBe('')
  })

  test('a token, a name and a booking id split across pieces never show raw', async () => {
    const text = 'Ask [NAME_1] about BK-7777 and [PHONE_9], then NAME_1 about BK-9001.'
    const events = await ask(LOOK, said(...text))
    let shown = ''
    for (const event of events) {
      if (event.type !== 'delta') continue
      shown += event.text
      expect(shown).not.toMatch(/\[(?!unavailable)|NAME|PHONE|BK-7/)
    }
    expect(shown).toBe(`Ask ${NAME} about [unavailable booking] and hidden, then ${NAME} about BK-9001.`)
    expect(answerIn(events)).toBe(shown)
  })

  test.each(['the request is aborted', 'the reader cancels'])(
    'when %s mid-stream, the model call ends, nothing more is sent and no proposal waits',
    async (how) => {
      const leave = new AbortController()
      const api = upstream([start, ...toolCall('propose_add_task', TASK)], [...words('I have proposed '), never])
      const { assistant, rows } = assistantOn(api.fetchImpl)
      const stream = await open(assistant, leave.signal)
      await stream.until('delta')
      expect([...rows.values()]).toEqual(['pending'])
      const sent = stream.events.length
      if (how === 'the reader cancels') await stream.reader.cancel()
      else leave.abort()
      expect((await stream.rest()).length).toBe(sent)
      await Bun.sleep(10)
      expect(api.seen.signals[1]!.aborted).toBe(true)
      expect([...rows.values()]).toEqual(['cancelled'])
    }
  )

  test('the response tells a proxy not to hold the events', async () => {
    const stream = await open(assistantOn(upstream(said('Hello')).fetchImpl).assistant)
    expect(stream.response.headers.get('cache-control')).toBe('no-cache, no-transform')
    expect(stream.response.headers.get('x-accel-buffering')).toBe('no')
    await stream.rest()
  })

  test('a provider that does not stream sends its whole text as one piece', async () => {
    const text = 'Ask [NAME_1] about BK-7777.'
    const replies = [{ functionCall: { name: 'find_bookings', args: {} } }, { text }]
    const fetchImpl = (async (_url: unknown, init: RequestInit) => {
      const parsed = JSON.parse(String(init.body)) as { generationConfig?: { responseMimeType?: string } }
      if (parsed.generationConfig?.responseMimeType === 'application/json') {
        return Response.json({ candidates: [{ content: { parts: [{ text: '{"questions":[]}' }] } }] })
      }
      return Response.json({ candidates: [{ content: { parts: [replies.shift()] } }] })
    }) as unknown as typeof fetch
    const events = await (await open(assistantOn(fetchImpl, { provider: 'gemini' }).assistant)).rest()
    expect(kinds(events)).toEqual(['tool_call', 'tool_result', 'delta', 'answer'])
    expect(held(events)).toBe(`Ask ${NAME} about [unavailable booking].`)
    expect(answerIn(events)).toBe(held(events))
  })

  test('the posted route and Slack still ask for, and give, one whole answer', async () => {
    const bodies: Record<string, unknown>[] = []
    const fetchImpl = (async (_url: unknown, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return Response.json({ content: [{ type: 'text', text: 'One whole answer.' }], stop_reason: 'end_turn' })
    }) as unknown as typeof fetch
    const { assistant } = assistantOn(fetchImpl)
    const posted = await assistant({ req: request('/api/assistant'), profile: PROFILE })
    expect(await posted.json()).toEqual({ answer: 'One whole answer.', citations: [] })
    expect(await assistant.answerAs(PROFILE, QUESTION, 'slack:test')).toEqual({ answer: 'One whole answer.' })
    expect(bodies).toHaveLength(2)
    for (const body of bodies) expect(body).not.toHaveProperty('stream')
  })
})

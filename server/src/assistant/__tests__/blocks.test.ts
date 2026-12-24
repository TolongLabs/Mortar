/** Web-only answer blocks: show_buyer_message tool, scope, dedupe, reset, Stop, and door isolation. */
import { describe, expect, test } from 'bun:test'
import {
  ANALYSIS_NAMES,
  DEFAULT_SEED,
  DEMO_PROFILES,
  FORECAST_CARD_QUESTIONS,
  REFERENCE_DATE,
  STORIES,
  USUAL_PAPERS,
  analyse,
  forecastInsights,
  generate,
  monthName,
  papersRequestDraft,
  projectPace,
  scopeSnapshot,
  summarizeCases,
  usualPapers,
  weeklySignings,
  type Booking,
  type CaseEvent,
  type ForecastModel,
  type Snapshot,
  type StaffProfile
} from '@mortar/core'
import type { Database } from '../../../db/index'
import { accessFor, readAgentKeys } from '../../agent-keys'
import { createMcpRoute } from '../../mcp'
import { createAssistant, type AssistantStreamEvent } from '../index'
import { runTool, TOOL_DECLARATIONS } from '../tools'

const SALES_A: StaffProfile = DEMO_PROFILES.find((p) => p.id === 'sales-nurul-aina')!
const SALES_B: StaffProfile = DEMO_PROFILES.find((p) => p.id === 'sales-farah-izzati')!
const MANAGER: StaffProfile = DEMO_PROFILES.find((p) => p.id === 'manager')!

const BOOKING_A: Booking = {
  id: 'BK-9009',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-15',
  buyer: {
    name: 'Gin Tan Jia Yi',
    ic: '000000-00-9009',
    phone: '+60 00-000 9009',
    age: 32,
    grossMonthlyIncomeRm: 9000,
    monthlyCommitmentsRm: 1500,
    propertiesOwned: 0
  },
  financing: 'bank_loan',
  salesOwner: SALES_A.name,
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates',
  createdAt: '2026-09-15T09:00:00+08:00'
}

const BOOKING_B: Booking = {
  ...BOOKING_A,
  id: 'BK-9010',
  unit: 'B-08-02',
  buyer: { ...BOOKING_A.buyer, name: 'Kelvin Lim Wei', ic: '000000-00-9010', phone: '+60 00-000 9010' },
  salesOwner: SALES_B.name
}

const BOOKING_COMPLETE: Booking = {
  ...BOOKING_A,
  id: 'BK-9011',
  unit: 'C-04-01',
  buyer: { ...BOOKING_A.buyer, name: 'Mei Ling Tan', ic: '000000-00-9011', phone: '+60 00-000 9011' }
}

const EVENTS_A: CaseEvent[] = [
  {
    id: 'EV-1',
    bookingId: 'BK-9009',
    track: 'sales',
    kind: 'booked',
    applicationId: null,
    messageId: null,
    document: null,
    note: null,
    occurredAt: '2026-09-15T09:00:00+08:00',
    recordedAt: '2026-09-15T09:00:00+08:00',
    source: 'staff',
    status: 'confirmed',
    reportedBy: SALES_A.name,
    verifiedBy: SALES_A.name
  },
  {
    id: 'EV-2',
    bookingId: 'BK-9009',
    track: 'loan',
    kind: 'documents_received',
    applicationId: null,
    messageId: null,
    document: 'ic_copy',
    note: null,
    occurredAt: '2026-09-15T10:00:00+08:00',
    recordedAt: '2026-09-15T10:00:00+08:00',
    source: 'staff',
    status: 'confirmed',
    reportedBy: SALES_A.name,
    verifiedBy: SALES_A.name
  }
]

const EVENTS_COMPLETE: CaseEvent[] = USUAL_PAPERS.map((document, i) => ({
  id: `EV-C-${i}`,
  bookingId: 'BK-9011',
  track: 'loan',
  kind: 'documents_received',
  applicationId: null,
  messageId: null,
  document,
  note: null,
  occurredAt: '2026-09-15T10:00:00+08:00',
  recordedAt: '2026-09-15T10:00:00+08:00',
  source: 'staff',
  status: 'confirmed',
  reportedBy: SALES_A.name,
  verifiedBy: SALES_A.name
}))

const SNAPSHOT: Snapshot = {
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null },
  bookings: [BOOKING_A, BOOKING_B, BOOKING_COMPLETE],
  applications: [],
  events: [...EVENTS_A, ...EVENTS_COMPLETE],
  tasks: [],
  messages: [],
  extractions: [],
  signals: [],
  nextActions: [],
  playbooks: []
}

function makeDb(onSnapshot?: () => void, snap: Snapshot = SNAPSHOT) {
  return {
    async snapshot() {
      onSnapshot?.()
      return snap
    },
    async getBooking(id: string) {
      return snap.bookings.find((b) => b.id === id) ?? null
    },
    async caseData() {
      return snap
    }
  } as unknown as Database
}

const DRAWN_AT = new Date('2026-12-22T07:10:00Z')

const FORECAST_MODEL: ForecastModel = {
  version: 1,
  asOf: REFERENCE_DATE,
  refreshedAt: '2026-09-18T00:00:00+08:00',
  nextRefreshAt: '2026-09-25T00:00:00+08:00',
  overall: { signed: 12, resolved: 20 },
  stages: [{ stage: 'booked', signed: 12, resolved: 20 }],
  groups: { '0:0': { signed: 12, resolved: 20 } }
}

type ToolCall = { name: string; args: Record<string, unknown> }
type Turn = { text?: string; calls?: ToolCall[] }

function mockGemini(turns: Turn[]) {
  const bodies: {
    systemInstruction: { parts: { text: string }[] }
    tools?: { functionDeclarations: { name: string }[] }[]
    contents: unknown[]
  }[] = []
  let i = 0
  const fetchImpl = (async (_url: unknown, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    const turn = turns[Math.min(i++, turns.length - 1)]!
    const parts = [
      ...(turn.text ? [{ text: turn.text }] : []),
      ...(turn.calls ?? []).map((c) => ({ functionCall: { name: c.name, args: c.args } }))
    ]
    return Response.json({ candidates: [{ content: { parts } }] })
  }) as unknown as typeof fetch
  return { bodies, fetchImpl }
}

async function readStream(response: Response): Promise<AssistantStreamEvent[]> {
  const text = await response.text()
  return text
    .split('\n\n')
    .map((chunk) => chunk.split('\n').find((line) => line.startsWith('data: ')))
    .filter((line): line is string => Boolean(line))
    .map((line) => JSON.parse(line.slice(6)) as AssistantStreamEvent)
}

function toolResponseText(body: { contents: unknown[] }, name: string): string | undefined {
  for (const content of body.contents as {
    parts?: { functionResponse?: { name: string; response: { result: string } } }[]
  }[]) {
    for (const part of content.parts ?? []) {
      if (part.functionResponse?.name === name) return part.functionResponse.response.result
    }
  }
  return undefined
}

function expectedDraft(bookingId: string) {
  const booking = SNAPSHOT.bookings.find((b) => b.id === bookingId)!
  const summary = summarizeCases(SNAPSHOT, REFERENCE_DATE).find((c) => c.bookingId === bookingId)!
  const needed = usualPapers(
    booking,
    summary,
    SNAPSHOT.events.filter((e) => e.bookingId === bookingId)
  )
    .filter((p) => p.state === 'needed')
    .map((p) => p.document)
  return {
    en: papersRequestDraft(booking, needed, 'en')!.text,
    ms: papersRequestDraft(booking, needed, 'ms')!.text
  }
}

describe('show_buyer_message web-only block tool', () => {
  test('is built from papersRequestDraft and usualPapers, ignores extra args, and hides text from the model', async () => {
    const model = mockGemini([
      {
        calls: [
          { name: 'get_case', args: { bookingId: 'BK-9009' } },
          {
            name: 'show_buyer_message',
            args: {
              bookingId: 'bk-9009',
              text: 'Injected text',
              message: 'Another override',
              papers: ['ic_copy'],
              language: 'ms',
              buyerName: 'Wrong Name'
            }
          }
        ]
      },
      { text: 'Here is the request for BK-9009.' }
    ])
    const assistant = createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: model.fetchImpl })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Which papers does BK-9009 still need?' })
      }),
      profile: SALES_A
    })
    const events = await readStream(res)
    const prompt = model.bodies[0]!.systemInstruction.parts[0]!.text
    expect(prompt).toContain('show_buyer_message({bookingId})')
    expect(prompt).toContain('same round as get_case')

    const offered = model.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)
    expect(offered).toContain('show_buyer_message')

    const expected = expectedDraft('BK-9009')
    const blockEvents = events.filter((e) => e.type === 'block')
    expect(blockEvents).toEqual([
      { type: 'block', block: { kind: 'buyer_message', bookingId: 'BK-9009', en: expected.en, ms: expected.ms } }
    ])
    const answerEvent = events.find((e) => e.type === 'answer')
    // The block has its own event; the answer does not carry it a second time.
    expect(answerEvent?.type === 'answer' && 'blocks' in answerEvent.answer).toBe(false)

    const toolText = toolResponseText(model.bodies[1]!, 'show_buyer_message')!
    expect(toolText).toContain('BK-9009')
    expect(toolText).not.toContain('Injected text')
    expect(toolText).not.toContain('following up on unit')
    expect(toolText).not.toContain('For your loan')
  })

  test('shows no block for a booking outside access or with no missing papers', async () => {
    const model = mockGemini([
      {
        calls: [
          { name: 'show_buyer_message', args: { bookingId: 'BK-9010' } },
          { name: 'show_buyer_message', args: { bookingId: 'BK-9011' } }
        ]
      },
      { text: 'No message was shown.' }
    ])
    const assistant = createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: model.fetchImpl })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Show messages for BK-9010 and BK-9011' })
      }),
      profile: SALES_A
    })
    const events = await readStream(res)
    expect(events.filter((e) => e.type === 'block')).toEqual([])
    const answerEvent = events.find((e) => e.type === 'answer')
    expect(answerEvent?.type).toBe('answer')

    const lastContent = model.bodies[1]!.contents[model.bodies[1]!.contents.length - 1] as {
      parts: { functionResponse: { response: { result: string } } }[]
    }
    const responses = lastContent.parts.map((p) => p.functionResponse.response.result)
    expect(responses[0]).toBe('That booking is not available. No message was shown.')
    expect(responses[1]).toBe('No paper is missing for this booking. No message was shown.')
  })

  test('keeps one block per kind and booking, and survives a word reset', async () => {
    const sse = (events: Record<string, unknown>[]) =>
      new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''))
    const tool = (index: number, name: string, args: Record<string, unknown>) => [
      { type: 'content_block_start', index, content_block: { type: 'tool_use', id: `t_${index}`, name, input: {} } },
      { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(args) } },
      { type: 'content_block_stop', index }
    ]
    const replies = [
      [
        { type: 'message_start', message: { content: [] } },
        ...tool(0, 'show_buyer_message', { bookingId: 'BK-9009' }),
        ...tool(1, 'show_buyer_message', { bookingId: 'BK-9009' }),
        ...tool(2, 'show_buyer_message', { bookingId: 'BK-9010' }),
        { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
        { type: 'message_stop' }
      ],
      [
        { type: 'message_start', message: { content: [] } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Let me check again.' } },
        { type: 'content_block_stop', index: 0 },
        ...tool(1, 'get_case', { bookingId: 'BK-9009' }),
        { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
        { type: 'message_stop' }
      ],
      [
        { type: 'message_start', message: { content: [] } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Both messages are ready.' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
        { type: 'message_stop' }
      ]
    ]
    let i = 0
    const fetchImpl = (async () => sse(replies[i++]!)) as unknown as typeof fetch
    const assistant = createAssistant({ db: makeDb(), apiKey: 'test', provider: 'anthropic', fetchImpl })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Messages for BK-9009 and BK-9010' })
      }),
      profile: MANAGER
    })
    const events = await readStream(res)
    expect(events.map((e) => e.type)).toContain('reset')
    const blocks = events
      .filter((e) => e.type === 'block')
      .map((e) => (e.type === 'block' && 'bookingId' in e.block ? e.block.bookingId : ''))
    expect(blocks).toEqual(['BK-9009', 'BK-9010'])
    const answerEvent = events.find((e) => e.type === 'answer')
    expect(answerEvent?.type === 'answer' ? answerEvent.answer.answer : '').toBe('Both messages are ready.')
  })

  test('emits no block when aborted during the block lookup', async () => {
    const stop = new AbortController()
    let snapshots = 0
    const db = makeDb(() => {
      snapshots += 1
      if (snapshots === 2) stop.abort()
    })
    const model = mockGemini([
      { calls: [{ name: 'show_buyer_message', args: { bookingId: 'BK-9009' } }] },
      { text: 'Ready.' }
    ])
    const assistant = createAssistant({ db, apiKey: 'test', fetchImpl: model.fetchImpl })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        signal: stop.signal,
        body: JSON.stringify({ question: 'Papers for BK-9009' })
      }),
      profile: SALES_A
    })
    const events = await readStream(res)
    expect(events.filter((e) => e.type === 'block')).toEqual([])
  })

  test('is not offered to POST /api/assistant, Slack, MCP or WhatsApp agent keys, and calls are refused', async () => {
    expect(TOOL_DECLARATIONS.map((d) => d.name)).not.toContain('show_buyer_message')
    expect(await runTool('show_buyer_message', { bookingId: 'BK-9009' }, SALES_A, makeDb())).toContain(
      'There is no tool called show_buyer_message'
    )

    const model = mockGemini([
      { calls: [{ name: 'show_buyer_message', args: { bookingId: 'BK-9009' } }] },
      { text: 'Refused.' }
    ])
    const assistant = createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: model.fetchImpl })
    const posted = await assistant({
      req: new Request('http://test/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: 'Papers for BK-9009' })
      }),
      profile: SALES_A
    })
    const postedJson = (await posted.json()) as { blocks?: unknown }
    expect(postedJson.blocks).toBeUndefined()
    expect(model.bodies[0]!.systemInstruction.parts[0]!.text).not.toContain('show_buyer_message')
    expect(model.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)).not.toContain('show_buyer_message')
    expect(toolResponseText(model.bodies[1]!, 'show_buyer_message')).toContain(
      'There is no tool called show_buyer_message'
    )

    const slackModel = mockGemini([
      { calls: [{ name: 'show_buyer_message', args: { bookingId: 'BK-9009' } }] },
      { text: 'Refused.' }
    ])
    const slackAssistant = createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: slackModel.fetchImpl })
    await slackAssistant.answerAs(MANAGER, 'Papers for BK-9009', 'slack:test')
    expect(slackModel.bodies[0]!.systemInstruction.parts[0]!.text).not.toContain('show_buyer_message')
    expect(slackModel.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)).not.toContain('show_buyer_message')
    expect(toolResponseText(slackModel.bodies[1]!, 'show_buyer_message')).toContain(
      'There is no tool called show_buyer_message'
    )

    const extKey = 'e'.repeat(32)
    const intKey = 'i'.repeat(32)
    const agentKeys = readAgentKeys(
      {
        AGENT_EXTERNAL_KEY: extKey,
        AGENT_EXTERNAL_BOOKINGS: 'BK-9009',
        AGENT_INTERNAL_KEY: intKey,
        AGENT_INTERNAL_PROFILE: SALES_A.id
      },
      (id) => DEMO_PROFILES.find((p) => p.id === id) ?? null
    )
    for (const key of agentKeys) {
      expect(accessFor(key.credential).tools.map((t) => t.name)).not.toContain('show_buyer_message')
    }
    expect(accessFor({ kind: 'staff', profile: MANAGER }).tools.map((t) => t.name)).not.toContain('show_buyer_message')

    const token = 'm'.repeat(32)
    const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
    const mcp = createMcpRoute(makeDb(), async () => ({ tokenDigest: digest, profile: SALES_A }), null, agentKeys)
    const callRes = await mcp(
      new Request('http://test/api/mcp', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'show_buyer_message', arguments: { bookingId: 'BK-9009' } }
        })
      })
    )
    const callText = await callRes.text()
    expect(callText).toMatch(/error|not found|unknown/i)
    expect(callText).not.toContain('For your loan')
  })

  test('show_booking_progress builds from scoped records, ignores injected args, freezes drawnAt, and checks access', async () => {
    const model = mockGemini([
      {
        calls: [
          {
            name: 'show_booking_progress',
            args: {
              bookingId: 'bk-9009',
              stage: 'spa_signed',
              papers: [],
              markup: '<script>alert(1)</script>',
              label: 'Invented Step'
            }
          }
        ]
      },
      { text: 'Here is where BK-9009 stands.' }
    ])
    const assistant = createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: model.fetchImpl, now: () => DRAWN_AT })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Where does BK-9009 stand?' })
      }),
      profile: SALES_A
    })
    const events = await readStream(res)
    const prompt = model.bodies[0]!.systemInstruction.parts[0]!.text
    expect(prompt).toContain('show_booking_progress({bookingId})')
    expect(prompt).toContain('show_forecast_chart({})')
    const offered = model.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)
    expect(offered).toContain('show_booking_progress')
    expect(offered).toContain('show_forecast_chart')

    const blockEvent = events.find((e) => e.type === 'block')
    expect(blockEvent?.type).toBe('block')
    if (blockEvent?.type !== 'block' || blockEvent.block.kind !== 'booking_progress')
      throw new Error('expected progress')
    expect(blockEvent.block.bookingId).toBe('BK-9009')
    // One paper in and five to come: the booking page still marks Documents, so the drawing does.
    expect(blockEvent.block.steps.map((s) => s.state)).toEqual(['done', 'current', 'to_come', 'to_come', 'to_come'])
    expect(blockEvent.block.closed).toBeNull()
    expect(blockEvent.block.papers.filter((p) => p.state === 'needed')).toHaveLength(5)
    expect(blockEvent.block.papers.filter((p) => p.state === 'on_file')).toHaveLength(1)
    expect(blockEvent.block.drawnAt).toBe(DRAWN_AT.toISOString())

    const toolText = toolResponseText(model.bodies[1]!, 'show_booking_progress')!
    expect(toolText).toContain('BK-9009')
    expect(toolText).toContain('now at documents; done: booked')
    expect(toolText).toContain('1 of 6 usual papers on file, 5 needed')
    expect(toolText).not.toContain('Invented Step')
    expect(toolText).not.toContain('<script>')

    const denied = mockGemini([
      { calls: [{ name: 'show_booking_progress', args: { bookingId: 'BK-9010' } }] },
      { text: 'Not available.' }
    ])
    const deniedAssistant = createAssistant({
      db: makeDb(),
      apiKey: 'test',
      fetchImpl: denied.fetchImpl,
      now: () => DRAWN_AT
    })
    const deniedEvents = await readStream(
      await deniedAssistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Where does BK-9010 stand?' })
        }),
        profile: SALES_A
      })
    )
    expect(deniedEvents.filter((e) => e.type === 'block')).toEqual([])
    expect(toolResponseText(denied.bodies[1]!, 'show_booking_progress')).toBe(
      'That booking is not available. No drawing was shown.'
    )
  })

  test('show_forecast_chart uses forecastInsights with forecastModel, respects scope, and omits figures when unsupported', async () => {
    const supportedSnap: Snapshot = { ...SNAPSHOT, forecastModel: FORECAST_MODEL }
    const expected = forecastInsights(scopeSnapshot(supportedSnap, SALES_A), REFERENCE_DATE, { model: FORECAST_MODEL })
    const model = mockGemini([
      {
        calls: [
          {
            name: 'show_forecast_chart',
            args: { expectedSignings: 999, rangeLow: 900, rangeHigh: 999, weekly: [] }
          }
        ]
      },
      { text: 'Here is the forecast.' }
    ])
    const assistant = createAssistant({
      db: makeDb(undefined, supportedSnap),
      apiKey: 'test',
      fetchImpl: model.fetchImpl,
      now: () => DRAWN_AT
    })
    const events = await readStream(
      await assistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'How many bookings will sign?' })
        }),
        profile: SALES_A
      })
    )
    const blockEvent = events.find((e) => e.type === 'block')
    expect(blockEvent?.type).toBe('block')
    if (blockEvent?.type !== 'block' || blockEvent.block.kind !== 'forecast_chart' || !blockEvent.block.supported) {
      throw new Error('expected supported forecast chart')
    }
    expect(blockEvent.block.expectedSignings).toBe(Math.round(expected.forecast.expectedSignings))
    expect(blockEvent.block.expectedSignings).not.toBe(999)
    expect(blockEvent.block.rangeLow).toBe(expected.forecast.rangeLow)
    expect(blockEvent.block.rangeHigh).toBe(expected.forecast.rangeHigh)
    expect(blockEvent.block.weekly).toEqual(weeklySignings(expected))
    expect(blockEvent.block.drawnAt).toBe(DRAWN_AT.toISOString())
    expect(toolResponseText(model.bodies[1]!, 'show_forecast_chart')).toContain(
      `${Math.round(expected.forecast.expectedSignings)} expected SPA signings`
    )

    const emptyModel = mockGemini([
      { calls: [{ name: 'show_forecast_chart', args: {} }] },
      { text: 'No estimate yet.' }
    ])
    const emptyAssistant = createAssistant({
      db: makeDb(undefined, SNAPSHOT),
      apiKey: 'test',
      fetchImpl: emptyModel.fetchImpl,
      now: () => DRAWN_AT
    })
    const emptyEvents = await readStream(
      await emptyAssistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Show the forecast' })
        }),
        profile: SALES_A
      })
    )
    const emptyBlock = emptyEvents.find((e) => e.type === 'block')
    expect(emptyBlock).toEqual({
      type: 'block',
      block: { kind: 'forecast_chart', supported: false, drawnAt: DRAWN_AT.toISOString() }
    })
    expect(toolResponseText(emptyModel.bodies[1]!, 'show_forecast_chart')).toContain(
      'needs more resolved booking history'
    )
  })

  test('refuses a fourth drawing and never pairs a progress drawing with a buyer message for the same booking', async () => {
    const supportedSnap: Snapshot = { ...SNAPSHOT, forecastModel: FORECAST_MODEL }
    const fourDrawings = mockGemini([
      {
        calls: [
          { name: 'show_booking_progress', args: { bookingId: 'BK-9009' } },
          { name: 'show_forecast_chart', args: {} },
          { name: 'show_analysis', args: { analysis: 'nearby_projects' } },
          { name: 'show_projection', args: { measure: 'spa_signings', months: 3 } }
        ]
      },
      { text: 'Shown progress.' }
    ])
    const assistant = createAssistant({
      db: makeDb(undefined, supportedSnap),
      apiKey: 'test',
      fetchImpl: fourDrawings.fetchImpl,
      now: () => DRAWN_AT
    })
    const fourEvents = await readStream(
      await assistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Progress and forecast' })
        }),
        profile: SALES_A
      })
    )
    expect(fourEvents.filter((e) => e.type === 'block').map((e) => (e.type === 'block' ? e.block.kind : ''))).toEqual([
      'booking_progress',
      'forecast_chart',
      'analysis'
    ])
    expect(toolResponseText(fourDrawings.bodies[1]!, 'show_projection')).toBe(
      'An answer shows at most 3 drawings, and it has them. This one was not shown.'
    )

    const progressFirst = mockGemini([
      {
        calls: [
          { name: 'show_booking_progress', args: { bookingId: 'BK-9009' } },
          { name: 'show_buyer_message', args: { bookingId: 'BK-9009' } }
        ]
      },
      { text: 'Shown progress.' }
    ])
    const pfEvents = await readStream(
      await createAssistant({
        db: makeDb(undefined, supportedSnap),
        apiKey: 'test',
        fetchImpl: progressFirst.fetchImpl,
        now: () => DRAWN_AT
      }).stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'What is holding up BK-9009?' })
        }),
        profile: SALES_A
      })
    )
    expect(pfEvents.filter((e) => e.type === 'block').map((e) => (e.type === 'block' ? e.block.kind : ''))).toEqual([
      'booking_progress'
    ])
    expect(toolResponseText(progressFirst.bodies[1]!, 'show_buyer_message')).toBe(
      'A progress drawing is already shown for BK-9009. No message was shown.'
    )

    const messageFirst = mockGemini([
      {
        calls: [
          { name: 'show_buyer_message', args: { bookingId: 'BK-9009' } },
          { name: 'show_booking_progress', args: { bookingId: 'BK-9009' } }
        ]
      },
      { text: 'Shown message.' }
    ])
    const mfEvents = await readStream(
      await createAssistant({
        db: makeDb(undefined, supportedSnap),
        apiKey: 'test',
        fetchImpl: messageFirst.fetchImpl,
        now: () => DRAWN_AT
      }).stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Draft a message for BK-9009' })
        }),
        profile: SALES_A
      })
    )
    expect(mfEvents.filter((e) => e.type === 'block').map((e) => (e.type === 'block' ? e.block.kind : ''))).toEqual([
      'buyer_message'
    ])
    expect(toolResponseText(messageFirst.bodies[1]!, 'show_booking_progress')).toBe(
      'A buyer message is already shown for BK-9009. No drawing was shown.'
    )

    const forecastAndMessage = mockGemini([
      {
        calls: [
          { name: 'show_forecast_chart', args: {} },
          { name: 'show_buyer_message', args: { bookingId: 'BK-9009' } }
        ]
      },
      { text: 'Shown forecast and message.' }
    ])
    const fmEvents = await readStream(
      await createAssistant({
        db: makeDb(undefined, supportedSnap),
        apiKey: 'test',
        fetchImpl: forecastAndMessage.fetchImpl,
        now: () => DRAWN_AT
      }).stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Forecast and papers for BK-9009' })
        }),
        profile: SALES_A
      })
    )
    expect(fmEvents.filter((e) => e.type === 'block').map((e) => (e.type === 'block' ? e.block.kind : ''))).toEqual([
      'forecast_chart',
      'buyer_message'
    ])
  })

  test('two analyses in one answer are two drawings', async () => {
    const model = mockGemini([
      {
        calls: [
          { name: 'show_analysis', args: { analysis: 'nearby_projects' } },
          { name: 'show_analysis', args: { analysis: 'second_bank' } }
        ]
      },
      { text: 'Both.' }
    ])
    const events = await readStream(
      await createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: model.fetchImpl }).stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Compare us, and the second bank' })
        }),
        profile: MANAGER
      })
    )
    expect(events.flatMap((e) => (e.type === 'block' && e.block.kind === 'analysis' ? [e.block.name] : []))).toEqual([
      'nearby_projects',
      'second_bank'
    ])
  })

  test('new drawing tools are not offered to POST /api/assistant, Slack, MCP or WhatsApp agent keys', async () => {
    for (const toolName of [
      'show_booking_progress',
      'show_forecast_chart',
      'show_analysis',
      'show_projection',
      'show_figures',
      'show_what_if',
      'show_diagram',
      'show_document'
    ]) {
      expect(TOOL_DECLARATIONS.map((d) => d.name)).not.toContain(toolName)
      expect(await runTool(toolName, { bookingId: 'BK-9009' }, SALES_A, makeDb())).toContain(
        `There is no tool called ${toolName}`
      )
    }

    const plainModel = mockGemini([
      {
        calls: [
          { name: 'show_booking_progress', args: { bookingId: 'BK-9009' } },
          { name: 'show_forecast_chart', args: {} },
          { name: 'show_analysis', args: { analysis: 'nearby_projects' } }
        ]
      },
      { text: 'Refused.' }
    ])
    const plainRes = await createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: plainModel.fetchImpl })({
      req: new Request('http://test/api/assistant', {
        method: 'POST',
        // Its own question draws an analysis on the web stream only.
        body: JSON.stringify({ question: FORECAST_CARD_QUESTIONS.nearby_projects })
      }),
      profile: SALES_A
    })
    expect(((await plainRes.json()) as { blocks?: unknown }).blocks).toBeUndefined()
    const offeredPlain = plainModel.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)
    expect(offeredPlain).not.toContain('show_booking_progress')
    expect(offeredPlain).not.toContain('show_forecast_chart')
    expect(offeredPlain).not.toContain('show_analysis')
    expect(offeredPlain).not.toContain('show_projection')
    expect(offeredPlain).not.toContain('show_figures')
    expect(JSON.stringify(plainModel.bodies[0]!.contents)).not.toContain('nearby average')
    expect(plainModel.bodies[0]!.systemInstruction.parts[0]!.text).not.toContain('show_booking_progress')
    expect(plainModel.bodies[0]!.systemInstruction.parts[0]!.text).not.toContain('show_forecast_chart')

    const slackModel = mockGemini([{ text: 'Refused.' }])
    await createAssistant({ db: makeDb(), apiKey: 'test', fetchImpl: slackModel.fetchImpl }).answerAs(
      MANAGER,
      FORECAST_CARD_QUESTIONS.nearby_projects,
      'slack:draw'
    )
    const offeredSlack = slackModel.bodies[0]!.tools![0]!.functionDeclarations.map((d) => d.name)
    expect(offeredSlack).not.toContain('show_booking_progress')
    expect(offeredSlack).not.toContain('show_forecast_chart')
    expect(offeredSlack).not.toContain('show_analysis')
    expect(offeredSlack).not.toContain('show_projection')
    expect(offeredSlack).not.toContain('show_figures')
    expect(JSON.stringify(slackModel.bodies[0]!.contents)).not.toContain('nearby average')
    expect(slackModel.bodies[0]!.systemInstruction.parts[0]!.text).not.toContain('show_forecast_chart')

    const extKey = 'x'.repeat(32)
    const intKey = 'y'.repeat(32)
    const agentKeys = readAgentKeys(
      {
        AGENT_EXTERNAL_KEY: extKey,
        AGENT_EXTERNAL_BOOKINGS: 'BK-9009',
        AGENT_INTERNAL_KEY: intKey,
        AGENT_INTERNAL_PROFILE: SALES_A.id
      },
      (id) => DEMO_PROFILES.find((p) => p.id === id) ?? null
    )
    for (const key of agentKeys) {
      const names = accessFor(key.credential).tools.map((t) => t.name)
      expect(names).not.toContain('show_booking_progress')
      expect(names).not.toContain('show_forecast_chart')
      expect(names).not.toContain('show_analysis')
      expect(names).not.toContain('show_projection')
      expect(names).not.toContain('show_figures')
    }
    const staffNames = accessFor({ kind: 'staff', profile: MANAGER }).tools.map((t) => t.name)
    expect(staffNames).not.toContain('show_booking_progress')
    expect(staffNames).not.toContain('show_forecast_chart')
    expect(staffNames).not.toContain('show_analysis')
    expect(staffNames).not.toContain('show_projection')
    expect(staffNames).not.toContain('show_figures')
  })
})

describe('show_analysis web-only block tool', () => {
  const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
  const PROJECT_SNAPSHOT: Snapshot = {
    ...SNAPSHOT,
    bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
    applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
    events: [...generated.events, ...STORIES.flatMap((s) => s.events)]
  }
  const drawnFor = (name: (typeof ANALYSIS_NAMES)[number], profile: StaffProfile) => ({
    kind: 'analysis' as const,
    ...analyse(name, scopeSnapshot(PROJECT_SNAPSHOT, profile)).analysis,
    drawnAt: DRAWN_AT.toISOString()
  })
  const askWith = async (turns: Turn[], question: string, profile = MANAGER) => {
    const model = mockGemini(turns)
    const assistant = createAssistant({
      db: makeDb(undefined, PROJECT_SNAPSHOT),
      apiKey: 'test',
      fetchImpl: model.fetchImpl,
      now: () => DRAWN_AT
    })
    const events = await readStream(
      await assistant.stream!({
        req: new Request('http://test/api/assistant/stream', { method: 'POST', body: JSON.stringify({ question }) }),
        profile
      })
    )
    return {
      bodies: model.bodies,
      blocks: events.flatMap((e) => (e.type === 'block' ? [e.block] : [])),
      answer: events.flatMap((e) => (e.type === 'answer' ? [e.answer.answer] : []))[0]
    }
  }

  test.each(ANALYSIS_NAMES.map((name) => [name]))(
    '%s is filled from the records the person may open, whatever else the model sends',
    async (name) => {
      for (const profile of [MANAGER, SALES_A]) {
        const { blocks, bodies } = await askWith(
          [
            {
              calls: [
                {
                  name: 'show_analysis',
                  args: {
                    analysis: name,
                    takeaway: 'We sold 9999 units.',
                    table: { columns: ['Forged'], rows: [{ name: 'Forged', values: ['9999'] }] },
                    bars: { title: 'Forged', of: 1, rows: [{ label: 'Forged', value: 9999, display: '9999' }] },
                    basis: 'Forged'
                  }
                }
              ]
            },
            { text: 'Here it is.' }
          ],
          'Compare us',
          profile
        )
        expect(blocks).toEqual([drawnFor(name, profile)])
        const read = toolResponseText(bodies[1]!, 'show_analysis')!
        expect(read).toContain(drawnFor(name, profile).takeaway)
        expect(read).not.toContain('9999')
        for (const b of PROJECT_SNAPSHOT.bookings) expect(read).not.toContain(b.buyer.name)
      }
      expect(drawnFor(name, MANAGER)).not.toEqual(drawnFor(name, SALES_A))
    }
  )

  test('a projection is filled from the records, names its months and rests on every booking it counted', async () => {
    const expected = projectPace(PROJECT_SNAPSHOT, 'spa_signings', 6)
    const { blocks, bodies } = await askWith(
      [
        { calls: [{ name: 'show_projection', args: { measure: 'spa_signings', months: 6, expected: 9999 } }] },
        { text: 'Here it is.' }
      ],
      'Can you extrapolate the data for next 6 months?'
    )
    expect(blocks).toEqual([{ kind: 'projection', ...expected.projection!, drawnAt: DRAWN_AT.toISOString() }])
    const read = toolResponseText(bodies[1]!, 'show_projection')!
    for (const month of expected.projection!.months) expect(read).toContain(`${monthName(month.month)}: about`)
    expect(read).toContain('never the forecast')
    expect(read).not.toContain('9999')
  })

  test.each([
    [{ measure: 'cash', months: 6 }, 'There is no such measure'],
    [{ measure: 'spa_signings', months: 24 }, 'from 1 to 12'],
    [{ measure: 'spa_signings', months: 2.5 }, 'from 1 to 12'],
    [{ measure: 'spa_signings' }, 'from 1 to 12']
  ])('a projection of %p draws nothing and says why', async (args, why) => {
    const { blocks, bodies } = await askWith([{ calls: [{ name: 'show_projection', args }] }, { text: 'No.' }], 'Next?')
    expect(blocks).toEqual([])
    expect(toolResponseText(bodies[1]!, 'show_projection')).toContain(why)
  })

  test('a desk whose bookings leave it gets a plain reason instead of a projection', async () => {
    const { blocks, bodies } = await askWith(
      [{ calls: [{ name: 'show_projection', args: { measure: 'new_bookings', months: 3 } }] }, { text: 'No.' }],
      'Next three months?',
      DEMO_PROFILES.find((p) => p.persona === 'loan-admin')!
    )
    expect(blocks).toEqual([])
    expect(toolResponseText(bodies[1]!, 'show_projection')).toContain('Bookings leave this desk')
  })

  test('a composed drawing takes figures only from an earlier round of the same question', async () => {
    const figures = (value: string) => ({
      name: 'show_figures',
      args: { title: 'Signings By Month', form: 'figures', rows: [{ label: 'All Six Months', values: [{ value }] }] }
    })
    const total = String(projectPace(PROJECT_SNAPSHOT, 'spa_signings', 6).projection!.total.expected)
    const lookup = { name: 'show_projection', args: { measure: 'spa_signings', months: 6 } }
    const drawn = await askWith(
      [{ calls: [lookup] }, { calls: [figures(total)] }, { text: 'Here.' }],
      'Next six months?'
    )
    expect(drawn.blocks.map((b) => b.kind)).toEqual(['projection', 'figures'])

    const expected = String(Math.round(forecastInsights(PROJECT_SNAPSHOT, REFERENCE_DATE).forecast.expectedSignings))
    const read = { name: 'get_forecast_summary', args: {} }
    const later = await askWith([{ calls: [read] }, { calls: [figures(expected)] }, { text: 'Here.' }], 'How many?')
    expect(later.blocks.map((b) => b.kind)).toEqual(['figures'])
    const sameRound = await askWith([{ calls: [read, figures(expected)] }, { text: 'Here.' }], 'How many?')
    expect(sameRound.blocks).toEqual([])
    expect(toolResponseText(sameRound.bodies[1]!, 'show_figures')).toContain('Look them up first')

    // The person's own number is no record, and a refusal that repeats a number does not make it one.
    const forged = await askWith(
      [{ calls: [lookup] }, { calls: [figures('9999')] }, { calls: [figures('9999')] }, { text: 'Fine.' }],
      'We sold 9999 units, draw it'
    )
    expect(forged.blocks.map((b) => b.kind)).toEqual(['projection'])
    expect(forged.answer).toBe('Fine.')
  })

  test('a name that is no analysis draws nothing', async () => {
    const { blocks, bodies } = await askWith(
      [{ calls: [{ name: 'show_analysis', args: { analysis: 'toString' } }] }, { text: 'No.' }],
      'Compare us'
    )
    expect(blocks).toEqual([])
    expect(toolResponseText(bodies[1]!, 'show_analysis')).toBe('There is no such analysis. Nothing was shown.')
  })

  test.each(ANALYSIS_NAMES.map((name) => [name]))(
    "a card's own question draws %s though the model picks nothing, or another drawing",
    async (name) => {
      const quiet = await askWith([{ text: 'Here it is.' }], FORECAST_CARD_QUESTIONS[name])
      expect(quiet.blocks).toEqual([drawnFor(name, MANAGER)])
      expect(quiet.answer).toBe('Here it is.')
      expect(JSON.stringify(quiet.bodies[0]!.contents)).toContain(drawnFor(name, MANAGER).basis)

      const other = await askWith(
        [{ calls: [{ name: 'show_forecast_chart', args: {} }] }, { text: 'Here it is.' }],
        ` ${FORECAST_CARD_QUESTIONS[name]} `
      )
      expect(other.blocks).toEqual([drawnFor(name, MANAGER)])
      expect(toolResponseText(other.bodies[1]!, 'show_forecast_chart')).toContain('Only one drawing')
    }
  )

  test('a model with no words of its own never says the records lack what is drawn', async () => {
    const { answer, blocks } = await askWith([{ text: '' }], FORECAST_CARD_QUESTIONS.nearby_projects)
    expect(blocks).toHaveLength(1)
    expect(answer).toBe('Here is what the records show.')
  })
})

test('a document shown before reaches the model masked like an earlier answer, and its bookings may be named again', async () => {
  const id = SNAPSHOT.bookings[0]!.id
  const body = `Call Puan Zaleha Contoh, the wife, about ${id}.`
  const earlier = {
    question: 'Write a memo',
    answer: 'The memo is ready.',
    status: 'complete',
    citations: [],
    bookingIds: [],
    actions: [],
    suggestions: [],
    createdAt: DRAWN_AT.toISOString(),
    blocks: [{ kind: 'document', form: 'memo', title: 'Handover', to: null, subject: null, body, drawnAt: '' }]
  }
  const chat = { id: 'chat-1', day: '2026-12-22', bookingId: null, createdAt: '', updatedAt: '', usedAt: '' }
  const db = {
    ...makeDb(),
    chats: {
      ensure: async () => 'chat-1',
      get: async () => ({ ...chat, questionCount: 1, turns: [earlier] }),
      saveTurn: async () => true
    }
  } as unknown as Database
  const model = mockGemini([{ text: `Shorter: call about ${id}.` }])
  const assistant = createAssistant({ db, apiKey: 'test', fetchImpl: model.fetchImpl, now: () => DRAWN_AT })
  const request = new Request('http://test/api/assistant/stream', {
    method: 'POST',
    body: JSON.stringify({ question: 'Shorten it', save: true })
  })
  const events = await readStream(await assistant.stream!({ req: request, profile: MANAGER }))
  const sent = JSON.stringify(model.bodies[0]!.contents)
  expect(sent).toContain('The last document you showed')
  expect(sent).toContain('the wife')
  expect(sent).not.toContain('Zaleha')
  const [answer] = events.flatMap((e) => (e.type === 'answer' ? [e.answer.answer] : []))
  expect(answer).toBe(`Shorter: call about ${id}.`)
})

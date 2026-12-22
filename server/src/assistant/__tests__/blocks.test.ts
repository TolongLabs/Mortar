/** Web-only answer blocks: show_buyer_message tool, scope, dedupe, reset, Stop, and door isolation. */
import { describe, expect, test } from 'bun:test'
import {
  DEFAULT_SEED,
  DEMO_PROFILES,
  REFERENCE_DATE,
  USUAL_PAPERS,
  papersRequestDraft,
  summarizeCases,
  usualPapers,
  type Booking,
  type CaseEvent,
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

function makeDb(onSnapshot?: () => void) {
  return {
    async snapshot() {
      onSnapshot?.()
      return SNAPSHOT
    },
    async getBooking(id: string) {
      return SNAPSHOT.bookings.find((b) => b.id === id) ?? null
    },
    async caseData() {
      return SNAPSHOT
    }
  } as unknown as Database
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
    expect(answerEvent?.type === 'answer' ? answerEvent.answer.blocks : undefined).toEqual([
      { kind: 'buyer_message', bookingId: 'BK-9009', en: expected.en, ms: expected.ms }
    ])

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
    expect(answerEvent?.type === 'answer' ? answerEvent.answer.blocks : undefined).toBeUndefined()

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
    const blocks = events.filter((e) => e.type === 'block').map((e) => (e.type === 'block' ? e.block.bookingId : ''))
    expect(blocks).toEqual(['BK-9009', 'BK-9010'])
    const answerEvent = events.find((e) => e.type === 'answer')
    expect(answerEvent?.type === 'answer' ? answerEvent.answer.blocks?.map((b) => b.bookingId) : []).toEqual([
      'BK-9009',
      'BK-9010'
    ])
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
})

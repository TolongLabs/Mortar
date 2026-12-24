/**
 * Tests for model-written follow-up questions (`suggestions`) on the stream route.
 */
import { describe, expect, spyOn, test } from 'bun:test'
import type { Booking, StaffProfile } from '@mortar/core'
import { createApp } from '../../app'
import { createTurnMask } from '../mask-turn'
import { callModel, modelTarget } from '../model'
import { createAssistant, type AssistantStreamEvent } from '../index'
import {
  generateSuggestions,
  MAX_SUGGESTION_CHARS,
  MAX_SUGGESTION_WORDS,
  SUGGESTIONS_MAX_TOKENS,
  SUGGESTIONS_SCHEMA
} from '../suggestions'

const TODAY = '2026-09-18'
const MANAGER: StaffProfile = { id: 'manager', name: 'Robert Khoo', persona: 'manager' }

const BOOKING_1: Booking = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-01',
  priceRm: 620_000,
  financing: 'bank_loan',
  bookingDate: '2026-09-01',
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Messrs Tan & Co',
  bumiputera: false,
  createdAt: '2026-09-01T09:00:00+08:00',
  buyer: {
    name: 'Lim Wei Keat',
    ic: '900101-14-1234',
    phone: '+60 12-345 6789',
    age: 34,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 1500,
    propertiesOwned: 0
  }
}

const BOOKING_2: Booking = {
  ...BOOKING_1,
  id: 'BK-9002',
  unit: 'A-12-02',
  buyer: { ...BOOKING_1.buyer, name: 'Farid Osman', ic: '880202-10-5678', phone: '+60 13-987 6543' }
}

function makeMask() {
  const mask = createTurnMask(['Aster Heights', 'Maybank', 'Messrs Tan & Co'])
  mask.learnBooking(BOOKING_1, [], [])
  mask.learnBooking(BOOKING_2, [], [])
  return mask
}

function makeSnapshot() {
  return {
    meta: { seed: 1, referenceDate: TODAY, bookingCount: 2, assumptions: [], resetAt: null },
    bookings: [BOOKING_1, BOOKING_2],
    applications: [
      {
        id: 'APP-1',
        bookingId: 'BK-9001',
        bank: 'Maybank',
        banker: 'Kelvin Ong',
        submittedAt: '2026-09-05T09:00:00+08:00'
      }
    ],
    events: [
      {
        id: 'EV-1',
        bookingId: 'BK-9001',
        applicationId: null,
        track: 'sales' as const,
        kind: 'booked' as const,
        occurredAt: '2026-09-01T09:00:00+08:00',
        recordedAt: '2026-09-01T09:00:00+08:00',
        reportedBy: 'Nurul Aina',
        verifiedBy: 'Nurul Aina',
        status: 'confirmed' as const,
        source: 'staff' as const,
        messageId: null,
        document: null,
        note: ''
      }
    ],
    messages: [],
    playbooks: [],
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
}

function makeDb() {
  const snap = makeSnapshot()
  return {
    snapshot: async () => snap,
    caseData: async () => snap,
    getBooking: async (id: string) => snap.bookings.find((b) => b.id === id) ?? null,
    snapshotVersion: () => 'v1'
  }
}

function parseSse(text: string): AssistantStreamEvent[] {
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line.slice(6)) as AssistantStreamEvent)
}

describe('generateSuggestions checks', () => {
  const run = async (
    replies: (string | Error)[],
    overrides: Partial<Parameters<typeof generateSuggestions>[0]> = {}
  ) => {
    const sent: Record<string, unknown>[] = []
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      const next = replies.shift()
      if (next instanceof Error) throw next
      return Response.json({
        content: [{ type: 'text', text: next ?? JSON.stringify({ questions: [] }) }],
        stop_reason: 'end_turn'
      })
    }) as unknown as typeof fetch
    const model = modelTarget({ provider: 'anthropic', apiKey: 'test-key' })!
    const questions = await generateSuggestions({
      model,
      signal: new AbortController().signal,
      fetchImpl,
      persona: 'sales-admin',
      mask: makeMask(),
      history: [{ question: 'Who Owns This Unit?', answer: 'Nurul Aina owns BK-9001.' }],
      question: 'What Is Blocking BK-9001?',
      answer: 'Lim Wei Keat is waiting on a payslip for BK-9001.',
      citations: ['BK-9001'],
      isOwnQuestion: () => false,
      ...overrides
    })
    return { questions, sent }
  }

  test('masks inputs, sends strict schema and lean max_tokens, and restores allowed buyer name', async () => {
    const mask = makeMask()
    const maskedAnswer = mask.mask('Lim Wei Keat is waiting on a payslip for BK-9001.')
    const nameToken = /\[NAME_\d+\]/.exec(maskedAnswer)![0]
    const { questions, sent } = await run(
      [
        JSON.stringify({
          questions: [
            `When Was ${nameToken} Last Called?`,
            'Which Papers Are Missing?',
            'Who Holds BK-9001 Now?',
            'Extra Fourth Question?'
          ]
        })
      ],
      { mask }
    )
    expect(questions).toEqual([
      'When Was Lim Wei Keat Last Called?',
      'Which Papers Are Missing?',
      'Who Holds BK-9001 Now?'
    ])
    expect(sent).toHaveLength(1)
    const body = sent[0]!
    expect(body.max_tokens).toBe(SUGGESTIONS_MAX_TOKENS)
    expect(body.output_config).toEqual({ format: { type: 'json_schema', schema: SUGGESTIONS_SCHEMA } })
    expect(JSON.stringify(body)).not.toContain('Lim Wei Keat')
    expect(JSON.stringify(body)).not.toContain('900101-14-1234')
    expect(JSON.stringify(body)).not.toContain('6789')
  })

  test('drops candidates failing length, ?, un-cited booking, unused name, placeholder, hidden, repeats and dupes', async () => {
    const mask = makeMask()
    const otherMasked = mask.mask('Farid Osman is on BK-9002.')
    const otherNameToken = /\[NAME_\d+\]/.exec(otherMasked)![0]
    const { questions } = await run(
      [
        JSON.stringify({
          questions: [
            // Too many words
            `${'Who '.repeat(MAX_SUGGESTION_WORDS)}now?`,
            // Too many characters
            `Is ${'A'.repeat(MAX_SUGGESTION_CHARS)}?`,
            // Missing ?
            'Who Owns BK-9001 Now',
            // Booking not cited by the answer
            'What Is Blocking BK-9002?',
            // Buyer name token NOT used by the answer
            `What About ${otherNameToken}?`,
            // Non-name placeholder
            'What Is [IC_1]?',
            // Unrestored / hidden word
            'What Is Hidden On BK-9001?',
            // Bracket left
            'What Is [Unknown]?',
            // Same as current question (case/punctuation insensitive)
            'what is blocking bk-9001?',
            // Same as earlier turn in history
            'Who owns this unit?',
            // Valid question
            'Who Holds BK-9001 Now?',
            // Duplicate of valid question
            'who holds bk 9001 now?'
          ]
        })
      ],
      { mask }
    )
    expect(questions).toEqual(['Who Holds BK-9001 Now?'])
    expect(questions[0]!.length).toBeLessThanOrEqual(MAX_SUGGESTION_CHARS)
    expect(questions[0]!.split(/\s+/).length).toBeLessThanOrEqual(MAX_SUGGESTION_WORDS)
  })

  test('keeps a question a few words over the length it asked for', async () => {
    const written = [
      'Which of the developer-side bookings are oldest?',
      'Show the nine bookings at least 30 days old?',
      'What is the booking value projected for those months?'
    ]
    expect((await run([JSON.stringify({ questions: written })])).questions).toEqual(written)
  })

  test('is told the page and its booking, and still names only a booking the answer used', async () => {
    const page = { name: 'Case' as const, bookingId: 'BK-9002', from: 'dashboard' as const }
    const { questions, sent } = await run(
      [JSON.stringify({ questions: ['What does BK-9002 still need?', 'Can you chart the next six months?'] })],
      { page }
    )
    expect(JSON.stringify(sent[0]!.messages)).toContain('Page they were on before this chat: Case for BK-9002')
    expect(questions).toEqual(['Can you chart the next six months?'])
    expect(JSON.stringify((await run([], {})).sent[0]!.messages)).not.toContain('Page they')
  })

  test('retries once when all suggestions fail checks, then returns nothing (no fallback list)', async () => {
    const bad = JSON.stringify({ questions: ['No question mark', 'What Is Blocking BK-9002?'] })
    const { questions, sent } = await run([bad, bad])
    expect(questions).toEqual([])
    expect(sent).toHaveLength(2)

    const secondGood = await run([bad, JSON.stringify({ questions: ['When Was It Submitted?'] })])
    expect(secondGood.questions).toEqual(['When Was It Submitted?'])
    expect(secondGood.sent).toHaveLength(2)
  })

  test('model error is silent for the person and logs one fixed line with no text', async () => {
    const spy = spyOn(console, 'error').mockImplementation(() => {})
    try {
      const { questions, sent } = await run([new Error('secret buyer name Lim Wei Keat')])
      expect(questions).toEqual([])
      expect(sent).toHaveLength(1)
      expect(spy.mock.calls).toEqual([['ask mortar: suggestions failed']])
    } finally {
      spy.mockRestore()
    }
  })

  test('aborted caller ends suggestions immediately with no call', async () => {
    const controller = new AbortController()
    controller.abort()
    const { questions, sent } = await run([JSON.stringify({ questions: ['Who Holds BK-9001?'] })], {
      signal: controller.signal
    })
    expect(questions).toEqual([])
    expect(sent).toHaveLength(0)
  })

  test('forwards maxTokens across Anthropic, Gemini and OpenAI-compatible adapters', async () => {
    const seen: Record<string, unknown>[] = []
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
      return Response.json({
        content: [{ type: 'text', text: '{"questions":[]}' }],
        candidates: [{ content: { parts: [{ text: '{"questions":[]}' }] } }],
        choices: [{ message: { content: '{"questions":[]}' }, finish_reason: 'stop' }]
      })
    }) as unknown as typeof fetch
    const call = {
      systemInstruction: 'Return JSON.',
      contents: [{ role: 'user' as const, parts: [{ text: 'hi' }] }],
      tools: [],
      json: SUGGESTIONS_SCHEMA,
      maxTokens: SUGGESTIONS_MAX_TOKENS,
      signal: AbortSignal.timeout(5_000),
      fetchImpl
    }
    await callModel(modelTarget({ provider: 'anthropic', apiKey: 'k' })!, call)
    await callModel(modelTarget({ provider: 'gemini', apiKey: 'k' })!, call)
    await callModel(
      modelTarget({ provider: 'openai-compatible', apiKey: 'k', model: 'm', baseUrl: 'https://models.test/v1' })!,
      call
    )
    expect(seen[0]!.max_tokens).toBe(SUGGESTIONS_MAX_TOKENS)
    expect((seen[1]!.generationConfig as { maxOutputTokens: number }).maxOutputTokens).toBe(SUGGESTIONS_MAX_TOKENS)
    expect(seen[2]!.max_tokens).toBe(SUGGESTIONS_MAX_TOKENS)
  })
})

describe('suggestions only on finished streamed answers', () => {
  function setup(replies: { text: string; finish?: string }[]) {
    let suggestionCalls = 0
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      if (body.output_config) {
        suggestionCalls += 1
        return Response.json({
          content: [{ type: 'text', text: JSON.stringify({ questions: ['Who Holds BK-9001 Now?'] }) }],
          stop_reason: 'end_turn'
        })
      }
      const next = replies.shift() ?? { text: 'BK-9001 waits on a payslip.' }
      if (body.stream) {
        const enc = new TextEncoder()
        const ev = (o: Record<string, unknown>) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }))
              c.enqueue(ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: next.text } }))
              c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: next.finish ?? 'end_turn' } }))
              c.enqueue(ev({ type: 'message_stop' }))
              c.close()
            }
          })
        )
      }
      return Response.json({ content: [{ type: 'text', text: next.text }], stop_reason: next.finish ?? 'end_turn' })
    }) as unknown as typeof fetch
    const db = makeDb()
    const settings = { provider: 'anthropic' as const, apiKey: 'test-key', fetchImpl }
    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      ...settings
    })
    return { assistant, settings, db, getSuggestionCalls: () => suggestionCalls }
  }

  test('emits answer before suggestions and before saved on stream route', async () => {
    const saved: unknown[] = []
    const db = {
      ...makeDb(),
      chats: {
        ensure: async () => 'chat-1',
        get: async () => ({
          id: 'chat-1',
          day: TODAY,
          bookingId: null,
          createdAt: '',
          updatedAt: '',
          usedAt: '',
          questionCount: 0,
          turns: []
        }),
        saveTurn: async (_p: string, _c: string, turn: unknown) => {
          saved.push(turn)
          return true
        }
      }
    }
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      if (body.output_config) {
        return Response.json({
          content: [{ type: 'text', text: JSON.stringify({ questions: ['When Was It Submitted?'] }) }],
          stop_reason: 'end_turn'
        })
      }
      const enc = new TextEncoder()
      const ev = (o: Record<string, unknown>) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }))
            c.enqueue(ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Done.' } }))
            c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }))
            c.enqueue(ev({ type: 'message_stop' }))
            c.close()
          }
        })
      )
    }) as unknown as typeof fetch
    const streamAssistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      provider: 'anthropic',
      apiKey: 'test-key',
      fetchImpl
    })
    const res = await streamAssistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Status?', save: true })
      }),
      profile: MANAGER
    })
    const events = parseSse(await res.text())
    expect(events.map((e) => e.type)).toEqual(['delta', 'answer', 'suggestions', 'saved'])
    expect(events[2]).toEqual({ type: 'suggestions', questions: ['When Was It Submitted?'] })
    expect((saved[0] as { suggestions: string[] }).suggestions).toEqual(['When Was It Submitted?'])
  })

  test('never calls suggestions for cut-short, POST /api/assistant, Slack answerAs, or MCP', async () => {
    const cut = setup([{ text: 'Partial', finish: 'max_tokens' }])
    const cutRes = await cut.assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Status?' })
      }),
      profile: MANAGER
    })
    const cutEvents = parseSse(await cutRes.text())
    expect(cutEvents.map((e) => e.type)).toEqual(['delta', 'answer'])
    expect(cut.getSuggestionCalls()).toBe(0)

    const posted = setup([{ text: 'Plain answer.' }])
    await posted.assistant({
      req: new Request('http://test/api/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: 'Status?' })
      }),
      profile: MANAGER
    })
    expect(posted.getSuggestionCalls()).toBe(0)

    const slack = setup([{ text: 'Slack answer.' }])
    await slack.assistant.answerAs(MANAGER, 'Status?', 'slack:test')
    expect(slack.getSuggestionCalls()).toBe(0)

    // MCP uses `runTool` only and never calls `generateSuggestions`.
    const mcpCheck = setup([{ text: 'unused' }])
    const app = createApp({
      db: makeDb() as unknown as Parameters<typeof createApp>[0]['db'],
      jev: {
        extract: async () => {
          throw new Error('unused')
        },
        nextAction: async () => {
          throw new Error('unused')
        },
        rankPlaybooks: async () => {
          throw new Error('unused')
        },
        signals: async () => {
          throw new Error('unused')
        }
      },
      mcp: { token: 'test-mcp-token-long-enough-1234', profile: MANAGER },
      assistant: mcpCheck.settings,
      reset: async () => ({ seed: 1, referenceDate: TODAY, resetAt: null })
    })
    const mcpRes = await app.fetch(
      new Request('http://test/api/mcp', {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-mcp-token-long-enough-1234',
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'find_bookings', arguments: {} }
        })
      })
    )
    expect(mcpRes?.status).toBe(200)
    expect(mcpCheck.getSuggestionCalls()).toBe(0)
  })
})

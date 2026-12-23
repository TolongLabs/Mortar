/**
 * Tests for `about` on `POST /api/assistant/stream`: strict validation,
 * scoped 404s, blocks emitted before the model, privacy boundaries,
 * dashboard parity for `next_step`, and graceful fallback without a model.
 */
import { describe, expect, test } from 'bun:test'
import {
  assumptionValue,
  bookingJourney,
  DEFAULT_ASSUMPTIONS,
  journeySteps,
  nextAction,
  summarizeCases,
  type Booking,
  type CaseEvent,
  type Extraction,
  type LoanApplication,
  type Message,
  type ReadyEmail,
  type Snapshot,
  type StaffProfile
} from '@mortar/core'
import { factsFor, tellContext } from '../../assist/context'
import { createAssistant, type AssistantStreamEvent } from '../index'
import type { NextStepBlock } from '../blocks'
import { readAssistantRequest } from '../guardrails'

const TODAY = '2026-09-18'
const NOW = new Date('2026-09-18T10:00:00+08:00')
const SALES: StaffProfile = { id: 'sales-nurul', name: 'Nurul Aina', persona: 'sales-admin' }
const OTHER_SALES: StaffProfile = { id: 'sales-other', name: 'Zaki Rahman', persona: 'sales-admin' }
const MANAGER: StaffProfile = { id: 'manager', name: 'Robert Khoo', persona: 'manager' }

const SECRET_MESSAGE_TEXT = 'STRANGER_SECRET_BODY_DO_NOT_SEND_TO_MODEL'
const SECRET_EVENT_NOTE = 'STRANGER_SECRET_NOTE_DO_NOT_SEND'
const SECRET_EMAIL_BODY = 'SECRET_EMAIL_BODY_DO_NOT_SEND'

const BOOKING: Booking = {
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

const APP: LoanApplication = {
  id: 'APP-1',
  bookingId: 'BK-9001',
  bank: 'Maybank',
  banker: 'Kelvin Ong'
}

const MESSAGE: Message = {
  id: 'MSG-1',
  bookingId: 'BK-9001',
  channel: 'whatsapp',
  senderRole: 'buyer',
  senderName: 'Lim Wei Keat',
  language: 'en',
  origin: 'live',
  body: SECRET_MESSAGE_TEXT,
  sentAt: '2026-09-17T10:00:00+08:00'
}

const EXTRACTION: Extraction = {
  messageId: 'MSG-1',
  event: { value: 'documents_received', probabilities: { documents_received: 0.9 }, confidence: 0.9 },
  document: { value: 'payslip', probabilities: { payslip: 0.9 }, confidence: 0.9 },
  owner: { value: 'loan_admin', probabilities: { loan_admin: 0.9 }, confidence: 0.9 },
  withdrawalRisk: 0.05,
  needsAction: 0.8,
  meta: { source: 'live', stale: false, latencyMs: 120 }
}

const READING_EVENT = (status: CaseEvent['status'] = 'provisional'): CaseEvent => ({
  id: 'EV-9001-reading',
  bookingId: 'BK-9001',
  applicationId: 'APP-1',
  track: 'loan',
  kind: 'documents_received',
  occurredAt: '2026-09-17T10:00:00+08:00',
  recordedAt: '2026-09-17T10:00:00+08:00',
  reportedBy: 'Jev',
  verifiedBy: status === 'confirmed' ? 'Nurul Aina' : null,
  status,
  source: 'jev',
  messageId: 'MSG-1',
  document: 'payslip',
  note: SECRET_EVENT_NOTE
})

const BOOKED_EVENT: CaseEvent = {
  id: 'EV-9001-booked',
  bookingId: 'BK-9001',
  applicationId: null,
  track: 'sales',
  kind: 'booked',
  occurredAt: '2026-09-01T09:00:00+08:00',
  recordedAt: '2026-09-01T09:00:00+08:00',
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: ''
}

const READY_ROW: ReadyEmail = {
  bookingId: 'BK-9001',
  sentence: 'All six papers are on file.',
  bank: 'Maybank',
  banks: 2,
  email: {
    to: 'kelvin@bank.example',
    subject: 'SECRET_EMAIL_SUBJECT',
    body: SECRET_EMAIL_BODY,
    attachments: ['Payslip.pdf']
  },
  notAttached: ['Tax Form']
}

function makeSnapshot(events: CaseEvent[] = [BOOKED_EVENT, READING_EVENT()]): Snapshot {
  return {
    meta: { seed: 1, referenceDate: TODAY, resetAt: null },
    bookings: [BOOKING],
    applications: [APP],
    events,
    messages: [MESSAGE],
    playbooks: [],
    tasks: [],
    extractions: [EXTRACTION],
    signals: [],
    nextActions: []
  }
}

function parseSse(text: string): AssistantStreamEvent[] {
  return text
    .split('\n\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line.slice(6)) as AssistantStreamEvent)
}

function makeDb(
  snap: Snapshot = makeSnapshot(),
  offerRows: { id: string; bookingId: string; data: Record<string, unknown> }[] = []
) {
  const saved: Record<string, unknown>[] = []
  return {
    saved,
    db: {
      snapshot: async () => snap,
      caseData: async () => snap,
      getBooking: async (id: string) => snap.bookings.find((b) => b.id === id) ?? null,
      flow: {
        listOffers: async () => offerRows
      },
      chats: {
        ensure: async () => 'chat-1',
        get: async () => ({
          id: 'chat-1',
          day: null,
          bookingId: 'BK-9001',
          createdAt: '',
          updatedAt: '',
          usedAt: '',
          questionCount: 0,
          turns: []
        }),
        saveTurn: async (_p: string, _c: string, turn: Record<string, unknown>) => {
          saved.push(turn)
          return true
        }
      }
    }
  }
}

describe('about validation', () => {
  test('rejects unknown kind, bad bookingId, bad eventId, extra keys, mismatched bookingId, and non-stream route', () => {
    const base = { question: 'Hi', persona: 'sales-admin' }
    expect(
      readAssistantRequest({ ...base, about: { kind: 'next_step', bookingId: 'BK-9001' } }) instanceof Response
    ).toBe(true)
    const bads = [
      null,
      'reading',
      [],
      { kind: 'other', bookingId: 'BK-9001' },
      { kind: 'next_step', bookingId: 'BAD' },
      { kind: 'next_step', bookingId: 'BK-9001', extra: 1 },
      { kind: 'next_step', bookingId: 'BK-9001', eventId: 'EV-1' },
      { kind: 'bank_email', bookingId: 'BK-9001', eventId: 'EV-1' },
      { kind: 'reading', bookingId: 'BK-9001' },
      { kind: 'reading', bookingId: 'BK-9001', eventId: 'bad id with spaces' },
      { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-1', extra: true }
    ]
    for (const about of bads) {
      const res = readAssistantRequest({ ...base, about }, { allowAbout: true })
      expect(res instanceof Response && res.status === 400).toBe(true)
    }
    const mismatch = readAssistantRequest(
      { ...base, bookingId: 'BK-9002', about: { kind: 'next_step', bookingId: 'BK-9001' } },
      { allowAbout: true }
    )
    expect(mismatch instanceof Response && mismatch.status === 400).toBe(true)
    const ok = readAssistantRequest(
      { ...base, about: { kind: 'reading', bookingId: 'bk-9001', eventId: 'EV-9001-reading' } },
      { allowAbout: true }
    )
    expect(ok).toMatchObject({ about: { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-reading' } })
  })
})

describe('about on POST /api/assistant/stream', () => {
  test('returns one identical 404 for missing, inaccessible, non-reading, or unoffered bank_email', async () => {
    const mismatched: CaseEvent = {
      ...READING_EVENT('provisional'),
      id: 'EV-9001-mismatch',
      kind: 'loan_approved',
      document: null
    }
    const { db } = makeDb(makeSnapshot([BOOKED_EVENT, READING_EVENT(), mismatched]))
    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      provider: 'anthropic',
      apiKey: 'test',
      now: () => NOW,
      readyEmails: async () => []
    })
    const post = async (about: unknown, profile: StaffProfile = SALES) => {
      const res = await assistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({ question: 'Check this?', about })
        }),
        profile
      })
      return { status: res.status, body: await res.json() }
    }
    const missing = await post({ kind: 'next_step', bookingId: 'BK-9999' })
    const forbidden = await post({ kind: 'next_step', bookingId: 'BK-9001' }, OTHER_SALES)
    const missingReading = await post({ kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-missing' })
    const notReading = await post({ kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-booked' })
    const mismatchReading = await post({ kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-mismatch' })
    const forbiddenReading = await post(
      { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-reading' },
      OTHER_SALES
    )
    const noEmail = await post({ kind: 'bank_email', bookingId: 'BK-9001' })
    for (const r of [missing, forbidden, missingReading, notReading, mismatchReading, forbiddenReading, noEmail]) {
      expect(r).toEqual({ status: 404, body: { error: 'not found' } })
    }
  })

  test('reading emits ids-only block before model, never sends message body or event note, works if decided meanwhile', async () => {
    for (const status of ['provisional', 'confirmed'] as const) {
      const { db, saved } = makeDb(makeSnapshot([BOOKED_EVENT, READING_EVENT(status)]))
      const seenBodies: Record<string, unknown>[] = []
      const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        if (body.output_config) {
          return Response.json({ content: [{ type: 'text', text: '{"questions":[]}' }], stop_reason: 'end_turn' })
        }
        seenBodies.push(body)
        const enc = new TextEncoder()
        const ev = (o: Record<string, unknown>) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }))
              c.enqueue(
                ev({
                  type: 'content_block_delta',
                  index: 0,
                  delta: { type: 'text_delta', text: 'Here is the reading.' }
                })
              )
              c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }))
              c.enqueue(ev({ type: 'message_stop' }))
              c.close()
            }
          })
        )
      }) as unknown as typeof fetch
      const assistant = createAssistant({
        db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
        provider: 'anthropic',
        apiKey: 'test',
        fetchImpl,
        now: () => NOW
      })
      const res = await assistant.stream!({
        req: new Request('http://test/api/assistant/stream', {
          method: 'POST',
          body: JSON.stringify({
            question: 'What did Lim Wei Keat send us?',
            save: true,
            about: { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-reading' }
          })
        }),
        profile: SALES
      })
      const events = parseSse(await res.text())
      expect(events[0]).toEqual({
        type: 'block',
        block: {
          kind: 'reading',
          bookingId: 'BK-9001',
          messageId: 'MSG-1',
          eventId: 'EV-9001-reading',
          drawnAt: NOW.toISOString()
        }
      })
      expect(JSON.stringify(seenBodies)).not.toContain(SECRET_MESSAGE_TEXT)
      expect(JSON.stringify(seenBodies)).not.toContain(SECRET_EVENT_NOTE)
      expect(JSON.stringify(seenBodies)).not.toContain('Lim Wei Keat')
      expect(JSON.stringify(seenBodies)).toContain(
        status === 'provisional' ? 'waiting for a person' : 'already decided'
      )
      expect(saved[0]).toMatchObject({ status: 'complete', bookingIds: ['BK-9001'] })
    }
  })

  test('bank_email emits ids-only block from readyEmails, never sends email text', async () => {
    const { db, saved } = makeDb()
    const seenBodies: Record<string, unknown>[] = []
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>
      if (body.output_config) {
        return Response.json({ content: [{ type: 'text', text: '{"questions":[]}' }], stop_reason: 'end_turn' })
      }
      seenBodies.push(body)
      const enc = new TextEncoder()
      const ev = (o: Record<string, unknown>) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }))
            c.enqueue(
              ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Email is ready.' } })
            )
            c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }))
            c.enqueue(ev({ type: 'message_stop' }))
            c.close()
          }
        })
      )
    }) as unknown as typeof fetch
    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      provider: 'anthropic',
      apiKey: 'test',
      fetchImpl,
      now: () => NOW,
      readyEmails: async () => [READY_ROW]
    })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({
          question: 'Review the email',
          save: true,
          about: { kind: 'bank_email', bookingId: 'BK-9001' }
        })
      }),
      profile: SALES
    })
    const events = parseSse(await res.text())
    expect(events[0]).toEqual({
      type: 'block',
      block: { kind: 'bank_email', bookingId: 'BK-9001', drawnAt: NOW.toISOString() }
    })
    expect(JSON.stringify(seenBodies)).not.toContain(SECRET_EMAIL_BODY)
    expect(JSON.stringify(seenBodies)).not.toContain('SECRET_EMAIL_SUBJECT')
    expect(JSON.stringify(seenBodies)).not.toContain('kelvin@bank.example')
    expect(saved[0]).toMatchObject({ status: 'complete', bookingIds: ['BK-9001'] })
  })

  test('next_step words match the dashboard nextAction, tellContext and bookingJourney exactly', async () => {
    const snap = makeSnapshot([BOOKED_EVENT])
    const offers = [{ id: 'OFF-1', bookingId: 'BK-9001', data: { bank: 'Maybank', acceptBy: '2026-09-20' } }]
    const { db } = makeDb(snap, offers)
    const summary = summarizeCases(snap, TODAY, DEFAULT_ASSUMPTIONS)[0]!
    const context = await tellContext(
      { caseData: async () => snap, flow: db.flow as unknown as Parameters<typeof tellContext>[0]['flow'] },
      MANAGER,
      TODAY
    )
    const expectedAction = nextAction(summary, BOOKING, TODAY, factsFor(context, BOOKING.id, TODAY))
    const expectedJourney = bookingJourney({
      booking: BOOKING,
      summary,
      events: snap.events,
      applications: snap.applications,
      referenceDate: TODAY
    })

    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      apiKey: null,
      now: () => NOW
    })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({
          question: 'What is the next step?',
          save: true,
          about: { kind: 'next_step', bookingId: 'BK-9001' }
        })
      }),
      profile: MANAGER
    })
    const events = parseSse(await res.text())
    const block = (events[0] as { type: 'block'; block: NextStepBlock }).block
    expect(block).toEqual({
      kind: 'next_step',
      bookingId: 'BK-9001',
      why: expectedAction.why,
      whyKind: expectedAction.whyKind,
      channel: expectedAction.channel,
      sentence: expectedAction.sentence,
      say: expectedAction.say,
      waited: { days: summary.daysSinceEvidence, limit: assumptionValue(DEFAULT_ASSUMPTIONS, 'staleEvidenceDays') },
      steps: journeySteps(expectedJourney),
      closed: null,
      drawnAt: NOW.toISOString()
    })
    expect(events.map((e) => e.type)).toEqual(['block', 'delta', 'answer', 'saved'])
  })

  test('when model fails after an about block, the block stands with one plain sentence and saves as complete', async () => {
    const { db, saved } = makeDb(makeSnapshot([BOOKED_EVENT, READING_EVENT('provisional')]))
    const fetchImpl = (async () => {
      throw new Error('upstream down')
    }) as unknown as typeof fetch
    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      provider: 'anthropic',
      apiKey: 'test',
      fetchImpl,
      now: () => NOW
    })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({
          question: 'Check reading',
          save: true,
          about: { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-reading' }
        })
      }),
      profile: SALES
    })
    const events = parseSse(await res.text())
    expect(events.map((e) => e.type)).toEqual(['block', 'delta', 'answer', 'saved'])
    expect(saved[0]).toMatchObject({ status: 'complete', bookingIds: ['BK-9001'], suggestions: [] })
  })

  test('an about drawing blocks a second drawing tool call in the same answer', async () => {
    const { db } = makeDb(makeSnapshot([BOOKED_EVENT, READING_EVENT('provisional')]))
    let round = 0
    const toolResults: string[] = []
    const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        output_config?: unknown
        messages?: { content: { type: string; content?: string }[] }[]
      }
      if (body.output_config) {
        return Response.json({ content: [{ type: 'text', text: '{"questions":[]}' }], stop_reason: 'end_turn' })
      }
      const tr = body.messages?.flatMap((m) => m.content).find((b) => b.type === 'tool_result')
      if (tr?.content) toolResults.push(tr.content)
      round += 1
      const enc = new TextEncoder()
      const ev = (o: Record<string, unknown>) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)
      return new Response(
        new ReadableStream({
          start(c) {
            if (round === 1) {
              c.enqueue(
                ev({
                  type: 'content_block_start',
                  index: 0,
                  content_block: { type: 'tool_use', id: 't1', name: 'show_booking_progress', input: {} }
                })
              )
              c.enqueue(
                ev({
                  type: 'content_block_delta',
                  index: 0,
                  delta: { type: 'input_json_delta', partial_json: JSON.stringify({ bookingId: 'BK-9001' }) }
                })
              )
              c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }))
            } else {
              c.enqueue(ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }))
              c.enqueue(
                ev({
                  type: 'content_block_delta',
                  index: 0,
                  delta: { type: 'text_delta', text: 'Here is the reading.' }
                })
              )
              c.enqueue(ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' } }))
            }
            c.enqueue(ev({ type: 'message_stop' }))
            c.close()
          }
        })
      )
    }) as unknown as typeof fetch
    const assistant = createAssistant({
      db: db as unknown as Parameters<typeof createAssistant>[0]['db'],
      provider: 'anthropic',
      apiKey: 'test',
      fetchImpl,
      now: () => NOW
    })
    const res = await assistant.stream!({
      req: new Request('http://test/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({
          question: 'Check reading',
          about: { kind: 'reading', bookingId: 'BK-9001', eventId: 'EV-9001-reading' }
        })
      }),
      profile: SALES
    })
    const events = parseSse(await res.text())
    expect(events.filter((e) => e.type === 'block')).toHaveLength(1)
    expect(toolResults[0]).toContain('Only one drawing can be shown')
  })
})

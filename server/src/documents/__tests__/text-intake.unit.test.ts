/**
 * Unit tests (non-DB) for POST /api/documents/text (AC4).
 * Uses an in-memory Database double and runs the real document pipeline
 * (`extractText` -> `readDocument` -> optional masked AI backup -> `decide`).
 * All data is synthetic: IC 000000-00-XXXX, phone +60 00-000 XXXX.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import type { Booking, CaseData, CaseEvent, JevService } from '@mortar/core'
import { createApp, type App } from '../../app'
import type { StoredDocument } from '../../../db/documents'
import type { Database } from '../../../db/index'

const PROFILES = {
  nurul: 'sales-nurul-aina',
  farah: 'sales-farah-izzati'
} as const

const BOOKINGS: Booking[] = [
  {
    id: 'BK-T1',
    project: 'Mortar Test Residences',
    unit: 'T-01-01',
    priceRm: 550000,
    bookingDate: '2026-11-01',
    buyer: {
      name: 'Testbuyer One Syn',
      ic: '000000-00-4701',
      phone: '+60 00-000 4701',
      age: 35,
      grossMonthlyIncomeRm: 9000,
      monthlyCommitmentsRm: 1500,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Messrs Khor & Associates'
  },
  {
    id: 'BK-T2',
    project: 'Mortar Test Residences',
    unit: 'T-02-02',
    priceRm: 620000,
    bookingDate: '2026-11-02',
    buyer: {
      name: 'Testbuyer Two Syn',
      ic: '000000-00-4702',
      phone: '+60 00-000 4702',
      age: 35,
      grossMonthlyIncomeRm: 9000,
      monthlyCommitmentsRm: 1500,
      propertiesOwned: 0
    },
    salesOwner: 'Farah Izzati',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Messrs Khor & Associates'
  }
]

const BASE_EVENTS: CaseEvent[] = [
  {
    id: 'EV-BASE-1',
    seq: 1,
    bookingId: 'BK-T1',
    applicationId: null,
    track: 'sales',
    kind: 'booked',
    occurredAt: '2026-11-01T09:00:00+08:00',
    recordedAt: '2026-11-01T09:00:00+08:00',
    reportedBy: 'Nurul Aina',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  },
  {
    id: 'EV-BASE-2',
    seq: 2,
    bookingId: 'BK-T2',
    applicationId: null,
    track: 'sales',
    kind: 'booked',
    occurredAt: '2026-11-02T09:00:00+08:00',
    recordedAt: '2026-11-02T09:00:00+08:00',
    reportedBy: 'Farah Izzati',
    verifiedBy: 'Farah Izzati',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null
  }
]

const fakeJev: JevService = {
  extract: async () => {
    throw new Error('jev not used')
  },
  nextAction: async () => {
    throw new Error('jev not used')
  },
  rankPlaybooks: async () => {
    throw new Error('jev not used')
  },
  signals: async ({ bookingId }) => ({
    bookingId,
    responsiveness: { score: 2, confidence: 0.8 },
    hesitation: { score: 0, confidence: 0.7 },
    meta: { source: 'cache', stale: false, latencyMs: 1 }
  })
}

function makeFakeDb() {
  const docs = new Map<string, StoredDocument>()
  const bytesMap = new Map<string, Uint8Array>()
  const events: CaseEvent[] = [...BASE_EVENTS]

  const caseData = async (): Promise<CaseData> => ({
    bookings: BOOKINGS,
    applications: [],
    events: [...events],
    tasks: []
  })

  const db = {
    caseData,
    sessionSecret: async () => 'test-session-secret-0123456789abcdef',
    getBooking: async (id: string) => BOOKINGS.find((b) => b.id === id) ?? null,
    purgeUnlinkedDocuments: async () => {},
    waitingDocuments: async () => [],
    linkedDocumentsBySha: async (sha256: string) =>
      [...docs.values()].filter((d) => d.sha256 === sha256 && d.bookingId !== null && d.removedAt === null),
    insertDocument: async (
      doc: {
        id: string
        fileName: string
        mime: string
        size: number
        sha256: string
        uploadedBy: string
        uploadedById: string
        uploadedAt: string
      },
      bytes: Uint8Array
    ) => {
      docs.set(doc.id, {
        ...doc,
        bookingId: null,
        method: null,
        docType: null,
        autoEventId: null,
        autoAppliedAt: null,
        proposalEventId: null,
        linkEventId: null,
        waitingBookingId: null,
        waitingFor: null,
        undoneAt: null,
        undoneBy: null,
        dismissedAt: null,
        unlinkedAt: null,
        removedAt: null
      })
      bytesMap.set(doc.id, bytes)
    },
    getDocument: async (id: string) => docs.get(id) ?? null,
    getDocumentBytes: async (id: string) => bytesMap.get(id) ?? null,
    setDocumentRead: async (id: string, method: string, docType: string | null) => {
      const existing = docs.get(id)
      if (existing) docs.set(id, { ...existing, method, docType })
    },
    attachDocumentEvent: async (
      docId: string,
      event: CaseEvent,
      autoAppliedAt: string | null,
      recheck: (fresh: CaseData) => CaseEvent | null
    ) => {
      const checked = recheck(await caseData())
      if (!checked) return null
      const storedEvent: CaseEvent = { ...checked, seq: events.length + 1 }
      events.push(storedEvent)
      const d = docs.get(docId)
      if (d) {
        docs.set(docId, {
          ...d,
          bookingId: storedEvent.bookingId,
          autoEventId: storedEvent.status === 'confirmed' ? storedEvent.id : null,
          autoAppliedAt: storedEvent.status === 'confirmed' ? autoAppliedAt : null,
          proposalEventId: storedEvent.status === 'provisional' ? storedEvent.id : null
        })
      }
      return storedEvent
    }
  }

  return { db: db as unknown as Database, docs, bytesMap, events }
}

function makeHarness(aiAnswer: unknown = { docType: null }) {
  const store = makeFakeDb()
  const aiCalls: { url: string; body: string }[] = []
  const clock = { now: new Date('2026-12-08T04:00:00Z') }
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    aiCalls.push({ url: String(url), body: String(init?.body ?? '') })
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(aiAnswer) }] } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }) as typeof fetch

  const app: App = createApp({
    db: store.db,
    jev: fakeJev,
    jevAvailable: false,
    now: () => clock.now,
    assistant: { apiKey: 'test-key', fetchImpl }
  } as Parameters<typeof createApp>[0])

  const cookies = new Map<string, string>()
  const postText = async (profile: string, text: string) => {
    let cookie = cookies.get(profile)
    if (!cookie) {
      const r = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
      )
      cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profile, cookie)
    }
    const res = await app.fetch(
      new Request('http://test/api/documents/text', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text })
      })
    )
    if (!res) throw new Error('missing route /api/documents/text')
    return res
  }

  return { app, store, aiCalls, postText }
}

describe('POST /api/documents/text (non-DB unit)', () => {
  let h: ReturnType<typeof makeHarness>
  beforeEach(() => {
    h = makeHarness()
  })

  test('fails closed with 401 when no session cookie is sent', async () => {
    const res = await h.app.fetch(
      new Request('http://test/api/documents/text', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Hello' })
      })
    )
    expect(res?.status).toBe(401)
  })

  test('refuses empty or whitespace-only text with 400 and stores nothing', async () => {
    const res = await h.postText(PROFILES.nurul, '   \n\t  ')
    expect(res.status).toBe(400)
    const body = (await res.json()) as { error?: string }
    expect(typeof body.error).toBe('string')
    expect(body.error!.length).toBeGreaterThan(5)
    expect(h.store.docs.size).toBe(0)
  })

  test('refuses text over 20,000 characters with 413 and stores nothing', async () => {
    const res = await h.postText(PROFILES.nurul, 'x'.repeat(20_001))
    expect(res.status).toBe(413)
    const body = (await res.json()) as { error?: string }
    expect(typeof body.error).toBe('string')
    expect(body.error!.length).toBeGreaterThan(5)
    expect(h.store.docs.size).toBe(0)
  })

  test('runs the same pipeline on clear text, stores text/plain, and returns UploadResult', async () => {
    const whatsapp = [
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Testbuyer One Syn',
      'NRIC No.: 000000-00-4701'
    ].join('\n')

    const res = await h.postText(PROFILES.nurul, whatsapp)
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      document: { id: string; mime: string; size: number; bookingId: string | null }
      result: {
        outcome: string
        bookingId: string | null
        eventId: string | null
        undoUntil: string | null
        message: string
        reasons: string[]
      }
    }

    expect(body.document.mime).toBe('text/plain')
    expect(body.document.size).toBe(new TextEncoder().encode(whatsapp).length)
    expect(body.result.outcome).toBe('proposal')
    expect(body.result.bookingId).toBe('BK-T1')
    expect(typeof body.result.message).toBe('string')
    expect(Array.isArray(body.result.reasons)).toBe(true)

    const stored = h.store.docs.get(body.document.id)
    expect(stored?.method).toBe('text')
    expect(stored?.mime).toBe('text/plain')

    const ev = h.store.events.find((e) => e.id === body.result.eventId)
    expect(ev?.status).toBe('provisional')
    expect(ev?.bookingId).toBe('BK-T1')
  })

  test('only searches bookings the session may open (hidden booking returns no_match)', async () => {
    const whatsappForFarah = [
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Testbuyer Two Syn',
      'NRIC No.: 000000-00-4702'
    ].join('\n')

    const res = await h.postText(PROFILES.nurul, whatsappForFarah)
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      document: { bookingId: string | null }
      result: { outcome: string; bookingId: string | null }
    }
    expect(body.result.outcome).toBe('no_match')
    expect(body.result.bookingId).toBeNull()
    expect(body.document.bookingId).toBeNull()
  })

  test('AI backup masks buyer PII and still caps at proposal', async () => {
    h = makeHarness({ docType: 'signed_spa', confidence: 'high' })
    const ambiguous = [
      'Hi, attached update for Testbuyer One Syn.',
      'NRIC No.: 000000-00-4701',
      'Contact: +60 00-000 4701'
    ].join('\n')

    const res = await h.postText(PROFILES.nurul, ambiguous)
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      result: { outcome: string; eventId: string | null }
    }

    expect(h.aiCalls).toHaveLength(1)
    expect(h.aiCalls[0]!.body).not.toContain('000000-00-4701')
    expect(h.aiCalls[0]!.body).not.toContain('Testbuyer One Syn')
    expect(h.aiCalls[0]!.body).not.toContain('+60 00-000 4701')

    expect(body.result.outcome).toBe('proposal')
    const ev = h.store.events.find((e) => e.id === body.result.eventId)
    expect(ev?.status).toBe('provisional')
  })
})

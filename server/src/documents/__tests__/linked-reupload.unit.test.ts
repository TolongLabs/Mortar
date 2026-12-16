/**
 * Unit tests (non-DB) for #211: POST /api/documents duplicate check when a file
 * is already linked to a booking (by hand or via a confirmed proposal).
 * All data is synthetic: IC 000000-00-XXXX, phone +60 00-000 XXXX.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import type { Booking, CaseData, CaseEvent, JevService } from '@mortar/core'
import { createApp, type App } from '../../app'
import type { StoredDocument } from '../../../db/documents'
import type { Database } from '../../../db/index'
import { MIME, makeDocx } from './files'

const PROFILES = {
  nurul: 'sales-nurul-aina'
} as const

const BOOKINGS: Booking[] = [
  {
    id: 'BK-L1',
    project: 'Mortar Test Residences',
    unit: 'L-01-01',
    priceRm: 550000,
    bookingDate: '2026-11-01',
    buyer: {
      name: 'Testbuyer Linked Syn',
      ic: '000000-00-4801',
      phone: '+60 00-000 4801',
      age: 35,
      grossMonthlyIncomeRm: 9000,
      monthlyCommitmentsRm: 1500,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Messrs Khor & Associates'
  }
]

const BASE_EVENTS: CaseEvent[] = [
  {
    id: 'EV-BASE-L1',
    seq: 1,
    bookingId: 'BK-L1',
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
    eventsForBooking: async (bookingId: string) => events.filter((e) => e.bookingId === bookingId),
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
        // Mirrors `columns` in server/db/documents.ts and the auto column in attachDocumentEvent.
        docs.set(docId, {
          ...d,
          bookingId: storedEvent.bookingId,
          autoEventId: autoAppliedAt !== null && storedEvent.status === 'confirmed' ? storedEvent.id : null,
          autoAppliedAt: autoAppliedAt !== null && storedEvent.status === 'confirmed' ? autoAppliedAt : null,
          proposalEventId:
            storedEvent.status === 'provisional' || storedEvent.status === 'disputed' ? storedEvent.id : null,
          linkEventId:
            storedEvent.source === 'staff' || (storedEvent.source === 'document' && storedEvent.status === 'confirmed')
              ? storedEvent.id
              : null
        })
      }
      return storedEvent
    }
  }

  return { db: db as unknown as Database, docs, bytesMap, events }
}

function makeHarness() {
  const store = makeFakeDb()
  const clock = { now: new Date('2026-12-08T04:00:00Z') }
  const app: App = createApp({
    db: store.db,
    jev: fakeJev,
    jevAvailable: false,
    now: () => clock.now
  } as Parameters<typeof createApp>[0])

  let cookie = ''
  const uploadFile = async (fileName: string, bytes: Uint8Array, mime = MIME.docx) => {
    if (!cookie) {
      const r = await app.fetch(
        new Request('http://test/api/session', {
          method: 'POST',
          body: JSON.stringify({ profileId: PROFILES.nurul })
        })
      )
      cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
    }
    const form = new FormData()
    form.append('file', new File([bytes], fileName, { type: mime }))
    const res = await app.fetch(
      new Request('http://test/api/documents', {
        method: 'POST',
        headers: { cookie },
        body: form
      })
    )
    if (!res) throw new Error('missing route /api/documents')
    return res
  }

  const shaOf = (bytes: Uint8Array) => new Bun.CryptoHasher('sha256').update(bytes).digest('hex')

  return { store, uploadFile, shaOf, clock }
}

describe('POST /api/documents linked re-upload (non-DB unit)', () => {
  let h: ReturnType<typeof makeHarness>
  beforeEach(() => {
    h = makeHarness()
  })

  test('file linked by hand (linkEventId set, no auto/proposal event) -> outcome linked', async () => {
    const bytes = makeDocx(['PAYSLIP', 'no buyer here'])
    const linkEv: CaseEvent = {
      id: 'EV-LINK-1',
      seq: 2,
      bookingId: 'BK-L1',
      applicationId: null,
      track: 'loan',
      kind: 'documents_received',
      occurredAt: '2026-12-08T03:00:00+08:00',
      recordedAt: '2026-12-08T03:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: 'payslip',
      note: null
    }
    h.store.events.push(linkEv)
    h.store.docs.set('DOC-LINKED-1', {
      id: 'DOC-LINKED-1',
      fileName: 'manual.docx',
      mime: MIME.docx,
      size: bytes.length,
      sha256: h.shaOf(bytes),
      uploadedBy: 'Nurul Aina',
      uploadedById: PROFILES.nurul,
      uploadedAt: '2026-12-08T03:00:00Z',
      bookingId: 'BK-L1',
      method: 'text',
      docType: 'payslip',
      autoEventId: null,
      autoAppliedAt: null,
      proposalEventId: null,
      linkEventId: linkEv.id,
      waitingBookingId: null,
      waitingFor: null,
      undoneAt: null,
      undoneBy: null,
      dismissedAt: null,
      unlinkedAt: null,
      removedAt: null
    })

    const res = await h.uploadFile('manual-again.docx', bytes)
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      document: { id: string }
      result: { outcome: string; bookingId: string | null; undoUntil: string | null; message: string }
    }
    expect(body.document.id).toBe('DOC-LINKED-1')
    expect(body.result.outcome).toBe('linked')
    expect(body.result.bookingId).toBe('BK-L1')
    expect(body.result.undoUntil).toBeNull()
    expect(body.result.message.length).toBeGreaterThan(10)
    expect(body.result.message).not.toMatch(/at \w+\.\w+ \(|stack|TypeError|SQL/i)
  })

  test('file linked via a confirmed proposal (linkEventId points to confirmed event) -> outcome linked', async () => {
    const bytes = makeDocx(['MEMORANDUM OF TRANSFER', 'NRIC No.: 000000-00-4801'])
    const confirmedEv: CaseEvent = {
      id: 'EV-PROP-CONF-1',
      seq: 2,
      bookingId: 'BK-L1',
      applicationId: null,
      track: 'legal',
      kind: 'spa_signed',
      occurredAt: '2026-12-08T03:00:00+08:00',
      recordedAt: '2026-12-08T03:00:00+08:00',
      reportedBy: 'Document reader',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'document',
      messageId: null,
      document: null,
      note: null
    }
    h.store.events.push(confirmedEv)
    h.store.docs.set('DOC-CONF-1', {
      id: 'DOC-CONF-1',
      fileName: 'confirmed-prop.docx',
      mime: MIME.docx,
      size: bytes.length,
      sha256: h.shaOf(bytes),
      uploadedBy: 'Nurul Aina',
      uploadedById: PROFILES.nurul,
      uploadedAt: '2026-12-08T03:00:00Z',
      bookingId: 'BK-L1',
      method: 'text',
      docType: 'signed_spa',
      autoEventId: null,
      autoAppliedAt: null,
      proposalEventId: null,
      linkEventId: confirmedEv.id,
      waitingBookingId: null,
      waitingFor: null,
      undoneAt: null,
      undoneBy: null,
      dismissedAt: null,
      unlinkedAt: null,
      removedAt: null
    })

    const res = await h.uploadFile('confirmed-prop-again.docx', bytes)
    expect(res.status).toBe(201)
    const body = (await res.json()) as {
      document: { id: string }
      result: {
        outcome: string
        bookingId: string | null
        eventId: string | null
        undoUntil: string | null
        message: string
      }
    }
    expect(body.document.id).toBe('DOC-CONF-1')
    expect(body.result.outcome).toBe('linked')
    expect(body.result.bookingId).toBe('BK-L1')
    expect(body.result.eventId).toBe('EV-PROP-CONF-1')
    expect(body.result.undoUntil).toBeNull()
    expect(body.result.message.length).toBeGreaterThan(10)
  })

  test('re-upload with live auto event keeps outcome auto', async () => {
    const bytes = makeDocx([
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Testbuyer Linked Syn',
      'NRIC No.: 000000-00-4801',
      'Unit: L-01-01, Mortar Test Residences'
    ])
    const first = await h.uploadFile('spa.docx', bytes)
    expect(first.status).toBe(201)
    const firstBody = (await first.json()) as { result: { outcome: string } }
    expect(firstBody.result.outcome).toBe('auto')

    const second = await h.uploadFile('spa.docx', bytes)
    expect(second.status).toBe(201)
    const secondBody = (await second.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(secondBody.result.outcome).toBe('auto')
    expect(secondBody.result.bookingId).toBe('BK-L1')
  })

  test('re-upload with open provisional proposal keeps outcome proposal', async () => {
    const bytes = makeDocx([
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Wrong Buyer Name',
      'NRIC No.: 000000-00-4801',
      'Unit: L-01-01, Mortar Test Residences'
    ])
    const first = await h.uploadFile('spa-prop.docx', bytes)
    expect(first.status).toBe(201)
    const firstBody = (await first.json()) as { result: { outcome: string } }
    expect(firstBody.result.outcome).toBe('proposal')

    const second = await h.uploadFile('spa-prop.docx', bytes)
    expect(second.status).toBe(201)
    const secondBody = (await second.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(secondBody.result.outcome).toBe('proposal')
    expect(secondBody.result.bookingId).toBe('BK-L1')
  })

  test('re-upload of a file with no booking keeps outcome no_match', async () => {
    const bytes = makeDocx(['PAYSLIP', 'no matching buyer anywhere'])
    const first = await h.uploadFile('orphan.docx', bytes)
    expect(first.status).toBe(201)
    const firstBody = (await first.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(firstBody.result.outcome).toBe('no_match')
    expect(firstBody.result.bookingId).toBeNull()

    const second = await h.uploadFile('orphan.docx', bytes)
    expect(second.status).toBe(201)
    const secondBody = (await second.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(secondBody.result.outcome).toBe('no_match')
    expect(secondBody.result.bookingId).toBeNull()
  })
})

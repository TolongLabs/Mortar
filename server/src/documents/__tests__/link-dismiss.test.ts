/**
 * B1: manual link, dismiss, proposal lifecycle and the 72 h purge of unlinked documents
 * (contracts/B.md, round 2 and 3). Real test database, made-up bookings.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  idOf,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)
const HOUR = 3600_000

describe.skipIf(!TEST_DATABASE_URL)('link, dismiss and purge of documents', () => {
  let env: Env
  const t0 = new Date('2026-12-08T04:00:00Z')
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = t0
  })

  /** Farah uploads a payslip about nobody she can see: stays unlinked. */
  const orphan = async (profile: string = P.farah) => {
    const res = await env.upload(
      profile,
      'orphan.docx',
      makeDocx(['PAYSLIP', 'Month: August 2026', 'no buyer here']),
      MIME.docx
    )
    return ((await res.json()) as { document: { id: string; bookingId: string | null } }).document
  }
  const post = (profile: string, path: string, body?: unknown) =>
    env.call(profile, path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
  const link = (profile: string, id: string, body: unknown) => post(profile, `/api/documents/${id}/link`, body)
  const ownBooking = async () => seedBooking(env, { n: 5, salesOwner: 'Farah Izzati' })

  describe('POST /api/documents/:id/link', () => {
    test('a visible booking: 201, a CONFIRMED staff event that remembers the document, and the document is linked', async () => {
      await ownBooking()
      const doc = await orphan()
      const res = await link(P.farah, doc.id, { bookingId: idOf(5), kind: 'documents_received', document: 'payslip' })
      expect(res.status).toBe(201)
      const body = (await res.json()) as {
        document: { bookingId: string }
        event: { id: string; source: string; status: string; kind: string }
      }
      expect(body.document.bookingId).toBe(idOf(5))
      expect(body.event).toMatchObject({ source: 'staff', status: 'confirmed', kind: 'documents_received' })
      const row = await env.sql`select source_document_id from events where id = ${body.event.id}`
      expect(row[0].source_document_id).toBe(doc.id)
    })

    test('a booking the caller cannot see: 404 and nothing recorded', async () => {
      await seedBooking(env, { n: 1 }) // Nurul's
      const doc = await orphan()
      const res = await link(P.farah, doc.id, { bookingId: idOf(1), kind: 'documents_received', document: 'payslip' })
      expect(res.status).toBe(404)
      expect((await env.db.eventsForBooking(idOf(1))).length).toBe(1)
    })

    test("a document the caller cannot see (someone else's unlinked upload): 404", async () => {
      await ownBooking()
      const doc = await orphan(P.farah)
      const res = await link(P.nurul, doc.id, { bookingId: idOf(5), kind: 'documents_received', document: 'payslip' })
      expect(res.status).toBe(404)
    })

    test("a Manager may link anyone's unlinked document", async () => {
      await ownBooking()
      const doc = await orphan(P.farah)
      const res = await link(P.manager, doc.id, { bookingId: idOf(5), kind: 'documents_received', document: 'payslip' })
      expect(res.status).toBe(201)
    })

    test.each([
      ['a booked event', { kind: 'booked' }],
      ['a loan_submitted event', { kind: 'loan_submitted' }],
      ['documents_received with no document', { kind: 'documents_received' }],
      ['an unknown kind', { kind: 'teleported' }],
      ['no booking id', { kind: 'documents_received', document: 'payslip', bookingId: undefined }]
    ])('%s -> 400 with a reason, nothing recorded', async (_n, fields) => {
      await ownBooking()
      const doc = await orphan()
      const res = await link(P.farah, doc.id, { bookingId: idOf(5), ...fields })
      expect(res.status).toBe(400)
      expect(typeof ((await res.json()) as { error: string }).error).toBe('string')
      expect((await env.db.eventsForBooking(idOf(5))).length).toBe(1)
    })

    test('already linked -> 409, no second event', async () => {
      await ownBooking()
      const doc = await orphan()
      const ok = { bookingId: idOf(5), kind: 'documents_received', document: 'payslip' }
      expect((await link(P.farah, doc.id, ok)).status).toBe(201)
      expect((await link(P.farah, doc.id, ok)).status).toBe(409)
      expect((await env.db.eventsForBooking(idOf(5))).filter((e) => e.kind === 'documents_received')).toHaveLength(1)
    })

    test('no session -> 401', async () => {
      const res = await env.app.fetch(new Request('http://test/api/documents/x/link', { method: 'POST', body: '{}' }))
      expect(res?.status).toBe(401)
    })
  })

  describe('POST /api/documents/:id/dismiss', () => {
    test('an unlinked document: 200 stub, file gone, row kept as "removed"', async () => {
      const doc = await orphan()
      const res = await post(P.farah, `/api/documents/${doc.id}/dismiss`)
      expect(res.status).toBe(200)
      expect(((await res.json()) as { document: { outcome: string } }).document.outcome).toBe('removed')
      expect((await env.call(P.farah, `/api/documents/${doc.id}/file`)).status).toBe(404)
      const row = await env.sql`select removed_at from documents where id = ${doc.id}`
      expect(row).toHaveLength(1)
      expect(row[0].removed_at).not.toBeNull()
      const bytes = await env.sql`select count(*)::int as n from document_files where document_id = ${doc.id}`
      expect(bytes[0].n).toBe(0)
    })

    test('a document linked to a booking cannot be dismissed: 409, file still there', async () => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.nurul, 'p.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const { document } = (await res.json()) as { document: { id: string } }
      expect((await post(P.nurul, `/api/documents/${document.id}/dismiss`)).status).toBe(409)
      expect((await env.call(P.nurul, `/api/documents/${document.id}/file`)).status).toBe(200)
    })

    test('someone who cannot see the unlinked document: 404', async () => {
      const doc = await orphan(P.farah)
      expect((await post(P.nurul, `/api/documents/${doc.id}/dismiss`)).status).toBe(404)
      expect((await env.call(P.farah, `/api/documents/${doc.id}/file`)).status).toBe(200)
    })
  })

  describe('72 hours for a document nobody linked', () => {
    test('still there at 71 h, gone at 73 h (a later request finds it removed)', async () => {
      const doc = await orphan()
      env.clock.now = new Date(t0.getTime() + 71 * HOUR)
      expect((await env.call(P.farah, `/api/documents/${doc.id}/file`)).status).toBe(200)
      env.clock.now = new Date(t0.getTime() + 73 * HOUR)
      expect((await env.call(P.farah, `/api/documents/${doc.id}/file`)).status).toBe(404)
      const bytes = await env.sql`select count(*)::int as n from document_files where document_id = ${doc.id}`
      expect(bytes[0].n).toBe(0)
    })

    test('a linked document is never purged', async () => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.nurul, 'p.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const { document } = (await res.json()) as { document: { id: string } }
      env.clock.now = new Date(t0.getTime() + 200 * HOUR)
      expect((await env.call(P.nurul, `/api/documents/${document.id}/file`)).status).toBe(200)
    })
  })

  describe('proposal lifecycle', () => {
    const proposal = async () => {
      await seedBooking(env, { n: 1 })
      // Exact IC, wrong name: a proposal on booking 1, linked to it at once.
      const res = await env.upload(
        P.nurul,
        'spa.docx',
        makeDocx([
          'SALE AND PURCHASE AGREEMENT',
          'Signed by the Purchaser and the Vendor',
          'Name: Somebody Else Entirely',
          `NRIC No.: ${icOf(1)}`
        ]),
        MIME.docx
      )
      const body = (await res.json()) as {
        document: { id: string; bookingId: string | null }
        result: { outcome: string; eventId: string }
      }
      expect(body.result.outcome).toBe('proposal')
      return body
    }
    const review = (eventId: string, decision: string) =>
      post(P.nurul, `/api/events/${eventId}/review`, { decision, reviewer: 'Nurul Aina' })

    test("a proposal links the document to its candidate booking at once (visible to that booking's scope)", async () => {
      const p = await proposal()
      expect(p.document.bookingId).toBe(idOf(1))
      expect((await env.call(P.nurul, `/api/documents/${p.document.id}/file`)).status).toBe(200)
      expect((await env.call(P.farah, `/api/documents/${p.document.id}/file`)).status).toBe(404)
    })

    test('confirming keeps the document on the booking', async () => {
      const p = await proposal()
      expect((await review(p.result.eventId, 'confirm')).status).toBe(200)
      const row = await env.sql`select booking_id from documents where id = ${p.document.id}`
      expect(row[0].booking_id).toBe(idOf(1))
    })

    test('dismissing sets the document back to unlinked, visible to uploader and Managers only, 72 h clock restarts', async () => {
      const p = await proposal()
      expect((await review(p.result.eventId, 'dismiss')).status).toBe(200)
      const row = await env.sql`select booking_id from documents where id = ${p.document.id}`
      expect(row[0].booking_id).toBeNull()
      expect((await env.call(P.manager, `/api/documents/${p.document.id}/file`)).status).toBe(200)
      env.clock.now = new Date(t0.getTime() + 71 * HOUR)
      expect((await env.call(P.nurul, `/api/documents/${p.document.id}/file`)).status).toBe(200)
      env.clock.now = new Date(t0.getTime() + 73 * HOUR)
      expect((await env.call(P.nurul, `/api/documents/${p.document.id}/file`)).status).toBe(404)
    })

    test('a document with a pending proposal is not purged and cannot be dismissed as unlinked', async () => {
      const p = await proposal()
      env.clock.now = new Date(t0.getTime() + 200 * HOUR)
      expect((await env.call(P.nurul, `/api/documents/${p.document.id}/file`)).status).toBe(200)
      expect((await post(P.nurul, `/api/documents/${p.document.id}/dismiss`)).status).toBe(409)
    })
  })

  test('identity helper sanity', () => {
    expect(nameOf(5)).toContain('Number5')
  })
})

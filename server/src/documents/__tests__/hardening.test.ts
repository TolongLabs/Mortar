/**
 * Final-review hardening of the document server (#191): masking leaks, the AI date check, the DOCX size cap,
 * and the lock, purge and review races. Made-up data only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { askDocumentAi } from '../ai'
import { extractText } from '../extract'
import { maskForAi } from '../mask'
import { MIME, makeDocx, zip } from './files'
import { PROFILES as P, TEST_DATABASE_URL, cleanup, icOf, idOf, makeEnv, reset, seedBooking, type Env } from './harness'

setDefaultTimeout(60_000)
const HOUR = 3600_000

describe('masking (finding 5, 12)', () => {
  test('an ALL-CAPS street line is masked', () => {
    const { masked } = maskForAi('NO. 12, JALAN 5/32, TAMAN INDAH\nsomething else')
    expect(masked).not.toMatch(/JALAN|TAMAN|5\/32/)
  })
  test('an IC written with spaced dashes is masked whole', () => {
    const { masked } = maskForAi('IC: 900102 - 14 - 5678 end')
    expect(masked).not.toMatch(/5678|14/)
  })
  test('a known name only matches whole words, and a month-like name is left alone', () => {
    const known = [{ kind: 'name' as const, value: 'Ali' }]
    expect(maskForAi('the alignment is fine', known).masked).toContain('alignment')
    const may = maskForAi('Signed on 5 May 2026', [{ kind: 'name', value: 'May' }])
    expect(may.masked).toContain('5 May 2026')
  })
  test('letters that only look like digits are not an IC (the guard counts real digits)', () => {
    expect(maskForAi('code IlIlIl-lI-IlIl').masked).not.toContain('[IC_')
  })
})

describe('AI answer with an impossible date (finding 9)', () => {
  test('one bad date drops that date only, not the whole answer', async () => {
    const answer = { docType: 'payslip', ics: [], dates: ['2026-13-45', '2026-09-04'], appointmentDate: '0000-00-00' }
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), {
        status: 200
      })) as unknown as typeof fetch
    const r = await askDocumentAi({ text: 'PAYSLIP', known: [], assistant: { apiKey: 'k', fetchImpl } })
    expect(r?.docType?.value).toBe('payslip')
    expect(r?.dates.map((d) => d.value)).toEqual(['2026-09-04'])
    expect(r?.appointmentDate).toBeNull()
  })
})

describe('DOCX size cap (finding 8)', () => {
  test('a Word file that would unpack past the cap is refused before it is read', async () => {
    const big = zip({ 'word/document.xml': '<w:document/>', 'word/media/x.bin': 'a'.repeat(51 * 1024 * 1024) })
    await expect(extractText(big, MIME.docx)).rejects.toThrow(/too large/)
  })
})

describe.skipIf(!TEST_DATABASE_URL)('races, purge and review through the app', () => {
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
    env.hooks.beforeAttach = null
  })

  const post = (profile: string, path: string, body?: unknown) =>
    env.call(profile, path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) })
  const wrongName = [
    'SALE AND PURCHASE AGREEMENT',
    'Signed by the Purchaser and the Vendor',
    'Name: Somebody Else Entirely'
  ]
  const proposal = async () => {
    await seedBooking(env, { n: 1 })
    const res = await env.upload(P.nurul, 'spa.docx', makeDocx([...wrongName, `NRIC No.: ${icOf(1)}`]), MIME.docx)
    const body = (await res.json()) as { document: { id: string }; result: { outcome: string; eventId: string } }
    expect(body.result.outcome).toBe('proposal')
    return body
  }
  const cancelledEvent = (n: number) => ({
    id: `B4TEST-EV-${n}-cancel`,
    bookingId: idOf(n),
    applicationId: null,
    track: 'sales' as const,
    kind: 'cancelled' as const,
    occurredAt: '2026-09-18T10:00:00+08:00',
    recordedAt: '2026-09-18T10:00:00+08:00',
    reportedBy: 'Farah Izzati',
    verifiedBy: 'Farah Izzati',
    status: 'confirmed' as const,
    source: 'staff' as const,
    messageId: null,
    document: null,
    note: null
  })
  const orphan = async () => {
    const res = await env.upload(P.farah, 'orphan.docx', makeDocx(['PAYSLIP', 'no buyer here']), MIME.docx)
    return ((await res.json()) as { document: { id: string } }).document
  }

  test('finding 1: a confirmed proposal keeps its event id in the list and on a re-upload', async () => {
    const p = await proposal()
    const ok = await post(P.nurul, `/api/events/${p.result.eventId}/review`, {
      decision: 'confirm',
      reviewer: 'Nurul Aina'
    })
    expect(ok.status).toBe(200)
    const list = (await (await env.call(P.nurul, `/api/bookings/${idOf(1)}/documents`)).json()) as {
      documents: { eventId: string | null }[]
    }
    expect(list.documents[0]!.eventId).toBe(p.result.eventId)
    const again = await env.upload(P.nurul, 'spa.docx', makeDocx([...wrongName, `NRIC No.: ${icOf(1)}`]), MIME.docx)
    const body = (await again.json()) as { result: { eventId: string | null; bookingId: string | null } }
    expect(body.result.bookingId).toBe(idOf(1))
    expect(body.result.eventId).toBe(p.result.eventId)
  })

  test('finding 2: a proposal is judged again under the lock (booking cancelled meanwhile -> nothing recorded)', async () => {
    await seedBooking(env, { n: 1 })
    env.hooks.beforeAttach = async () => {
      await env.db.insertEvent(cancelledEvent(1))
    }
    const res = await env.upload(P.nurul, 'spa.docx', makeDocx([...wrongName, `NRIC No.: ${icOf(1)}`]), MIME.docx)
    const body = (await res.json()) as { result: { outcome: string } }
    expect(body.result.outcome).toBe('no_match')
    const docEvents = (await env.db.eventsForBooking(idOf(1))).filter((e) => e.source === 'document')
    expect(docEvents).toHaveLength(0)
  })

  test('finding 3: a manual link is judged under the lock (409 when the booking is cancelled meanwhile, 400 stays 400)', async () => {
    await seedBooking(env, { n: 1, salesOwner: 'Farah Izzati' })
    const doc = await orphan()
    const link = (id: string, body: unknown) => post(P.farah, `/api/documents/${id}/link`, body)
    const noSpa = await link(doc.id, { bookingId: idOf(1), kind: 'loan_agreement_signed' })
    expect(noSpa.status).toBe(400)
    env.hooks.beforeAttach = async () => {
      await env.db.insertEvent(cancelledEvent(1))
    }
    const late = await link(doc.id, { bookingId: idOf(1), kind: 'documents_received', document: 'payslip' })
    expect(late.status).toBe(409)
    expect(
      (await env.db.eventsForBooking(idOf(1))).filter((e) => e.source === 'staff' && e.kind === 'documents_received')
    ).toHaveLength(0)
    expect((await env.db.getDocument(doc.id))!.bookingId).toBeNull()
  })

  test('finding 6: link and dismiss purge first, so a document past 72 h cannot be linked or dismissed', async () => {
    await seedBooking(env, { n: 1, salesOwner: 'Farah Izzati' })
    const a = await orphan()
    const b = await orphan()
    env.clock.now = new Date(t0.getTime() + 100 * HOUR)
    const linked = await post(P.farah, `/api/documents/${a.id}/link`, {
      bookingId: idOf(1),
      kind: 'documents_received',
      document: 'payslip'
    })
    expect(linked.status).toBe(409)
    expect((await post(P.farah, `/api/documents/${b.id}/dismiss`)).status).toBe(409)
  })

  test('finding 14: an unlinked document is purged at exactly 72 h', async () => {
    const d = await orphan()
    env.clock.now = new Date(t0.getTime() + 72 * HOUR)
    expect((await env.call(P.farah, `/api/documents/${d.id}/file`)).status).toBe(404)
  })

  test('finding 10: dismissing a proposal writes the given unlink time in the same step', async () => {
    const p = await proposal()
    const at = '2026-12-20T00:00:00.000Z'
    await env.db.reviewEvent(p.result.eventId, 'superseded', 'Nurul Aina', '2026-09-18T09:00:00+08:00', undefined, at)
    const row = await env.sql`select booking_id, unlinked_at from documents where id = ${p.document.id}`
    expect(row[0].booking_id).toBeNull()
    expect(new Date(row[0].unlinked_at).toISOString()).toBe(at)
  })
})

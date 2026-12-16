/**
 * PR 3 AC3 and AC8, documents: the pipeline (an upload recorded automatically) and the link route
 * stamp what they record with the shared clock's day in Malaysia, not 18 September. Real app and
 * test database through the document harness, clock set per test. Skipped without
 * `TEST_DATABASE_URL` (the run.sh fails on a skip).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('real dates: documents are stamped with the clock day', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = new Date('2026-12-15T10:00:00+08:00')
  })

  test('an upload recorded automatically carries 2026-12-15, not 2026-09-18', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    const res = await env.upload(P.nurul, 'Payslip.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
    expect(res.status).toBe(201)
    const body = (await res.json()) as { result: { outcome: string; eventId: string } }
    expect(body.result.outcome).toBe('auto')
    const event = await env.db.getEvent(body.result.eventId)
    expect(event?.recordedAt).toBe('2026-12-15T10:00:00+08:00')
    expect(event?.occurredAt.slice(0, 10)).toBe('2026-12-15')
  })

  test('past midnight in Malaysia the next upload is stamped with the new day', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    env.clock.now = new Date('2026-12-16T00:20:00+08:00')
    const res = await env.upload(P.nurul, 'Payslip.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
    const body = (await res.json()) as { result: { eventId: string } }
    expect((await env.db.getEvent(body.result.eventId))?.recordedAt).toBe('2026-12-16T00:20:00+08:00')
  })

  test('linking a document by hand records the update on the clock day', async () => {
    await seedBooking(env, { n: 5, salesOwner: 'Farah Izzati' })
    const upload = await env.upload(
      P.farah,
      'orphan.docx',
      makeDocx(['PAYSLIP', 'Month: August 2026', 'no buyer here']),
      MIME.docx
    )
    const doc = ((await upload.json()) as { document: { id: string } }).document
    const res = await env.call(P.farah, `/api/documents/${doc.id}/link`, {
      method: 'POST',
      body: JSON.stringify({ bookingId: idOf(5), kind: 'documents_received', document: 'payslip' })
    })
    expect(res.status).toBe(201)
    const { event } = (await res.json()) as { event: { recordedAt: string; occurredAt: string } }
    expect(event.recordedAt).toBe('2026-12-15T10:00:00+08:00')
    expect(event.occurredAt.slice(0, 10)).toBe('2026-12-15')
  })
})

/**
 * #211: re-uploading a file already attached to a booking (by hand or through a
 * confirmed proposal) answers with outcome `linked`. Real test database.
 * Run with TEST_DATABASE_URL set.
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
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('POST /api/documents linked re-upload (DB)', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.aiCalls.length = 0
  })

  const post = (profile: string, path: string, body: unknown) =>
    env.call(profile, path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })

  test('file attached by hand -> re-upload answers outcome linked with bookingId and plain message', async () => {
    await seedBooking(env, { n: 1 })
    const bytes = makeDocx(['PAYSLIP', 'no buyer here'])
    const first = await env.upload(P.nurul, 'payslip.docx', bytes, MIME.docx)
    expect(first.status).toBe(201)
    const firstBody = (await first.json()) as { document: { id: string }; result: { outcome: string } }
    expect(firstBody.result.outcome).toBe('no_match')

    const linked = await post(P.nurul, `/api/documents/${firstBody.document.id}/link`, {
      bookingId: idOf(1),
      kind: 'documents_received',
      document: 'payslip'
    })
    expect(linked.status).toBe(201)

    const again = await env.upload(P.nurul, 'payslip-copy.docx', bytes, MIME.docx)
    expect(again.status).toBe(201)
    const body = (await again.json()) as {
      document: { id: string }
      result: { outcome: string; bookingId: string | null; undoUntil: string | null; message: string }
    }
    expect(body.document.id).toBe(firstBody.document.id)
    expect(body.result.outcome).toBe('linked')
    expect(body.result.bookingId).toBe(idOf(1))
    expect(body.result.undoUntil).toBeNull()
    expect(body.result.message.length).toBeGreaterThan(10)
    expect(body.result.message).not.toMatch(/at \w+\.\w+ \(|stack|TypeError|SQL/i)
  })

  test('file linked via a confirmed proposal -> re-upload answers outcome linked with bookingId', async () => {
    await seedBooking(env, { n: 1 })
    const bytes = makeDocx([
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Wrong Buyer Name',
      `NRIC No.: ${icOf(1)}`
    ])
    const first = await env.upload(P.nurul, 'spa.docx', bytes, MIME.docx)
    expect(first.status).toBe(201)
    const firstBody = (await first.json()) as {
      document: { id: string }
      result: { outcome: string; eventId: string | null }
    }
    expect(firstBody.result.outcome).toBe('proposal')

    const ok = await post(P.nurul, `/api/events/${firstBody.result.eventId}/review`, {
      decision: 'confirm',
      reviewer: 'Nurul Aina'
    })
    expect(ok.status).toBe(200)

    const again = await env.upload(P.nurul, 'spa-copy.docx', bytes, MIME.docx)
    expect(again.status).toBe(201)
    const body = (await again.json()) as {
      document: { id: string }
      result: {
        outcome: string
        bookingId: string | null
        eventId: string | null
        undoUntil: string | null
        message: string
      }
    }
    expect(body.document.id).toBe(firstBody.document.id)
    expect(body.result.outcome).toBe('linked')
    expect(body.result.bookingId).toBe(idOf(1))
    expect(body.result.eventId).toBe(firstBody.result.eventId)
    expect(body.result.undoUntil).toBeNull()
    expect(body.result.message.length).toBeGreaterThan(10)
  })

  test('re-upload with live auto event keeps outcome auto', async () => {
    await seedBooking(env, { n: 1 })
    const bytes = makeDocx(textFor('payslip', 1))
    const first = await env.upload(P.nurul, 'payslip-auto.docx', bytes, MIME.docx)
    expect(((await first.json()) as { result: { outcome: string } }).result.outcome).toBe('auto')

    const again = await env.upload(P.nurul, 'payslip-auto.docx', bytes, MIME.docx)
    expect(again.status).toBe(201)
    const body = (await again.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(body.result.outcome).toBe('auto')
    expect(body.result.bookingId).toBe(idOf(1))
  })

  test('re-upload with open provisional proposal keeps outcome proposal', async () => {
    await seedBooking(env, { n: 1 })
    const bytes = makeDocx([
      'SALE AND PURCHASE AGREEMENT',
      'Signed by the Purchaser and the Vendor',
      'Name: Wrong Buyer Name',
      `NRIC No.: ${icOf(1)}`
    ])
    const first = await env.upload(P.nurul, 'spa-open.docx', bytes, MIME.docx)
    expect(((await first.json()) as { result: { outcome: string } }).result.outcome).toBe('proposal')

    const again = await env.upload(P.nurul, 'spa-open.docx', bytes, MIME.docx)
    expect(again.status).toBe(201)
    const body = (await again.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(body.result.outcome).toBe('proposal')
    expect(body.result.bookingId).toBe(idOf(1))
  })

  test('re-upload of an unlinked file with no booking keeps outcome no_match', async () => {
    const bytes = makeDocx(['PAYSLIP', 'no matching buyer anywhere'])
    const first = await env.upload(P.nurul, 'orphan.docx', bytes, MIME.docx)
    expect(((await first.json()) as { result: { outcome: string } }).result.outcome).toBe('no_match')

    const again = await env.upload(P.nurul, 'orphan.docx', bytes, MIME.docx)
    expect(again.status).toBe(201)
    const body = (await again.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(body.result.outcome).toBe('no_match')
    expect(body.result.bookingId).toBeNull()
  })
})

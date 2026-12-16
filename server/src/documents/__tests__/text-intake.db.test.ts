/**
 * DB integration tests for POST /api/documents/text (AC4):
 * persistence as text/plain in `documents` + `document_files`, session access scope,
 * AI masking/proposal cap, and Delete Demo Data cleanup.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { deleteDemoData } from '../../../db/reset'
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

describe.skipIf(!TEST_DATABASE_URL)('POST /api/documents/text (DB)', () => {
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
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })

  const postText = async (profile: string, text: string) => {
    const res = await env.call(profile, '/api/documents/text', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text })
    })
    const clone = res.clone()
    const json = (await clone.json().catch(() => null)) as { document?: { id?: string } } | null
    if (json?.document?.id) env.createdDocumentIds.push(json.document.id)
    return res
  }

  test('stores text/plain in documents, serves it back, and proposes an update for a person to confirm', async () => {
    await seedBooking(env, { n: 1 })
    const message = textFor('signed_spa', 1).join('\n')
    const res = await postText(P.nurul, message)
    expect(res.status).toBe(201)

    const body = (await res.json()) as {
      document: { id: string; mime: string; bookingId: string | null }
      result: { outcome: string; bookingId: string | null }
    }
    expect(body.document.mime).toBe('text/plain')
    expect(body.result.outcome).toBe('proposal')
    expect(body.result.bookingId).toBe(idOf(1))

    const rows = await env.sql`select mime, method from documents where id = ${body.document.id}`
    expect(rows[0]?.mime).toBe('text/plain')
    expect(rows[0]?.method).toBe('text')

    const fileRes = await env.call(P.nurul, `/api/documents/${body.document.id}/file`)
    expect(fileRes.status).toBe(200)
    expect(fileRes.headers.get('content-type')).toBe('text/plain')
    expect(await fileRes.text()).toBe(message)
  })

  test('does not match a booking the session cannot open', async () => {
    await seedBooking(env, { n: 2, salesOwner: 'Farah Izzati' })
    const res = await postText(P.nurul, textFor('signed_spa', 2).join('\n'))
    expect(res.status).toBe(201)
    const body = (await res.json()) as { result: { outcome: string; bookingId: string | null } }
    expect(body.result.outcome).toBe('no_match')
    expect(body.result.bookingId).toBeNull()
  })

  test('masks PII before AI backup and caps AI-assisted text at proposal', async () => {
    await seedBooking(env, { n: 3 })
    env.ai.answer = { docType: 'signed_spa', confidence: 'high' }
    const message = [`Hi, update for ${nameOf(3)}`, `NRIC No.: ${icOf(3)}`, 'Phone: +60 00-000 4703'].join('\n')

    const res = await postText(P.nurul, message)
    expect(res.status).toBe(201)
    const body = (await res.json()) as { result: { outcome: string; bookingId: string | null } }

    expect(env.aiCalls).toHaveLength(1)
    expect(env.aiCalls[0]!.body).not.toContain(icOf(3))
    expect(env.aiCalls[0]!.body).not.toContain(nameOf(3))
    expect(env.aiCalls[0]!.body).not.toContain('+60 00-000 4703')
    expect(body.result.outcome).toBe('proposal')
    expect(body.result.bookingId).toBe(idOf(3))
  })

  test('Delete Demo Data removes text documents attached to demo bookings and keeps visitor text documents', async () => {
    await seedBooking(env, { n: 4 })
    await seedBooking(env, { n: 5 })
    await env.sql`update bookings set demo_seed = true where id = ${idOf(4)}`
    await env.sql`update bookings set demo_seed = false where id = ${idOf(5)}`

    const demoRes = await postText(P.nurul, textFor('signed_spa', 4).join('\n'))
    const visitorRes = await postText(P.nurul, textFor('signed_spa', 5).join('\n'))
    expect(demoRes.status).toBe(201)
    expect(visitorRes.status).toBe(201)

    const demoDocId = ((await demoRes.json()) as { document: { id: string } }).document.id
    const visitorDocId = ((await visitorRes.json()) as { document: { id: string } }).document.id

    await deleteDemoData(env.sql)

    const remainingDemo = await env.sql`select id from documents where id = ${demoDocId}`
    const remainingVisitor = await env.sql`select id from documents where id = ${visitorDocId}`
    expect(remainingDemo).toHaveLength(0)
    expect(remainingVisitor).toHaveLength(1)
  })

  test('Delete Demo Data removes a paper kept for a demo booking and keeps one kept for a visitor booking', async () => {
    await seedBooking(env, { n: 6 })
    await seedBooking(env, { n: 7 })
    await env.sql`update bookings set demo_seed = true where id = ${idOf(6)}`
    await env.sql`update bookings set demo_seed = false where id = ${idOf(7)}`

    // No bank is recorded yet, so each offer is kept for its booking and not linked to it.
    const keep = async (n: number) => {
      const res = await postText(P.nurul, textFor('letter_of_offer', n).join('\n'))
      const body = (await res.json()) as { document: { id: string }; result: { outcome: string } }
      expect(body.result.outcome).toBe('waiting')
      return body.document.id
    }
    const demoDocId = await keep(6)
    const visitorDocId = await keep(7)

    await deleteDemoData(env.sql)

    expect(await env.sql`select id from documents where id = ${demoDocId}`).toHaveLength(0)
    expect(await env.sql`select document_id from document_files where document_id = ${demoDocId}`).toHaveLength(0)
    expect((await env.db.waitingDocuments(idOf(7))).map((d) => d.id)).toEqual([visitorDocId])
  })
})

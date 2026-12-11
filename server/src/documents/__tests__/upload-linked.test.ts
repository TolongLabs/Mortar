/**
 * #211: uploading again a file that is already on a booking, by hand or through a confirmed proposal, answers
 * the new outcome `linked` (not `no_match`). Real test database, made-up bookings, same harness as upload.test.ts.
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

interface Body {
  document: { id: string; bookingId: string | null }
  result: {
    outcome: string
    bookingId: string | null
    eventId: string | null
    undoUntil: string | null
    message: string
    reasons: string[]
  }
}

describe.skipIf(!TEST_DATABASE_URL)('POST /api/documents on a file that is already linked (#211)', () => {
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
    env.clock.now = new Date('2026-12-08T04:00:00Z')
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })

  const send = async (profile: string, lines: string[], name = 'doc.docx') => {
    const res = await env.upload(profile, name, makeDocx(lines), MIME.docx)
    return { status: res.status, ...((await res.json()) as Body) }
  }
  const post = (profile: string, path: string, body: unknown) =>
    env.call(profile, path, { method: 'POST', body: JSON.stringify(body) })
  /** A payslip with no buyer in it: stays unlinked until a person attaches it. */
  const orphanLines = ['PAYSLIP', 'Month: August 2026', 'no buyer here']
  /** Exact IC, someone else's printed name: an exact match that is not sure, so a proposal. */
  const conflictLines = (n: number) => [
    'SALE AND PURCHASE AGREEMENT',
    'Signed by the Purchaser and the Vendor',
    'Name: Somebody Else Entirely',
    `NRIC No.: ${icOf(n)}`
  ]
  const attachByHand = async (profile: string, documentId: string) => {
    const res = await post(profile, `/api/documents/${documentId}/link`, {
      bookingId: idOf(1),
      kind: 'documents_received',
      document: 'payslip'
    })
    expect(res.status).toBe(201)
    return ((await res.json()) as { event: { id: string } }).event
  }

  describe('a file with a booking and no live automatic update and no open proposal -> linked', () => {
    test('attached by hand: outcome linked with the booking, the same document, a plain message and no new event', async () => {
      await seedBooking(env, { n: 1 })
      const first = await send(P.nurul, orphanLines)
      expect(first.result.outcome).toBe('no_match')
      const event = await attachByHand(P.nurul, first.document.id)
      const before = (await env.db.eventsForBooking(idOf(1))).length

      const again = await send(P.nurul, orphanLines)
      expect(again.status).toBe(201)
      expect(again.result.outcome).toBe('linked')
      expect(again.result.bookingId).toBe(idOf(1))
      expect(again.result.eventId).toBe(event.id)
      expect(again.result.undoUntil).toBeNull()
      expect(again.document.id).toBe(first.document.id)
      expect(again.result.message).toMatch(/already/i)
      expect(again.result.message).not.toMatch(/could not match|no_match|undefined/i)
      expect(again.result.reasons).toEqual([])
      expect((await env.db.eventsForBooking(idOf(1))).length).toBe(before)
    })

    test('through a confirmed proposal: outcome linked', async () => {
      await seedBooking(env, { n: 1 })
      const proposal = await send(P.nurul, conflictLines(1))
      expect(proposal.result.outcome).toBe('proposal')
      const confirm = await post(P.nurul, `/api/events/${proposal.result.eventId}/review`, {
        decision: 'confirm',
        reviewer: 'Nurul Aina'
      })
      expect(confirm.status).toBe(200)

      const again = await send(P.nurul, conflictLines(1))
      expect(again.result.outcome).toBe('linked')
      expect(again.result.bookingId).toBe(idOf(1))
      expect(again.document.id).toBe(proposal.document.id)
    })

    test('a Manager re-uploading a file linked to a booking by someone else also gets linked', async () => {
      await seedBooking(env, { n: 1 })
      const first = await send(P.nurul, orphanLines)
      await attachByHand(P.nurul, first.document.id)
      const again = await send(P.manager, orphanLines)
      expect(again.result.outcome).toBe('linked')
      expect(again.result.bookingId).toBe(idOf(1))
    })
  })

  describe('everything else keeps its outcome', () => {
    test('a live automatic update still answers auto, with the Undo deadline', async () => {
      await seedBooking(env, { n: 1 })
      const first = await send(P.nurul, textFor('signed_spa', 1))
      expect(first.result.outcome).toBe('auto')
      const again = await send(P.nurul, textFor('signed_spa', 1))
      expect(again.result.outcome).toBe('auto')
      expect(again.result.undoUntil).toBeTruthy()
      expect(again.document.id).toBe(first.document.id)
    })

    test('an open proposal still answers proposal', async () => {
      await seedBooking(env, { n: 1 })
      const first = await send(P.nurul, conflictLines(1))
      const again = await send(P.nurul, conflictLines(1))
      expect(first.result.outcome).toBe('proposal')
      expect(again.result.outcome).toBe('proposal')
      expect(again.document.id).toBe(first.document.id)
    })

    test('a file with no booking is read afresh: a new document and no_match, never linked', async () => {
      const first = await send(P.nurul, orphanLines)
      const again = await send(P.nurul, orphanLines)
      expect(first.result.outcome).toBe('no_match')
      expect(again.result.outcome).toBe('no_match')
      expect(again.result.bookingId).toBeNull()
      expect(again.document.bookingId).toBeNull()
    })

    test('someone who may not open that booking is not told it is linked, and the booking id is not leaked', async () => {
      await seedBooking(env, { n: 1 }) // Nurul's booking; Farah cannot see it
      const first = await send(P.nurul, orphanLines)
      await attachByHand(P.nurul, first.document.id)
      const again = await send(P.farah, orphanLines)
      expect(again.result.outcome).toBe('no_match')
      expect(again.result.bookingId).toBeNull()
      expect(JSON.stringify(again)).not.toContain(idOf(1))
    })
  })
})

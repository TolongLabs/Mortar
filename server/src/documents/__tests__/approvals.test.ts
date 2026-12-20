/**
 * T2: a person confirms every loan approval and every kept paper (AC2-AC5).
 * Real test database, made-up bookings only. Tests pin only the strings the plan names.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { DEMO_PROFILES, REFERENCE_DATE, summarizeCases } from '@mortar/core'
import { createDocumentPipeline } from '../pipeline'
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

const APPROVAL = 'A person confirms every loan approval.'
const SIGNING = 'A person confirms every SPA signing.'
const KEPT = 'This paper was kept from earlier, so a person must check it.'
const AI_HELP = 'Mortar needed AI help to read this file, so a person must check it.'

describe.skipIf(!TEST_DATABASE_URL)('approvals and kept papers', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = new Date('2026-09-18T04:00:00Z')
    env.aiCalls.length = 0
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })

  type Up = { result: { outcome: string; eventId: string | null; message: string; reasons: string[] } }
  const drop = async (lines: string[], name: string) =>
    (await (await env.upload(P.manager, name, makeDocx(lines), MIME.docx)).json()) as Up
  const post = (path: string, body: unknown) =>
    env.call(P.manager, path, { method: 'POST', body: JSON.stringify(body) })
  const bankStatus = async (n: number, bank = 'Apex Bank') =>
    summarizeCases(await env.db.caseData(), REFERENCE_DATE)
      .find((s) => s.bookingId === idOf(n))!
      .applications.find((a) => a.bank === bank)?.status

  /** Uploads the signed SPA for buyer n and confirms it, as staff do. */
  const signSpa = async (n: number) => {
    const up = await drop(textFor('signed_spa', n), 'spa.docx')
    expect(up.result.outcome).toBe('proposal')
    const res = await post(`/api/events/${up.result.eventId}/review`, { decision: 'confirm', reviewer: 'Robert Khoo' })
    expect(res.status).toBe(200)
  }

  test('AC2: an on-time approval letter is a proposal and the bank does not change until Confirm', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    const before = await bankStatus(1)
    const up = await drop(textFor('letter_of_offer', 1), 'offer.docx')
    expect(up.result.outcome).toBe('proposal')
    expect(up.result.reasons).toContain(APPROVAL)
    expect(await bankStatus(1)).toBe(before)
    const res = await post(`/api/events/${up.result.eventId}/review`, { decision: 'confirm', reviewer: 'Robert Khoo' })
    expect(res.status).toBe(200)
    expect(await bankStatus(1)).toBe('approved')
  })

  test('AC4 no AI: a proposal that never used AI does not say it needed AI help', async () => {
    await seedBooking(env, { n: 2, banks: ['Apex Bank'] })
    const up = await drop(textFor('letter_of_offer', 2), 'offer.docx')
    expect(up.result.outcome).toBe('proposal')
    expect(env.aiCalls).toHaveLength(0)
    expect(up.result.reasons).not.toContain(AI_HELP)
    expect(up.result.reasons.join(' ')).not.toContain('AI help')
  })

  test('AC4 AI used: the proposal still carries the AI reason, and is never automatic', async () => {
    await seedBooking(env, { n: 3 })
    env.ai.answer = { docType: 'payslip' }
    const up = await drop(['Kindly find the attached.', `NRIC No.: ${icOf(3)}`, 'Regards'], 'vague.docx')
    expect(env.aiCalls.length).toBe(1)
    expect(up.result.outcome).toBe('proposal')
    expect(up.result.reasons).toContain(AI_HELP)
  })

  test('AC5: the upload message for a kept paper', async () => {
    await seedBooking(env, { n: 4 })
    const up = await drop(textFor('letter_of_offer', 4), 'offer.docx')
    expect(up.result.outcome).toBe('waiting')
    expect(up.result.message).toBe(
      'Saved for up to 90 days, or 72 hours after the booking closes. Mortar will bring up offer.docx for your check once the loan application to Apex Bank is recorded.'
    )
    expect(up.result.message).not.toContain('by itself')
  })

  test('AC3: a kept paper that is not a loan approval also waits for a person', async () => {
    await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
    expect((await drop(textFor('loan_agreement_signed', 5), 'loan.docx')).result.outcome).toBe('waiting')
    await signSpa(5)
    const events = await env.db.eventsForBooking(idOf(5))
    const kept = events.filter((e) => e.kind === 'loan_agreement_signed')
    expect(kept.map((e) => e.status)).toEqual(['provisional'])
  })

  test('control: a fresh loan agreement after the SPA is still automatic (kept is only for kept papers)', async () => {
    await seedBooking(env, { n: 6, banks: ['Apex Bank'] })
    await signSpa(6)
    expect((await drop(textFor('loan_agreement_signed', 6), 'loan.docx')).result.outcome).toBe('auto')
  })

  test('a clean signed SPA waits for a person, and signs the booking only on Confirm', async () => {
    await seedBooking(env, { n: 7 })
    const up = await drop(textFor('signed_spa', 7), 'spa.docx')
    expect(up.result.outcome).toBe('proposal')
    expect(up.result.reasons).toEqual([SIGNING])
    const signed = async () => (await env.db.eventsForBooking(idOf(7))).filter((e) => e.kind === 'spa_signed')
    expect((await signed()).map((e) => e.status)).toEqual(['provisional'])
    await post(`/api/events/${up.result.eventId}/review`, { decision: 'confirm', reviewer: 'Robert Khoo' })
    expect((await signed()).map((e) => e.status)).toEqual(['confirmed'])
  })

  describe('a booking holds one confirmed signing (#607)', () => {
    const byHand = (n: number) =>
      post('/api/events', { bookingId: idOf(n), track: 'legal', kind: 'spa_signed', reportedBy: 'Robert Khoo' })
    const review = (eventId: string | null, decision: string) =>
      post(`/api/events/${eventId}/review`, { decision, reviewer: 'Robert Khoo' })
    const signings = async (n: number) =>
      (await env.db.eventsForBooking(idOf(n))).filter((e) => e.kind === 'spa_signed' && e.status === 'confirmed')

    test('recorded by hand while the uploaded SPA waits: Confirm is refused with the reason, Dismiss works', async () => {
      await seedBooking(env, { n: 13 })
      const up = await drop(textFor('signed_spa', 13), 'spa.docx')
      expect((await byHand(13)).status).toBe(200)
      const refused = await review(up.result.eventId, 'confirm')
      expect(refused.status).toBe(409)
      expect(((await refused.json()) as { error: string }).error).toBe('The signed eSPA is already on record.')
      expect(await signings(13)).toHaveLength(1)
      expect((await review(up.result.eventId, 'dismiss')).status).toBe(200)
    })

    test('recorded by hand twice: the second is refused', async () => {
      await seedBooking(env, { n: 14 })
      expect((await byHand(14)).status).toBe(200)
      expect((await byHand(14)).status).toBe(409)
      expect(await signings(14)).toHaveLength(1)
    })

    test('Confirm and a hand record at the same moment: one wins, the other is refused', async () => {
      for (let round = 0; round < 8; round++) {
        await reset(env)
        await seedBooking(env, { n: 15 })
        const up = await drop(textFor('signed_spa', 15), 'spa.docx')
        const both = await Promise.all([review(up.result.eventId, 'confirm'), byHand(15), byHand(15)])
        expect(both.map((r) => r.status).sort()).toEqual([200, 409, 409])
        expect(await signings(15)).toHaveLength(1)
      }
    })
  })

  test('an SPA that says it is not signed is never read as signed, even when the AI says it is', async () => {
    await seedBooking(env, { n: 12 })
    env.ai.answer = { docType: 'signed_spa', confidence: 'high' }
    const lines = textFor('signed_spa', 12).map((l) =>
      l.startsWith('Signed by') ? 'This agreement has not been signed by the Purchaser.' : l
    )
    expect((await drop(lines, 'unsigned.docx')).result.outcome).toBe('no_match')
    expect(env.aiCalls).toHaveLength(1)
    expect((await env.db.eventsForBooking(idOf(12))).filter((e) => e.kind === 'spa_signed')).toHaveLength(0)
  })

  test('AC4: a proposal that never used AI stays a proposal on recheck, even when the cause has gone', async () => {
    // The name in the file differs from the buyer, so the first read is a proposal. Just before it is recorded the
    // booking is corrected to match the file: a recheck that forgot the first verdict would make it automatic.
    await seedBooking(env, { n: 8, name: 'Someone Else Entirely' })
    env.hooks.beforeAttach = async () => {
      await env.sql`update bookings set buyer = jsonb_set(buyer, '{name}', to_jsonb(${'Testbuyer Number8 Syn'}::text)) where id = ${idOf(8)}`
    }
    const up = await drop(textFor('payslip', 8), 'payslip.docx')
    expect(env.aiCalls).toHaveLength(0)
    expect(up.result.outcome).toBe('proposal')
    expect(up.result.reasons.join(' ')).not.toContain('AI help')
  })

  describe('AC3: kept reaches both decide calls through the pipeline', () => {
    // A direct call to the pipeline with an observer on the one place both decisions meet the database:
    // the event built from the first decision, and the event built from the recheck.
    const run = async (n: number, kept: boolean) => {
      await seedBooking(env, { n })
      const orphan = await drop(['Kindly find the attached.'], `orphan-${n}.docx`)
      expect(orphan.result.outcome).toBe('no_match')
      const rows = await env.sql`select id from documents order by uploaded_at desc limit 1`
      const stored = await env.db.getDocument(rows[0].id as string)
      const seen: { first?: string; recheck?: string | null } = {}
      const watched = new Proxy(env.db, {
        get(target, prop) {
          if (prop !== 'attachDocumentEvent') return Reflect.get(target, prop, target)
          return (id: string, event: { status: string }, autoAt: string | null, recheck: (d: never) => unknown) => {
            seen.first = event.status
            return target.attachDocumentEvent(id, event as never, autoAt, ((fresh: never) => {
              const next = recheck(fresh) as { status: string } | null
              seen.recheck = next?.status ?? null
              return next
            }) as never)
          }
        }
      })
      const pipeline = createDocumentPipeline({ db: watched, occurredAtFor: (_o, now) => now })
      const result = await pipeline({
        doc: stored!,
        bytes: makeDocx(textFor('payslip', n)),
        mime: MIME.docx,
        profile: DEMO_PROFILES.find((p) => p.id === P.manager)!,
        now: env.clock.now,
        kept
      })
      return { seen, result }
    }

    test('kept: both the first decision and the recheck are proposals, and the reason is shown', async () => {
      const { seen, result } = await run(9, true)
      expect(seen.first).toBe('provisional')
      expect(seen.recheck).toBe('provisional')
      expect(result.outcome).toBe('proposal')
      expect(result.reasons).toContain(KEPT)
    })

    test('control: not kept, the same paper is automatic on both', async () => {
      const { seen, result } = await run(10, false)
      expect(seen.first).toBe('confirmed')
      expect(seen.recheck).toBe('confirmed')
      expect(result.outcome).toBe('auto')
      expect(result.reasons).not.toContain(KEPT)
    })
  })

  test('AC7: dismissing a kept paper frees its file again', async () => {
    await seedBooking(env, { n: 11, banks: ['Apex Bank'] })
    const waiting = await drop(textFor('loan_agreement_signed', 11), 'loan.docx')
    expect(waiting.result.outcome).toBe('waiting')
    const docId = (await env.db.waitingDocuments(idOf(11)))[0]!.id
    await signSpa(11)
    const kept = (await env.db.eventsForBooking(idOf(11))).find(
      (e) => e.kind === 'loan_agreement_signed' && e.status === 'provisional'
    )!
    expect(kept).toBeDefined()
    expect((await env.sql`select booking_id from documents where id = ${docId}`)[0].booking_id).toBe(idOf(11))
    const res = await post(`/api/events/${kept.id}/review`, { decision: 'dismiss', reviewer: 'Robert Khoo' })
    expect(res.status).toBe(200)
    expect((await env.sql`select booking_id from documents where id = ${docId}`)[0].booking_id).toBeNull()
    expect(
      (await env.db.eventsForBooking(idOf(11))).filter(
        (e) => e.kind === 'loan_agreement_signed' && e.status === 'confirmed'
      )
    ).toHaveLength(0)
    expect(await env.db.getDocumentBytes(docId)).not.toBeNull()
  })
})

/**
 * B3: the sure rule and Undo, end to end through the real app and a real test
 * database (AC-B5, AC-B6, AC-B7 "never automatic"). Made-up bookings only.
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
  unitOf,
  type Env
} from './harness'

setDefaultTimeout(60_000)

interface UploadBody {
  document: { id: string; bookingId: string | null }
  result: {
    outcome: 'auto' | 'proposal' | 'no_match'
    bookingId: string | null
    eventId: string | null
    undoUntil: string | null
    message: string
    reasons: string[]
  }
}

describe.skipIf(!TEST_DATABASE_URL)('automatic update, proposals and Undo', () => {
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

  const send = async (
    profile: string,
    lines: string[],
    name = 'doc.docx'
  ): Promise<UploadBody & { status: number }> => {
    const res = await env.upload(profile, name, makeDocx(lines), MIME.docx)
    return { status: res.status, ...((await res.json()) as UploadBody) }
  }
  /** A signed SPA with the right IC and a wrong name: an exact match that is not sure, so a proposal. */
  const conflictDoc = (n: number) => [
    'SALE AND PURCHASE AGREEMENT',
    'Signed by the Purchaser and the Vendor',
    'Name: Somebody Else Entirely',
    `NRIC No.: ${icOf(n)}`
  ]
  /** Confirmed events for a booking that came from a document. */
  const documentEvents = async (bookingId: string) =>
    (await env.db.eventsForBooking(bookingId)).filter((e) => (e.source as string) === 'document')

  describe('exact IC + exactly one open visible booking -> automatic (AC-B5)', () => {
    test('signed SPA: a spa_signed proposal on the linked document, with no Undo', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, textFor('signed_spa', 1), 'Signed SPA 1.docx')
      expect(r.status).toBe(201)
      expect(r.result.outcome).toBe('proposal')
      expect(r.result.reasons).toEqual(['A person confirms every SPA signing.'])
      expect(r.result.undoUntil).toBeNull()
      expect(r.document.bookingId).toBe(idOf(1))
      const [event] = await documentEvents(idOf(1))
      expect(event!.kind).toBe('spa_signed')
      expect(event!.status).toBe('provisional')
      expect(event!.id).toBe(r.result.eventId!)
    })

    test('appointment letter: confirmed spa_appointment_set event, linked document, text and 24 h Undo', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, textFor('spa_appointment_letter', 1), 'Appointment 1.docx')
      expect(r.status).toBe(201)
      expect(r.result.outcome).toBe('auto')
      expect(r.result.bookingId).toBe(idOf(1))
      expect(r.document.bookingId).toBe(idOf(1))
      expect(r.result.message).toContain('Updated automatically from Appointment 1.docx')
      const until = Date.parse(r.result.undoUntil!)
      expect(until - env.clock.now.getTime()).toBe(24 * 3600 * 1000)

      const [event] = await documentEvents(idOf(1))
      expect(event).toBeDefined()
      expect(event!.kind).toBe('spa_appointment_set')
      expect(event!.status).toBe('confirmed')
      expect(event!.id).toBe(r.result.eventId!)
      expect(event!.reportedBy).toBe('Nurul Aina')
      // The history screen shows the note, so the wording lives on the event, not only in the response.
      expect(event!.note ?? '').toContain('Updated automatically from Appointment 1.docx')
    })

    test('payslip -> documents_received with document=payslip', async () => {
      await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
      const r = await send(P.nurul, textFor('payslip', 1))
      expect(r.result.outcome).toBe('auto')
      const [event] = await documentEvents(idOf(1))
      expect(event!.kind).toBe('documents_received')
      expect(event!.document).toBe('payslip')
    })

    test('loan agreement signed: needs a signed SPA first (no SPA -> never automatic), and is automatic once the SPA is signed', async () => {
      await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
      const early = await send(P.nurul, textFor('loan_agreement_signed', 1), 'early.docx')
      expect(early.result.outcome).not.toBe('auto')
      expect((await documentEvents(idOf(1))).filter((e) => e.status === 'confirmed')).toHaveLength(0)

      await reset(env)
      await seedBooking(env, { n: 1, banks: ['Apex Bank'], stage: 'spa_signed' })
      const r = await send(P.nurul, textFor('loan_agreement_signed', 1), 'LA.docx')
      expect(r.result.outcome).toBe('auto')
      expect((await documentEvents(idOf(1)))[0]!.kind).toBe('loan_agreement_signed')
    })

    test("letter of offer from the booking's bank -> loan_approved on that application", async () => {
      const { applications } = await seedBooking(env, { n: 1, banks: ['Apex Bank', 'Crestline Bank'] })
      const r = await send(P.nurul, textFor('letter_of_offer', 1, { bank: 'Apex Bank' }))
      expect(r.result.outcome).toBe('proposal')
      expect(r.result.reasons).toContain('A person confirms every loan approval.')
      const [event] = await documentEvents(idOf(1))
      expect(event!.kind).toBe('loan_approved')
      expect(event!.status).toBe('provisional')
      expect(event!.applicationId).toBe(applications[0]!.id)
    })

    test('appointment letter with a date -> spa_appointment_set carrying the date', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, textFor('spa_appointment_letter', 1, { date: '25 September 2026' }))
      expect(r.result.outcome).toBe('auto')
      const [event] = await documentEvents(idOf(1))
      expect(event!.kind).toBe('spa_appointment_set')
      expect(JSON.stringify(event)).toContain('2026-09-25')
    })

    test('the same file uploaded twice returns the earlier document, says so, and writes no second event', async () => {
      await seedBooking(env, { n: 1 })
      const first = await send(P.nurul, textFor('payslip', 1), 'a.docx')
      const second = await send(P.nurul, textFor('payslip', 1), 'a.docx')
      expect(first.result.outcome).toBe('auto')
      expect(second.status).toBe(201)
      expect(second.document.id).toBe(first.document.id)
      expect(second.result.outcome).toBe('auto')
      expect(second.result.message).toContain('Already uploaded')
      expect(await documentEvents(idOf(1))).toHaveLength(1)
    })

    test('an automatic update uses no AI call', async () => {
      await seedBooking(env, { n: 1 })
      expect((await send(P.nurul, textFor('payslip', 1))).result.outcome).toBe('auto')
      expect(env.aiCalls).toHaveLength(0)
    })

    test('a Manager may upload for any booking and gets the automatic update', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.manager, textFor('payslip', 1))
      expect(r.result.outcome).toBe('auto')
    })
  })

  describe('every other case is a proposal a person confirms, or no match; never automatic', () => {
    test('two open visible bookings with the same IC -> no single candidate -> no_match, no event', async () => {
      await seedBooking(env, { n: 1, ic: icOf(1) })
      await seedBooking(env, { n: 2, ic: icOf(1) })
      const r = await send(P.nurul, textFor('signed_spa', 1))
      expect(r.result.outcome).toBe('no_match')
      for (const id of [idOf(1), idOf(2)]) expect(await documentEvents(id)).toHaveLength(0)
    })

    test('the only booking with that IC is cancelled -> never automatic, nothing confirmed', async () => {
      await seedBooking(env, { n: 1, stage: 'cancelled' })
      const r = await send(P.nurul, textFor('payslip', 1))
      expect(r.result.outcome).not.toBe('auto')
      expect((await documentEvents(idOf(1))).filter((e) => e.status === 'confirmed')).toHaveLength(0)
    })

    test('a proposal is a provisional document event; the existing review route confirms it', async () => {
      await seedBooking(env, { n: 1 })
      // Exact IC but the printed name is somebody else's: a person decides.
      const r = await send(P.nurul, conflictDoc(1))
      expect(r.result.outcome).toBe('proposal')
      expect(r.result.eventId).toBeTruthy()
      const [proposal] = await documentEvents(idOf(1))
      expect(proposal!.status).toBe('provisional')
      expect(r.result.undoUntil).toBeNull()

      const confirm = await env.call(P.nurul, `/api/events/${r.result.eventId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'confirm', reviewer: 'Nurul Aina' })
      })
      expect(confirm.status).toBe(200)
      const [after] = await documentEvents(idOf(1))
      expect(after!.status).toBe('confirmed')
    })

    test('a proposal can be dismissed, and then nothing is on the case', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, conflictDoc(1))
      const dismiss = await env.call(P.nurul, `/api/events/${r.result.eventId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'dismiss', reviewer: 'Nurul Aina' })
      })
      expect(dismiss.status).toBe(200)
      expect((await documentEvents(idOf(1)))[0]!.status).toBe('superseded')
    })

    test('letter of offer from a bank the booking did not apply to -> no_match, application not guessed', async () => {
      await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
      const r = await send(P.nurul, textFor('letter_of_offer', 1, { bank: 'Zenith Bank' }))
      expect(r.result.outcome).toBe('no_match')
      expect((await documentEvents(idOf(1))).filter((e) => e.status === 'confirmed')).toHaveLength(0)
    })

    test('appointment letter with no readable date -> no_match', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, [
        'Messrs Khor & Associates',
        'The signing of the Sale and Purchase Agreement will be fixed soon, date to be advised.',
        `NRIC No.: ${icOf(1)}`
      ])
      expect(r.result.outcome).toBe('no_match')
    })

    test('a document that is not for a booking in view -> no_match with reasons', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, ['PAYSLIP', 'Name: Nobody Atall', 'NRIC No.: 000000-00-4799'])
      expect(r.result.outcome).toBe('no_match')
      expect(r.result.reasons.length).toBeGreaterThan(0)
    })
  })

  describe('only bookings the uploader may see are matched, and nothing leaks (AC-B2, AC-B5)', () => {
    test('IC of a booking the uploader cannot see -> no_match; the answer names nothing about it', async () => {
      await seedBooking(env, { n: 1 }) // Nurul's
      const r = await send(P.farah, textFor('signed_spa', 1))
      expect(r.result.outcome).toBe('no_match')
      expect(r.result.bookingId).toBeNull()
      expect(r.document.bookingId).toBeNull()
      const everything = JSON.stringify(r).toLowerCase()
      for (const secret of [
        idOf(1),
        unitOf(1),
        nameOf(1),
        'another booking',
        'other booking',
        'not allowed',
        'permission'
      ]) {
        expect(everything).not.toContain(secret.toLowerCase())
      }
      // No-match looks identical to a document about nobody.
      const nobody = await send(P.farah, [
        'SALE AND PURCHASE AGREEMENT',
        'Signed by the Purchaser and the Vendor',
        'NRIC No.: 000000-00-4798'
      ])
      expect(nobody.result.outcome).toBe(r.result.outcome)
      expect(nobody.result.reasons).toEqual(r.result.reasons)
      expect(await env.db.eventsForBooking(idOf(1))).toHaveLength(1) // only the seeded `booked`
    })

    test("a hidden booking with the same IC does not turn the uploader's own match into a proposal, and is never mentioned", async () => {
      await seedBooking(env, { n: 1 })
      await seedBooking(env, { n: 2, ic: icOf(1), salesOwner: 'Farah Izzati' })
      const r = await send(P.nurul, textFor('payslip', 1))
      expect(r.result.outcome).toBe('auto')
      expect(r.result.bookingId).toBe(idOf(1))
      expect(JSON.stringify(r).toLowerCase()).not.toContain(idOf(2).toLowerCase())
      expect(await documentEvents(idOf(2))).toHaveLength(0)
    })

    test('the same two bookings seen by a Manager -> two candidates -> no_match (both visible)', async () => {
      await seedBooking(env, { n: 1 })
      await seedBooking(env, { n: 2, ic: icOf(1), salesOwner: 'Farah Izzati' })
      const r = await send(P.manager, textFor('signed_spa', 1))
      expect(r.result.outcome).toBe('no_match')
    })

    test('a Legal Admin cannot reach a booking still at the loan stage, so it cannot be matched or updated', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.legal, textFor('signed_spa', 1))
      expect(r.result.outcome).toBe('no_match')
    })
  })

  describe('Undo (AC-B6)', () => {
    const autoAppointment = async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, textFor('spa_appointment_letter', 1), 'Appointment 1.docx')
      expect(r.result.outcome).toBe('auto')
      return r
    }
    const undo = (profile: string, id: string) => env.call(profile, `/api/documents/${id}/undo`, { method: 'POST' })
    const hours = (h: number, extraMs = 0) =>
      new Date(new Date('2026-12-08T04:00:00Z').getTime() + h * 3600_000 + extraMs)

    test('inside 24 hours: the event is superseded, a review row is written, history keeps it, the file stays', async () => {
      const r = await autoAppointment()
      env.clock.now = hours(23, 59 * 60_000 + 59_000)
      const res = await undo(P.nurul, r.document.id)
      expect(res.status).toBe(200)

      const event = await env.db.getEvent(r.result.eventId!)
      expect(event!.status).toBe('superseded')
      expect((await env.db.eventsForBooking(idOf(1))).map((e) => e.id)).toContain(r.result.eventId!)
      const reviews =
        await env.sql`select from_status, to_status, reviewer from event_reviews where event_id = ${r.result.eventId!}`
      expect(reviews).toHaveLength(1)
      expect(reviews[0].from_status).toBe('confirmed')
      expect(reviews[0].to_status).toBe('superseded')
      expect(reviews[0].reviewer).toBe('Nurul Aina')
      expect((await env.call(P.nurul, `/api/documents/${r.document.id}/file`)).status).toBe(200)
    })

    test('after 24 hours: refused with 409, the event is untouched', async () => {
      for (const later of [hours(24, 1000), hours(72)]) {
        await reset(env)
        const r = await autoAppointment()
        env.clock.now = later
        const res = await undo(P.nurul, r.document.id)
        expect(res.status).toBe(409)
        const body = (await res.json()) as { error: string }
        expect(body.error).toMatch(/24/)
        expect((await env.db.getEvent(r.result.eventId!))!.status).toBe('confirmed')
        env.clock.now = new Date('2026-12-08T04:00:00Z')
      }
    })

    test('a second Undo -> 409 and no second review row', async () => {
      const r = await autoAppointment()
      expect((await undo(P.nurul, r.document.id)).status).toBe(200)
      expect((await undo(P.nurul, r.document.id)).status).toBe(409)
      const reviews = await env.sql`select 1 from event_reviews where event_id = ${r.result.eventId!}`
      expect(reviews).toHaveLength(1)
    })

    test('a profile that cannot see the booking cannot undo it: 404, event untouched', async () => {
      const r = await autoAppointment()
      expect((await undo(P.farah, r.document.id)).status).toBe(404)
      expect((await env.db.getEvent(r.result.eventId!))!.status).toBe('confirmed')
    })

    test('a Manager may undo', async () => {
      const r = await autoAppointment()
      expect((await undo(P.manager, r.document.id)).status).toBe(200)
    })

    test('a proposal the person confirmed has no Undo (only automatic updates do)', async () => {
      await seedBooking(env, { n: 1 })
      const r = await send(P.nurul, conflictDoc(1))
      await env.call(P.nurul, `/api/events/${r.result.eventId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'confirm', reviewer: 'Nurul Aina' })
      })
      expect([404, 409]).toContain((await undo(P.nurul, r.document.id)).status)
      expect((await documentEvents(idOf(1)))[0]!.status).toBe('confirmed')
    })

    test('the booking moved on after the automatic update: Undo is refused (409) rather than corrupt the case', async () => {
      const r = await autoAppointment()
      const track = (await env.db.getEvent(r.result.eventId!))!.track
      await env.db.insertEvent({
        id: 'B4TEST-EV-1-later',
        bookingId: idOf(1),
        applicationId: null,
        track,
        kind: 'spa_appointment_set',
        occurredAt: '2026-09-18T15:00:00+08:00',
        recordedAt: '2026-09-18T15:00:00+08:00',
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
      expect((await undo(P.nurul, r.document.id)).status).toBe(409)
      expect((await env.db.getEvent(r.result.eventId!))!.status).toBe('confirmed')
    })

    test('a later confirmed event on ANOTHER track does not block Undo', async () => {
      const r = await autoAppointment()
      const track = (await env.db.getEvent(r.result.eventId!))!.track
      await env.db.insertEvent({
        id: 'B4TEST-EV-1-other',
        bookingId: idOf(1),
        applicationId: null,
        track: track === 'sales' ? 'loan' : 'sales',
        kind: 'buyer_contacted',
        occurredAt: '2026-09-18T15:00:00+08:00',
        recordedAt: '2026-09-18T15:00:00+08:00',
        reportedBy: 'Nurul Aina',
        verifiedBy: 'Nurul Aina',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
      expect((await undo(P.nurul, r.document.id)).status).toBe(200)
    })

    test('the document list shows the automatic update, its undo deadline and then the undone state', async () => {
      const r = await autoAppointment()
      type Item = {
        id: string
        outcome: string
        eventId: string | null
        undoUntil: string | null
        undoneAt: string | null
        canOpen: boolean
        docType: string | null
      }
      const list = async () =>
        ((await (await env.call(P.nurul, `/api/bookings/${idOf(1)}/documents`)).json()) as { documents: Item[] })
          .documents
      const [before] = await list()
      expect(before).toMatchObject({
        id: r.document.id,
        outcome: 'auto',
        eventId: r.result.eventId,
        canOpen: true,
        docType: 'spa_appointment_letter',
        undoneAt: null
      })
      expect(before!.undoUntil).toBe(r.result.undoUntil)
      await undo(P.nurul, r.document.id)
      const [after] = await list()
      expect(after!.undoneAt).toBeTruthy()
    })

    test('after Undo the same file may be uploaded again and is read afresh', async () => {
      const r = await autoAppointment()
      await undo(P.nurul, r.document.id)
      const again = await send(P.nurul, textFor('spa_appointment_letter', 1), 'Appointment 1.docx')
      expect(again.result.outcome).toBe('auto')
    })

    test('Undo needs a session', async () => {
      const r = await autoAppointment()
      const res = await env.app.fetch(
        new Request(`http://test/api/documents/${r.document.id}/undo`, { method: 'POST' })
      )
      expect(res?.status).toBe(401)
    })
  })
})

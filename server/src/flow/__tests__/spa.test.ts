/** The whole walk: eSPA details gate, Legal's review, keyed into HIMS, buyer ready, signers, signed. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { CaseEvent, Task } from '@mortar/core'
import {
  P,
  TERMS,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cardId,
  cleanup,
  confirmed,
  dropOffer,
  giveAccess,
  idOf,
  json,
  makeEnv,
  nameOf,
  offers,
  reset,
  sayYes,
  seedBooking,
  send,
  setCash,
  tasksOf,
  textFor,
  unitOf,
  view,
  wipeFlow,
  makeDocx,
  MIME,
  filePapers,
  keyIt,
  readyIt,
  saveDetails,
  tick,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow eSPA details, review, keyed, signed', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
  })
  const draft = (n: number, profile: string = P.nurul) => send(env, profile, 'GET', `${base(n)}/spa-draft`)
  /** An approve saves every detail first (an approval is refused while any is missing); other bodies go as they are. */
  const review = async (n: number, body: unknown, profile: string = P.legal) => {
    if ((body as { decision?: string } | null)?.decision === 'approve') await saveDetails(env, n)
    return send(env, profile, 'POST', `${base(n)}/spa-review`, body)
  }
  const resend = (n: number) => send(env, P.nurul, 'POST', `${base(n)}/spa-resend`, {})
  const keyed = (n: number, profile: string = P.nurul) => keyIt(env, n, profile)
  /** A booking whose buyer has said yes to Apex Bank; Legal can open it. */
  const approvedBooking = async (n: number, terms: string[] = TERMS, name?: string) => {
    await seedBooking(env, { n, banks: ['Apex Bank'] })
    await dropOffer(env, n, 'Apex Bank', terms, name ? { name } : {})
    const [o] = await offers(env, n)
    expect((await sayYes(env, n, o.id)).status).toBe(200)
    await giveAccess(env, n, 'legal')
  }

  test('the draft route is 404 before a confirmed loan approval, even with an offer on file', async () => {
    await bookingWithOffers(env, 1, ['Apex Bank'])
    expect((await draft(1)).status).toBe(404)
    expect((await view(env, P.nurul, 1)).body.spaDraft).toBeUndefined()
    await giveAccess(env, 1, 'legal')
    expect((await draft(1, P.legal)).status).toBe(404)
    expect((await draft(1, P.manager)).status).toBe(404)
  })

  test('after the yes the draft holds only confirmed data and no problems', async () => {
    await approvedBooking(2)
    const res = await draft(2)
    expect(res.status).toBe(200)
    const body = await json(res)
    expect(body.fields).toEqual({
      bookingId: idOf(2),
      buyerName: nameOf(2),
      unit: unitOf(2),
      priceRm: 550000,
      bank: 'Apex Bank',
      loanAmountRm: 450000
    })
    expect(body.problems).toEqual([])
    expect(JSON.stringify(body)).not.toMatch(/000000-00|\+60/)
    expect((await view(env, P.nurul, 2)).body.spaDraft.fields.bookingId).toBe(idOf(2))
  })

  test('a loan above the price and a name that does not match are reported as problems', async () => {
    await approvedBooking(3, ['Facility amount: RM 600,000'])
    expect((await json(await draft(3))).problems).toEqual(['amount_over_price'])
    await approvedBooking(4, TERMS, 'Somebody Else Entirely')
    expect((await json(await draft(4))).problems).toEqual(['name_unit'])
  })

  test('a cash buyer gets the draft at once, with no loan', async () => {
    await seedBooking(env, { n: 5 })
    await setCash(env, 5)
    const res = await draft(5)
    expect(res.status).toBe(200)
    expect((await json(res)).fields).toMatchObject({ bookingId: idOf(5), buyerName: nameOf(5) })
  })

  test('the draft names the accepted offer, and null for a cash buyer', async () => {
    const o = (await bookingWithOffers(env, 20, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, 20, o.id)).status).toBe(200)
    const accepted = { nameUnit: 'match', documentId: o.documentId }
    expect((await json(await draft(20))).accepted).toEqual(accepted)
    expect((await view(env, P.nurul, 20)).body.spaDraft.accepted).toEqual(accepted)
    await seedBooking(env, { n: 21 })
    await setCash(env, 21)
    expect((await json(await draft(21))).accepted).toBeNull()
  })

  test('Legal approves: the card asks for the eSPA to be keyed into HIMS', async () => {
    await approvedBooking(6)
    await saveDetails(env, 6)
    expect(await cardId(env, P.legal, 6)).toBe('spa_review')
    expect(await cardId(env, P.nurul, 6)).toBe('spa_with_legal')
    const res = await review(6, { decision: 'approve' })
    expect(res.status).toBe(200)
    expect((await json(res)).card.id).toBe('key_into_hims')
    expect(await cardId(env, P.nurul, 6)).toBe('key_into_hims')
  })

  test('send back needs a note, returns the case to sales admin, and resend puts it back with Legal', async () => {
    await approvedBooking(7)
    await saveDetails(env, 7)
    expect((await review(7, { decision: 'send_back' })).status).toBe(400)
    expect((await review(7, { decision: 'send_back', note: '   ' })).status).toBe(400)
    expect((await review(7, { decision: 'send_back', note: 'The unit is wrong' })).status).toBe(200)
    expect(await cardId(env, P.nurul, 7)).toBe('sent_back')
    expect((await resend(7)).status).toBe(200)
    expect(await cardId(env, P.legal, 7)).toBe('spa_review')
    expect((await review(7, { decision: 'approve' })).status).toBe(200)
    expect(await cardId(env, P.nurul, 7)).toBe('key_into_hims')
  })

  test('resend before a send back is refused', async () => {
    await approvedBooking(8)
    expect((await resend(8)).status).toBe(409)
  })

  test('reviewing before the buyer said yes is refused and records nothing', async () => {
    await bookingWithOffers(env, 9, ['Apex Bank'])
    await giveAccess(env, 9, 'legal')
    const res = await review(9, { decision: 'approve' })
    expect([404, 409]).toContain(res.status)
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(9)} and kind = 'spa_draft_review'`
    ).toHaveLength(0)
  })

  test('unknown decisions are a plain 400', async () => {
    await approvedBooking(10)
    for (const body of [{ decision: 'maybe' }, {}, 'approve']) expect((await review(10, body)).status).toBe(400)
  })

  test('a note that is not a string is a plain 400 and records nothing', async () => {
    await approvedBooking(17)
    const res = await review(17, { decision: 'approve', note: 5 })
    expect(res.status).toBe(400)
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(17)} and kind = 'spa_draft_review'`
    ).toHaveLength(0)
  })

  test('keyed into HIMS records the confirmed event dated today and a check-who-signed task 3 working days on', async () => {
    await approvedBooking(11)
    await review(11, { decision: 'approve' })
    const res = await keyed(11)
    expect(res.status).toBe(200)
    const events = await confirmed(env, 11, 'spa_appointment_set')
    expect(events).toHaveLength(1)
    expect(events[0]!.note).toContain('2026-09-18')
    const t = (await tasksOf(env, 11)).filter((x) => x.action === 'schedule_spa')
    expect(t).toHaveLength(1)
    // Friday 18 Sep 2026 plus Mon, Tue, Wed
    expect(t[0]).toMatchObject({ due_on: '2026-09-23', status: 'open' })
    expect((await json(res)).card.id).toBe('buyer_not_ready')
  })

  test('the reminder task is never due in the past', async () => {
    await approvedBooking(12)
    await review(12, { decision: 'approve' })
    expect((await keyed(12)).status).toBe(200)
    expect((await tasksOf(env, 12)).find((x) => x.action === 'schedule_spa')!.due_on > '2026-09-18').toBe(true)
  })

  test('keyed into HIMS is refused before Legal approves, and the removed signing-date route writes nothing', async () => {
    await approvedBooking(13)
    expect((await keyed(13)).status).toBe(409)
    await review(13, { decision: 'approve' })
    const old = await send(env, P.nurul, 'POST', `${base(13)}/signing-date`, { date: '2026-09-30' })
    expect([404, 405]).toContain(old.status)
    expect(await confirmed(env, 13, 'spa_appointment_set')).toHaveLength(0)
  })

  test('the whole walk: yes, details, Legal approves, keyed, buyer ready, three ticks, signed eSPA dropped and confirmed by a person', async () => {
    await approvedBooking(14)
    expect(await cardId(env, P.nurul, 14)).toBe('espa_details_missing')
    await review(14, { decision: 'approve' })
    expect(await cardId(env, P.nurul, 14)).toBe('key_into_hims')
    await keyed(14)
    expect(await cardId(env, P.nurul, 14)).toBe('buyer_not_ready')
    await readyIt(env, 14)
    expect(await cardId(env, P.nurul, 14)).toBe('signing_waiting')
    for (const who of ['buyer', 'buyer_witness']) expect((await tick(env, 14, who)).status).toBe(200)
    expect(await cardId(env, P.nurul, 14)).toBe('signing_waiting')
    expect((await tick(env, 14, 'developer')).status).toBe(200)
    expect(await cardId(env, P.nurul, 14)).toBe('signed_check')
    const up = await env.upload(P.nurul, 'signed.docx', makeDocx(textFor('signed_spa', 14)), MIME.docx)
    const body = await json(up)
    expect(body.result.outcome).toBe('proposal')
    expect(await confirmed(env, 14, 'spa_signed')).toHaveLength(0)
    const confirmCard = (await view(env, P.nurul, 14)).body.card
    expect(confirmCard.id).toBe('signed_check')
    expect(confirmCard.button.action).toBe('confirm_signed')
    const ok = await send(env, P.nurul, 'POST', `/api/events/${body.result.eventId}/review`, {
      decision: 'confirm',
      reviewer: 'Nurul Aina'
    })
    expect(ok.status).toBe(200)
    expect(await confirmed(env, 14, 'spa_signed')).toHaveLength(1)
    expect(await cardId(env, P.nurul, 14)).toBe('signed')
    expect((await view(env, P.nurul, 14)).body.card.button).toBeNull()
  })

  test('the loan admin can resend only after being given the booking', async () => {
    await approvedBooking(15)
    await review(15, { decision: 'send_back', note: 'The price is wrong' })
    await giveAccess(env, 15, 'loan')
    expect((await send(env, P.loan, 'POST', `${base(15)}/spa-resend`, {})).status).toBe(200)
  })

  test('filing papers still works through the existing upload route on a flow booking', async () => {
    await seedBooking(env, { n: 16, banks: ['Apex Bank'] })
    expect((await filePapers(env, 16)).length).toBe(3)
  })

  test('Approve and Send Back at once land one review row; the other is a 409', async () => {
    await approvedBooking(18)
    const [a, b] = await Promise.all([
      review(18, { decision: 'approve' }),
      review(18, { decision: 'send_back', note: 'The unit is wrong' })
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(18)} and kind = 'spa_draft_review'`
    ).toHaveLength(1)
  })

  test('Keyed Into HIMS twice at once records one confirmed event and one task (AC5)', async () => {
    await approvedBooking(19)
    await review(19, { decision: 'approve' })
    const [a, b] = await Promise.all([keyed(19), keyed(19)])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await confirmed(env, 19, 'spa_appointment_set')).toHaveLength(1)
    expect((await tasksOf(env, 19)).filter((t) => t.action === 'schedule_spa')).toHaveLength(1)
  })

  test('the store refuses keying under the lock once the booking has closed', async () => {
    await approvedBooking(20)
    await review(20, { decision: 'approve' })
    await env.db.insertEvent({
      id: 'B4TEST-EV-20-CANCEL',
      bookingId: idOf(20),
      applicationId: null,
      track: 'sales',
      kind: 'cancelled',
      occurredAt: '2026-09-18T10:00:00+08:00',
      recordedAt: '2026-09-18T10:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    })
    const at = '2026-09-18T12:00:00+08:00' as CaseEvent['recordedAt']
    const event: CaseEvent = {
      id: 'EV-B4TEST-SIGN-20',
      bookingId: idOf(20),
      applicationId: null,
      track: 'legal',
      kind: 'spa_appointment_set',
      occurredAt: at,
      recordedAt: at,
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: 'Sent For Signing On 2026-09-18'
    }
    const task: Task = {
      id: 'B4TEST-TASK-20-SIGN',
      bookingId: idOf(20),
      action: 'schedule_spa',
      title: 'Check who has signed',
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn: '2026-09-23',
      status: 'open',
      origin: 'staff',
      createdAt: at,
      completedAt: null
    }
    await expect(env.db.flow!.setSigningDate({ bookingId: idOf(20), event, task, at })).rejects.toThrow(
      'This booking is closed.'
    )
    expect(await confirmed(env, 20, 'spa_appointment_set')).toHaveLength(0)
    expect((await tasksOf(env, 20)).filter((t) => t.action === 'schedule_spa')).toHaveLength(0)
  })
})

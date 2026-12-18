/**
 * Merge review findings on the yes and the reminders: a stale offer id, a yes after the case closed, a yes
 * that hands the case to another desk, reminders found by recorded task id rather than title or reuse, the
 * signing reminder in the appointment transaction, and flow stamps in Malaysia time like event stamps.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { CaseEvent, Task } from '@mortar/core'
import { toStored } from '../records'
import {
  P,
  PAST_THE_DEADLINE,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cleanup,
  confirmed,
  dropOffer,
  giveAccess,
  idOf,
  json,
  makeEnv,
  offers,
  reset,
  sayYes,
  seedBooking,
  send,
  tasksOf,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

const WAIT_TITLE = 'Ask whether the buyer is still waiting for the other offers'
const SIGNING_TITLE = 'Get ready for the signing day'

describe.skipIf(!TEST_DATABASE_URL)('flow yes and reminders after review', () => {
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

  const decide = (n: number, body: unknown, profile: string = P.nurul) =>
    send(env, profile, 'POST', `${base(n)}/decision`, body)
  const staffYes = async (n: number) => (await confirmed(env, n, 'loan_approved')).filter((e) => e.source === 'staff')
  const addTask = async (n: number, task: Partial<Task> & { id: string }) =>
    env.db.insertTask({
      bookingId: idOf(n),
      action: 'call_buyer',
      title: 'Ring the buyer',
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn: '2026-10-01',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-09-18T12:00:00+08:00',
      completedAt: null,
      ...task
    })

  /** Writes a yes straight through the store, as a request that read its page before the case moved on. */
  const yesDirect = async (n: number, offerId: string, applicationId: string) => {
    const at = '2026-09-18T12:00:00+08:00' as CaseEvent['recordedAt']
    const event: CaseEvent = {
      id: `EV-B4TEST-YES-${n}`,
      bookingId: idOf(n),
      applicationId,
      track: 'loan',
      kind: 'loan_approved',
      occurredAt: at,
      recordedAt: at,
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: 'Approved by Apex Bank, loan amount RM 450000. The buyer said yes.'
    }
    const record = toStored(
      idOf(n),
      { kind: 'offer_decision', id: `FL-B4TEST-YES-${n}`, createdAt: at, offerId, choice: 'says_yes' },
      'Nurul Aina'
    )
    return env.db.flow!.decideYes({
      bookingId: idOf(n),
      applicationId,
      offerId,
      event,
      record,
      reviewer: 'Nurul Aina',
      at
    })
  }
  const applicationIdOf = async (n: number) =>
    (await env.db.caseData()).applications.find((a) => a.bookingId === idOf(n))!.id
  const addEvent = async (n: number, kind: CaseEvent['kind'], applicationId: string | null) =>
    env.db.insertEvent({
      id: `B4TEST-EV-${n}-${kind}`,
      bookingId: idOf(n),
      applicationId,
      track: kind === 'cancelled' ? 'sales' : 'loan',
      kind,
      occurredAt: '2026-09-17T10:00:00+08:00',
      recordedAt: '2026-09-17T10:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    })

  test('a yes on an offer someone edited since the page loaded answers 409 and records nothing', async () => {
    const o = (await bookingWithOffers(env, 1, ['Apex Bank']))['Apex Bank']
    const edited = await send(env, P.nurul, 'PUT', `${base(1)}/offers/${o.id}`, { amountRm: 460000 })
    expect(edited.status).toBe(200)
    expect((await json(edited)).id).not.toBe(o.id)

    const res = await sayYes(env, 1, o.id)
    expect(res.status).toBe(409)
    expect((await json(res)).error).toBe('That offer changed. Check it again.')
    expect(await staffYes(1)).toHaveLength(0)
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(1)} and kind = 'offer_decision'`
    ).toHaveLength(0)
  })

  test('the store re-reads the offer under the lock: a replaced offer id is refused', async () => {
    const o = (await bookingWithOffers(env, 2, ['Apex Bank']))['Apex Bank']
    await send(env, P.nurul, 'PUT', `${base(2)}/offers/${o.id}`, { amountRm: 460000 })
    await expect(yesDirect(2, o.id, await applicationIdOf(2))).rejects.toThrow('That offer changed. Check it again.')
    expect(await staffYes(2)).toHaveLength(0)
  })

  test('the store re-reads the letter under the lock: a yes whose letter was dismissed is refused', async () => {
    await seedBooking(env, { n: 11, banks: ['Apex Bank'] })
    const up = await dropOffer(env, 11, 'Apex Bank')
    const [o] = await offers(env, 11)
    expect(o.documentId).toBe(up.document.id)
    // The dismissal commits before the store takes its lock, as a second tab dismissing the letter would.
    const review = await send(env, P.nurul, 'POST', `/api/events/${up.result.eventId}/review`, {
      decision: 'dismiss',
      reviewer: 'Nurul Aina'
    })
    expect(review.status).toBe(200)
    await expect(yesDirect(11, o.id, await applicationIdOf(11))).rejects.toThrow('That offer changed. Check it again.')
    expect(await staffYes(11)).toHaveLength(0)
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(11)} and kind = 'offer_decision'`
    ).toHaveLength(0)
  })

  test('the store refuses a yes after the bank rejected the application', async () => {
    const o = (await bookingWithOffers(env, 3, ['Apex Bank']))['Apex Bank']
    const appId = await applicationIdOf(3)
    await addEvent(3, 'loan_rejected', appId)
    await expect(yesDirect(3, o.id, appId)).rejects.toThrow('That loan application is no longer open.')
    expect(await staffYes(3)).toHaveLength(0)
    expect(
      await env.sql`select 1 from flow_records where booking_id = ${idOf(3)} and kind = 'offer_decision'`
    ).toHaveLength(0)
  })

  test('the store refuses a yes after the booking was cancelled', async () => {
    const o = (await bookingWithOffers(env, 4, ['Apex Bank']))['Apex Bank']
    await addEvent(4, 'cancelled', null)
    await expect(yesDirect(4, o.id, await applicationIdOf(4))).rejects.toThrow('This booking is closed.')
    expect(await staffYes(4)).toHaveLength(0)
  })

  test('a yes that hands the case to Legal answers 200 moved for the loan admin who said it', async () => {
    await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
    await dropOffer(env, 5, 'Apex Bank')
    const [o] = await offers(env, 5)
    const res = await sayYes(env, 5, o.id, P.loan)
    expect(res.status).toBe(200)
    expect(await json(res)).toEqual({ ok: true, moved: true })
    expect(await staffYes(5)).toHaveLength(1)
  })

  test('still wait cancels only the recorded flow reminder, never a same-titled task on another desk', async () => {
    const o = (await bookingWithOffers(env, 6, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
    await decide(6, { offerId: o.id, choice: 'wait' })
    const [first] = await env.sql`select data->>'reminderTaskId' as task_id from flow_records
      where booking_id = ${idOf(6)} and kind = 'offer_decision'`
    expect(first.task_id).toBeTruthy()
    await addTask(6, {
      id: 'B4TEST-TASK-6-LEGAL',
      action: 'chase_banker',
      title: WAIT_TITLE,
      ownerRole: 'legal',
      ownerName: 'Arvind Raj',
      dueOn: '2026-12-20'
    })

    const res = await decide(6, { offerId: o.id, choice: 'still_wait', until: '2026-12-29' })
    expect(res.status).toBe(200)

    const tasks = await tasksOf(env, 6)
    expect(tasks.find((t) => t.owner_name === 'Arvind Raj')).toMatchObject({ title: WAIT_TITLE, status: 'open' })
    const flow = tasks.filter((t) => t.action === 'call_buyer' && t.title === WAIT_TITLE)
    expect(flow.filter((t) => t.status === 'open')).toHaveLength(1)
    expect(flow.find((t) => t.status === 'open')?.due_on).toBe('2026-12-29')
    expect(flow.filter((t) => t.status !== 'open').length).toBeGreaterThanOrEqual(1)
    const [recorded] = await env.sql`select data->>'reminderTaskId' as task_id from flow_records
      where booking_id = ${idOf(6)} and kind = 'offer_decision' order by created_at desc limit 1`
    const [open] = await env.sql`select id from tasks
      where booking_id = ${idOf(6)} and action = 'call_buyer' and status = 'open'`
    expect(recorded.task_id).toBe(open.id)
    expect(recorded.task_id).not.toBe(first.task_id)
  })

  test('the wait reminder is its own task even with an open call_buyer task already on the booking', async () => {
    const o = (await bookingWithOffers(env, 7, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
    await addTask(7, { id: 'B4TEST-TASK-7-EARLIER' })

    const res = await decide(7, { offerId: o.id, choice: 'wait' })
    expect(res.status).toBe(200)

    const calls = (await tasksOf(env, 7)).filter((t) => t.action === 'call_buyer')
    expect(calls.find((t) => t.due_on === '2026-12-24')).toMatchObject({ title: WAIT_TITLE, status: 'open' })
    expect(calls.filter((t) => t.status === 'open')).toHaveLength(2)
  })

  test('the signing reminder is made in the appointment transaction and a same-titled legal task stays open', async () => {
    const o = (await bookingWithOffers(env, 8, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, 8, o.id)).status).toBe(200)
    await giveAccess(env, 8, 'legal')
    expect((await send(env, P.legal, 'POST', `${base(8)}/spa-review`, { decision: 'approve' })).status).toBe(200)
    await addTask(8, {
      id: 'B4TEST-TASK-8-LEGAL',
      action: 'schedule_spa',
      title: SIGNING_TITLE,
      ownerRole: 'legal',
      ownerName: 'Arvind Raj',
      dueOn: '2026-09-25'
    })

    const res = await send(env, P.nurul, 'POST', `${base(8)}/signing-date`, { date: '2026-09-30' })
    expect(res.status).toBe(200)

    const tasks = await tasksOf(env, 8)
    expect(tasks.find((t) => t.action === 'schedule_spa' && t.owner_role === 'legal')).toMatchObject({
      title: SIGNING_TITLE,
      status: 'open'
    })
    const signing = tasks.filter((t) => t.action === 'schedule_spa' && t.owner_name === 'Nurul Aina')
    expect(signing).toHaveLength(1)
    expect(signing[0]).toMatchObject({ title: SIGNING_TITLE, due_on: '2026-09-29', status: 'open' })
    const [reviewRow] = await env.sql`select data->>'signingReminderTaskId' as task_id from flow_records
      where booking_id = ${idOf(8)} and kind = 'spa_draft_review'`
    const [open] = await env.sql`select id from tasks
      where booking_id = ${idOf(8)} and action = 'schedule_spa' and owner_name = 'Nurul Aina' and status = 'open'`
    expect(reviewRow.task_id).toBe(open.id)
  })

  test('the same signing date twice at once records one appointment and one reminder', async () => {
    const o = (await bookingWithOffers(env, 9, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, 9, o.id)).status).toBe(200)
    await giveAccess(env, 9, 'legal')
    expect((await send(env, P.legal, 'POST', `${base(9)}/spa-review`, { decision: 'approve' })).status).toBe(200)
    const sign = () => send(env, P.nurul, 'POST', `${base(9)}/signing-date`, { date: '2026-09-30' })
    const answers = await Promise.all([sign(), sign()])
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409])
    expect(await confirmed(env, 9, 'spa_appointment_set')).toHaveLength(1)
    const reminders = (await tasksOf(env, 9)).filter(
      (t) => t.action === 'schedule_spa' && t.title === SIGNING_TITLE && t.status === 'open'
    )
    expect(reminders).toHaveLength(1)
  })

  test('flow record stamps use Malaysia time, so Mortar Did This sorts them with events', async () => {
    await seedBooking(env, { n: 10, banks: ['Apex Bank'] })
    await env.db.flow!.insert({
      id: 'FL-B4TEST-10-OFFER',
      bookingId: idOf(10),
      kind: 'offer',
      data: {
        bank: 'Apex Bank',
        amountRm: 450000,
        ratePct: 4.1,
        monthlyRm: 2100.35,
        acceptBy: '2026-12-31',
        nameUnit: 'unverified',
        documentId: null,
        aiRead: [],
        source: 'staff',
        receivedAt: '2026-09-18T10:30:00+08:00'
      },
      createdAt: '2026-09-18T10:30:00+08:00',
      createdBy: 'Nurul Aina'
    })
    await env.db.insertEvent({
      id: 'B4TEST-EV-10-PAYSLIP',
      bookingId: idOf(10),
      applicationId: null,
      track: 'sales',
      kind: 'documents_received',
      occurredAt: '2026-09-18T09:30:00+08:00',
      recordedAt: '2026-09-18T09:30:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: 'payslip',
      note: null
    })

    const [stored] = await env.db.flow!.list(idOf(10))
    expect(stored.createdAt).toBe('2026-09-18T10:30:00+08:00')

    const texts = (await view(env, P.nurul, 10)).body.didThis.map((d: { text: string }) => d.text)
    expect(texts.indexOf("Read Apex Bank's offer")).toBeGreaterThanOrEqual(0)
    expect(texts.indexOf("Read Apex Bank's offer")).toBeLessThan(texts.indexOf('Filed the Payslip'))
  })
})

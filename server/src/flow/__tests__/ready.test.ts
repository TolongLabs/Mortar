/** #763: the brief carries the finished bank email of every booking the flow lets this person submit. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { bankDraft, DOCUMENT_LABELS, USUAL_PAPERS, type Brief } from '@mortar/core'
import {
  P,
  TEST_DATABASE_URL,
  base,
  cleanup,
  filePapers,
  giveAccess,
  icOf,
  idOf,
  json,
  makeEnv,
  MIME,
  makeDocx,
  reset,
  seedBooking,
  send,
  view,
  wipeFlow,
  type Env,
  type PaperKind
} from './flowHarness'

setDefaultTimeout(60_000)

const ALL = USUAL_PAPERS as PaperKind[]

describe.skipIf(!TEST_DATABASE_URL)('ready bank emails in the brief', () => {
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

  const ready = async (profile: string = P.nurul) => {
    const res = await send(env, profile, 'GET', '/api/brief?peek')
    expect(res.status).toBe(200)
    return ((await res.json()) as Brief).ready.filter((r) => r.bookingId.startsWith('B4TEST'))
  }
  const ids = async (profile?: string) => (await ready(profile)).map((r) => r.bookingId)
  const complete = async (n: number) => {
    await seedBooking(env, { n })
    await filePapers(env, n, ALL)
    env.clock.now = new Date(env.clock.now.getTime() + 60_000)
  }
  const paper = async (n: number) => {
    const [row] = await env.sql`select id, auto_event_id from documents
      where booking_id = ${idOf(n)} and doc_type = 'tax_form'`
    return row as { id: string; auto_event_id: string }
  }

  test('the last usual paper brings the email the flow screen would show', async () => {
    // Another booking's application is where the flow finds a bank and its banker.
    await seedBooking(env, { n: 9, banks: ['Apex Bank'] })
    await seedBooking(env, { n: 1 })
    await filePapers(env, 1, ALL.slice(0, 5))
    expect(await ids()).toEqual([])
    await filePapers(env, 1, ALL.slice(5))
    const [row] = await ready()
    const flow = (await view(env, P.nurul, 1)).body
    expect(flow.card.id).toBe('ready_to_submit')
    const first = flow.banks[0]
    expect(row).toEqual({
      bookingId: idOf(1),
      sentence: flow.card.sentence,
      bank: first.bank,
      banks: flow.banks.length,
      email: bankDraft({
        booking: (await env.db.getBooking(idOf(1)))!,
        bank: first.bank,
        bankerName: first.banker,
        bankerEmail: null,
        senderName: 'Nurul Aina',
        papers: USUAL_PAPERS.map((d) => DOCUMENT_LABELS[d])
      }),
      notAttached: []
    })
    const text = JSON.stringify(row)
    expect(text).not.toContain(icOf(1))
    expect(text).not.toContain('+60')
  })

  test('with no bank to pick from, it says what the flow says and writes no email', async () => {
    await complete(1)
    const [row] = await ready()
    expect(row).toMatchObject({ bank: null, banks: 0, email: null })
    expect(row!.sentence).toBe('All papers are in. Submit to the banks?')
  })

  test('a chosen bank with no banker yet has no email, as the flow asks for the banker first', async () => {
    await complete(1)
    await env.sql`update bookings set bank_applied = 'Unlisted Bank' where id = ${idOf(1)}`
    env.db.forgetSnapshot?.()
    expect((await view(env, P.nurul, 1)).body.banks[0]).toMatchObject({ bank: 'Unlisted Bank', banker: '' })
    expect((await ready())[0]).toMatchObject({ bank: 'Unlisted Bank', email: null })
  })

  test('the desks that submit see it, only for bookings they may open', async () => {
    await complete(1)
    await giveAccess(env, 1, 'legal')
    expect(await ids(P.nurul)).toEqual([idOf(1)])
    expect(await ids(P.manager)).toEqual([idOf(1)])
    expect(await ids(P.farah)).toEqual([])
    expect(await ids(P.legal)).toEqual([])
    // The loan owner opens it and submits; Legal opens it too, but does not submit.
    expect((await view(env, P.loan, 1)).status).toBe(200)
    expect(await ids(P.loan)).toEqual([idOf(1)])
    expect((await view(env, P.legal, 1)).status).toBe(200)
  })

  test('the booking whose papers were completed last comes first', async () => {
    await complete(1)
    await complete(2)
    expect(await ids()).toEqual([idOf(2), idOf(1)])
  })

  test('undoing a paper withdraws it at the next read', async () => {
    await complete(1)
    const res = await send(env, P.nurul, 'POST', `/api/documents/${(await paper(1)).id}/undo`)
    expect(res.status).toBe(200)
    expect(await ids()).toEqual([])
  })

  test('removing a paper withdraws it at the next read', async () => {
    await complete(1)
    const doc = await paper(1)
    await env.sql`update documents set booking_id = null, removed_at = now() where id = ${doc.id}`
    await env.sql`delete from events where id = ${doc.auto_event_id}`
    env.db.forgetSnapshot?.()
    expect(await ids()).toEqual([])
  })

  test('an unreadable paper in place of an undone one does not bring it back', async () => {
    await complete(1)
    expect(await ids()).toEqual([idOf(1)])
    await send(env, P.nurul, 'POST', `/api/documents/${(await paper(1)).id}/undo`)
    const up = await env.upload(P.nurul, 'payslip-again.docx', makeDocx(['???']), MIME.docx)
    expect((await json(up)).result?.bookingId ?? null).toBeNull()
    expect(await ids()).toEqual([])
  })

  test('submitting to a bank withdraws it', async () => {
    await complete(1)
    const res = await send(env, P.nurul, 'POST', `${base(1)}/mark-sent`, {
      banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo' }]
    })
    expect(res.status).toBe(200)
    expect(await ids()).toEqual([])
  })
})

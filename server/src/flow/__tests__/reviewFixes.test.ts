/** Final review fixes: the accepted offer stands, its PDF stays linked, one offer after a bank is named, drop zone and choices on every offer card. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  PAST_THE_DEADLINE,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cleanup,
  dropOffer,
  filePapers,
  idOf,
  json,
  makeEnv,
  offers,
  reset,
  sayYes,
  seedBooking,
  send,
  tasksOf,
  saveDetails,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow review fixes', () => {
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
    env.clock.now = new Date('2026-09-18T04:00:00Z')
  })
  const actionIds = async (n: number, profile: string = P.nurul) =>
    (await view(env, profile, n)).body.actions.map((a: { id: string }) => a.id)
  const decide = (n: number, body: unknown) => send(env, P.nurul, 'POST', `${base(n)}/decision`, body)

  test('the eSPA details keep the accepted offer amount after a later edit or a revised letter', async () => {
    const o = (await bookingWithOffers(env, 1, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, 1, o.id)).status).toBe(200)
    await send(env, P.nurul, 'PUT', `${base(1)}/offers/${o.id}`, { amountRm: 300000 })
    await dropOffer(env, 1, 'Apex Bank', ['Facility amount: RM 310,000', 'Accept by: 20 January 2027'], {
      file: 'later.docx'
    })
    for (const url of [`${base(1)}/spa-draft`, base(1)]) {
      const body = await json(await send(env, P.nurul, 'GET', url))
      const fields = (body.spaDraft ?? body).fields
      expect(fields.loanAmountRm).toBe(450000)
    }
  })

  test('after the yes the offer PDF stays linked to the booking and is not on the purge clock', async () => {
    const o = (await bookingWithOffers(env, 2, ['Apex Bank']))['Apex Bank']
    expect(o.documentId).toBeTruthy()
    expect((await sayYes(env, 2, o.id)).status).toBe(200)
    const [doc] = await env.sql`select booking_id, unlinked_at from documents where id = ${o.documentId}`
    expect(doc.booking_id).toBe(idOf(2))
    expect(doc.unlinked_at).toBeNull()
    expect((await offers(env, 2))[0].documentId).toBe(o.documentId)
  })

  test('naming the bank of an unnamed offer leaves one offer, not two', async () => {
    await seedBooking(env, { n: 3, banks: ['Apex Bank', 'Nusantara Bank'] })
    await env.db.flow!.insert({
      id: 'FL-B4TEST-3-UNNAMED',
      bookingId: idOf(3),
      kind: 'offer',
      data: {
        bank: '',
        amountRm: 450000,
        ratePct: null,
        monthlyRm: null,
        acceptBy: null,
        nameUnit: 'unverified',
        documentId: null,
        aiRead: [],
        source: 'email',
        receivedAt: '2026-09-18T12:00:00+08:00'
      },
      createdAt: '2026-09-18T04:00:00.000Z',
      createdBy: 'Nurul Aina'
    })
    expect(await offers(env, 3)).toHaveLength(1)
    const res = await send(env, P.nurul, 'PUT', `${base(3)}/offers/FL-B4TEST-3-UNNAMED`, { bank: 'Apex Bank' })
    expect(res.status).toBe(200)
    const list = await offers(env, 3)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ bank: 'Apex Bank', amountRm: 450000 })
    // and a misread bank corrected to another bank leaves no ghost either
    const second = await send(env, P.nurul, 'PUT', `${base(3)}/offers/${(await json(res)).id}`, {
      bank: 'Nusantara Bank'
    })
    expect(second.status).toBe(200)
    const after = await offers(env, 3)
    expect(after).toHaveLength(1)
    expect(after[0].bank).toBe('Nusantara Bank')
  })

  test('every waiting and offer card offers the drop zone', async () => {
    await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
    expect(['waiting_for_banks', 'bank_slow']).toContain((await view(env, P.nurul, 4)).body.card.id)
    expect(await actionIds(4)).toContain('drop_papers')

    await seedBooking(env, { n: 5, banks: ['Apex Bank', 'Nusantara Bank'] })
    await dropOffer(env, 5, 'Apex Bank', PAST_THE_DEADLINE)
    const [o] = await offers(env, 5)
    expect((await view(env, P.nurul, 5)).body.card.id).toBe('offer_ready')
    expect(await actionIds(5)).toContain('drop_papers')

    await decide(5, { offerId: o.id, choice: 'wait' })
    expect((await view(env, P.nurul, 5)).body.card.id).toBe('waiting_for_all_offers')
    expect(await actionIds(5)).toContain('drop_papers')

    env.clock.now = new Date('2026-12-26T04:00:00Z')
    expect((await view(env, P.nurul, 5)).body.card.id).toBe('wait_ask_again')
    expect(await actionIds(5)).toContain('drop_papers')

    env.clock.now = new Date('2026-09-18T04:00:00Z')
    const b = (await bookingWithOffers(env, 6, ['Apex Bank']))['Apex Bank']
    await decide(6, { offerId: b.id, choice: 'better_rate' })
    expect((await view(env, P.nurul, 6)).body.card.id).toBe('better_rate_waiting')
    expect(await actionIds(6)).toContain('drop_papers')
  })

  test('the drop zone is not offered once the buyer has said yes to a loan with Legal', async () => {
    const o = (await bookingWithOffers(env, 7, ['Apex Bank']))['Apex Bank']
    await sayYes(env, 7, o.id)
    expect((await view(env, P.nurul, 7)).body.card.id).toBe('espa_details_missing')
    expect(await actionIds(7)).not.toContain('drop_papers')
    await saveDetails(env, 7)
    expect((await view(env, P.nurul, 7)).body.card.id).toBe('spa_with_legal')
    expect(await actionIds(7)).not.toContain('drop_papers')
  })

  test('when every bank has answered, the buyer can still ask for a better rate or say no', async () => {
    const o = await bookingWithOffers(env, 8, ['Apex Bank', 'Nusantara Bank'])
    await decide(8, { offerId: o['Apex Bank'].id, choice: 'wait' })
    expect((await view(env, P.nurul, 8)).body.card.id).toBe('all_answered')
    const ids = await actionIds(8)
    expect(ids).toContain('better_rate')
    expect(ids).toContain('says_no')
    expect(ids).toContain('drop_papers')
  })

  test('a saved draft shows on its bank with the banker email, and only that bank', async () => {
    await seedBooking(env, { n: 9 })
    await filePapers(env, 9, ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'])
    expect((await view(env, P.nurul, 9)).body.card.id).toBe('ready_to_submit')
    const put = await send(env, P.nurul, 'PUT', `${base(9)}/drafts`, {
      banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo', bankerEmail: 'kelvin@apex.example' }]
    })
    expect(put.status).toBe(200)
    const { banks } = (await view(env, P.nurul, 9)).body as {
      banks: { bank: string; status: string; bankerEmail?: string }[]
    }
    const apex = banks.find((b) => b.bank === 'Apex Bank')
    expect(apex).toMatchObject({ status: 'draft_saved', bankerEmail: 'kelvin@apex.example' })
    for (const other of banks.filter((b) => b.bank !== 'Apex Bank')) expect(other.status).not.toBe('draft_saved')
  })

  test('wait_ask_again asks whether to take this offer, and Keep Waiting is its own button', async () => {
    await seedBooking(env, { n: 11, banks: ['Apex Bank', 'Nusantara Bank'] })
    await dropOffer(env, 11, 'Apex Bank', PAST_THE_DEADLINE)
    const [o] = await offers(env, 11)
    expect((await decide(11, { offerId: o.id, choice: 'wait' })).status).toBe(200)
    env.clock.now = new Date('2026-12-26T04:00:00Z')
    const { body } = await view(env, P.nurul, 11)
    expect(body.card.id).toBe('wait_ask_again')
    expect(body.actions).toContainEqual({ id: 'decide_offer', label: 'Testbuyer Says Yes', main: true })
    expect(body.actions).toContainEqual({ id: 'wait', label: 'Keep Waiting', main: false })
  })

  test('15: with an offer expiring tomorrow, wait needs a date a person picks; a later offer never stands in', async () => {
    await seedBooking(env, { n: 12, banks: ['Apex Bank', 'Nusantara Bank'] })
    await dropOffer(env, 12, 'Apex Bank', [
      'Facility amount: RM 450,000',
      'Interest rate: 4.10% a year',
      'Estimated monthly payment: RM 2,100.35',
      'Accept by: 19 September 2026'
    ])
    await dropOffer(env, 12, 'Nusantara Bank', [
      'Facility amount: RM 450,000',
      'Interest rate: 4.10% a year',
      'Estimated monthly payment: RM 2,100.35',
      'Accept by: 31 December 2026'
    ])
    const list = await offers(env, 12)
    const tomorrow = list.find((x) => x.bank === 'Apex Bank')
    expect(tomorrow.acceptBy).toBe('2026-09-19')
    expect((await decide(12, { offerId: tomorrow.id, choice: 'wait' })).status).toBe(400)
    const open = () => tasksOf(env, 12).then((t) => t.filter((x) => x.action === 'call_buyer' && x.status === 'open'))
    expect(await open()).toHaveLength(0)
    expect((await decide(12, { offerId: tomorrow.id, choice: 'wait', until: '2026-09-19' })).status).toBe(200)
    const reminders = await open()
    expect(reminders).toHaveLength(1)
    expect(reminders[0].due_on).toBe('2026-09-19')
  })
})

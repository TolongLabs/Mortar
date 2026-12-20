/** AC2, AC7, AC8: the buyer's decision. One confirmed yes only; says no and better rate record no confirmed event; waiting sets a reminder. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  PAST_THE_DEADLINE,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cardId,
  cleanup,
  confirmed,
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
  dropOffer,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow decisions', () => {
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

  describe('says yes', () => {
    test('records one confirmed loan_approved with the checked amount, and dismisses the waiting proposal', async () => {
      const o = (await bookingWithOffers(env, 1, ['Apex Bank']))['Apex Bank']
      const proposals = (await env.db.eventsForBooking(idOf(1))).filter((e) => e.kind === 'loan_approved')
      expect(proposals).toHaveLength(1)
      expect(proposals[0].status).toBe('provisional')
      const res = await sayYes(env, 1, o.id)
      expect(res.status).toBe(200)
      const events = (await env.db.eventsForBooking(idOf(1))).filter((e) => e.kind === 'loan_approved')
      expect(events.filter((e) => e.status === 'confirmed')).toHaveLength(1)
      expect(events.find((e) => e.id === proposals[0].id)?.status).toBe('superseded')
      const yes = (await staffYes(1))[0]
      expect(yes.source).toBe('staff')
      expect(yes.applicationId).toBe(proposals[0].applicationId)
      expect(yes.note ?? '').toMatch(/450,?000/)
      expect(['espa_details_missing', 'spa_review', 'spa_with_legal']).toContain((await json(res)).card.id)
    })

    test('records the decision and does not touch the offers', async () => {
      const o = (await bookingWithOffers(env, 2, ['Apex Bank']))['Apex Bank']
      await sayYes(env, 2, o.id)
      expect(
        await env.sql`select 1 from flow_records where booking_id = ${idOf(2)} and kind = 'offer_decision'`
      ).toHaveLength(1)
      expect(await offers(env, 2)).toHaveLength(1)
    })

    test('needs a bank and an amount: 400 and nothing recorded', async () => {
      await seedBooking(env, { n: 3, banks: ['Apex Bank'] })
      await dropOffer(env, 3, 'Apex Bank', [])
      const [o] = await offers(env, 3)
      const res = await sayYes(env, 3, o.id)
      expect(res.status).toBe(400)
      expect(await staffYes(3)).toHaveLength(0)
      expect(
        await env.sql`select 1 from flow_records where booking_id = ${idOf(3)} and kind = 'offer_decision'`
      ).toHaveLength(0)
    })

    test('works without a waiting proposal too', async () => {
      await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
      await dropOffer(env, 4, 'Apex Bank')
      const [o] = await offers(env, 4)
      await env.sql`delete from events where booking_id = ${idOf(4)} and kind = 'loan_approved'`
      expect((await sayYes(env, 4, o.id)).status).toBe(200)
      expect(await staffYes(4)).toHaveLength(1)
    })

    test('two yes requests at once for two different offers give one confirmed approval and a 409', async () => {
      const o = await bookingWithOffers(env, 5, ['Apex Bank', 'Nusantara Bank'])
      const answers = await Promise.all([sayYes(env, 5, o['Apex Bank'].id), sayYes(env, 5, o['Nusantara Bank'].id)])
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409])
      expect(await staffYes(5)).toHaveLength(1)
      expect(await confirmed(env, 5, 'loan_approved')).toHaveLength(1)
      const loser = answers.find((a) => a.status === 409)!
      expect(JSON.stringify(await json(loser))).not.toMatch(/Testbuyer|000000-00/)
    })

    test('the same offer twice at once, from two people, also gives one approval', async () => {
      const o = (await bookingWithOffers(env, 6, ['Apex Bank']))['Apex Bank']
      const answers = await Promise.all([sayYes(env, 6, o.id), sayYes(env, 6, o.id, P.manager), sayYes(env, 6, o.id)])
      expect(answers.filter((a) => a.status === 200)).toHaveLength(1)
      expect(answers.filter((a) => a.status === 409)).toHaveLength(2)
      expect(await staffYes(6)).toHaveLength(1)
      expect(
        await env.sql`select 1 from flow_records where booking_id = ${idOf(6)} and kind = 'offer_decision'`
      ).toHaveLength(1)
    })

    test('a later yes for another bank is refused with 409 and changes nothing', async () => {
      const o = await bookingWithOffers(env, 7, ['Apex Bank', 'Nusantara Bank'])
      await sayYes(env, 7, o['Apex Bank'].id)
      const before = (await env.db.eventsForBooking(idOf(7))).map((e) => `${e.id}:${e.status}`)
      const res = await sayYes(env, 7, o['Nusantara Bank'].id)
      expect(res.status).toBe(409)
      expect((await env.db.eventsForBooking(idOf(7))).map((e) => `${e.id}:${e.status}`)).toEqual(before)
    })

    test('an unknown offer id is refused and records nothing', async () => {
      await bookingWithOffers(env, 8, ['Apex Bank'])
      const res = await sayYes(env, 8, 'no-such-offer')
      expect([400, 404]).toContain(res.status)
      expect(await staffYes(8)).toHaveLength(0)
    })
  })

  describe('better rate and says no', () => {
    test('better rate records a call and no confirmed event', async () => {
      const o = (await bookingWithOffers(env, 10, ['Apex Bank']))['Apex Bank']
      const before = (await env.db.eventsForBooking(idOf(10))).map((e) => `${e.id}:${e.status}`)
      const res = await decide(10, { offerId: o.id, choice: 'better_rate', note: 'wants 3.9 percent' })
      expect(res.status).toBe(200)
      expect((await env.db.eventsForBooking(idOf(10))).map((e) => `${e.id}:${e.status}`)).toEqual(before)
      expect(await cardId(env, P.nurul, 10)).toBe('better_rate_waiting')
      expect(await staffYes(10)).toHaveLength(0)
    })

    test('says no records nothing else and asks the Manager', async () => {
      const o = (await bookingWithOffers(env, 11, ['Apex Bank']))['Apex Bank']
      const before = (await env.db.eventsForBooking(idOf(11))).map((e) => `${e.id}:${e.status}`)
      expect((await decide(11, { offerId: o.id, choice: 'says_no' })).status).toBe(200)
      expect((await env.db.eventsForBooking(idOf(11))).map((e) => `${e.id}:${e.status}`)).toEqual(before)
      expect(await cardId(env, P.nurul, 11)).toBe('says_no_waiting')
      expect(await cardId(env, P.manager, 11)).toBe('says_no_manager')
    })

    test('keep trying brings the offers back; release records the choice and closes nothing', async () => {
      const o = (await bookingWithOffers(env, 12, ['Apex Bank']))['Apex Bank']
      await decide(12, { offerId: o.id, choice: 'says_no' })
      expect((await decide(12, { choice: 'keep_trying' }, P.manager)).status).toBe(200)
      expect(await cardId(env, P.manager, 12)).toBe('offer_ready')
      await decide(12, { offerId: o.id, choice: 'says_no' })
      expect((await decide(12, { choice: 'release' }, P.manager)).status).toBe(200)
      const events = await env.db.eventsForBooking(idOf(12))
      expect(events.filter((e) => e.kind === 'cancelled' || e.kind === 'lapsed')).toHaveLength(0)
    })
  })

  describe('wait for all offers', () => {
    const waitTasks = async (n: number) => (await tasksOf(env, n)).filter((t) => t.action === 'call_buyer')

    test('accept-by 31 Dec 2026 sets a reminder for Thu 24 Dec 2026, owned by the booking sales admin', async () => {
      const o = (await bookingWithOffers(env, 20, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      const res = await decide(20, { offerId: o.id, choice: 'wait' })
      expect(res.status).toBe(200)
      const tasks = await waitTasks(20)
      expect(tasks).toHaveLength(1)
      expect(tasks[0]).toMatchObject({ due_on: '2026-12-24', status: 'open', owner_name: 'Nurul Aina' })
      expect(tasks[0].owner_role === 'sales_admin' || tasks[0].owner_role === 'sales').toBe(true)
      expect((await json(res)).card.id).toMatch(/waiting_for_all_offers|all_answered/)
    })

    test('waiting twice does not pile up reminders', async () => {
      const o = (await bookingWithOffers(env, 21, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      await decide(21, { offerId: o.id, choice: 'wait' })
      await decide(21, { offerId: o.id, choice: 'wait' })
      expect((await waitTasks(21)).filter((t) => t.status === 'open')).toHaveLength(1)
    })

    test('with no accept-by the staff pick the date: no reminder is made without one', async () => {
      await seedBooking(env, { n: 22, banks: ['Apex Bank'] })
      await dropOffer(env, 22, 'Apex Bank', ['Facility amount: RM 450,000'])
      const [o] = await offers(env, 22)
      const res = await decide(22, { offerId: o.id, choice: 'wait' })
      if (res.status === 200) expect((await json(res)).card.id).toBe('pick_wait_date')
      else expect(res.status).toBe(400)
      expect(await waitTasks(22)).toHaveLength(0)
      const picked = await decide(22, { offerId: o.id, choice: 'wait', until: '2026-10-05' })
      expect(picked.status).toBe(200)
      const open = (await waitTasks(22)).filter((t) => t.status === 'open')
      expect(open).toHaveLength(1)
      expect(open[0].due_on).toBe('2026-10-05')
    })

    test('an accept-by too close to remind (today is 2026-09-18) asks for a date', async () => {
      await seedBooking(env, { n: 23, banks: ['Apex Bank'] })
      await dropOffer(env, 23, 'Apex Bank', ['Facility amount: RM 450,000', 'Accept by: 20 September 2026'])
      const [o] = await offers(env, 23)
      const res = await decide(23, { offerId: o.id, choice: 'wait' })
      if (res.status === 200) expect((await json(res)).card.id).toBe('pick_wait_date')
      else expect(res.status).toBe(400)
      expect(await waitTasks(23)).toHaveLength(0)
    })

    test('still wait closes the old reminder and makes one new one on the hand-picked date', async () => {
      const o = (await bookingWithOffers(env, 24, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      await decide(24, { offerId: o.id, choice: 'wait' })
      const res = await decide(24, { offerId: o.id, choice: 'still_wait', until: '2026-12-29' })
      expect(res.status).toBe(200)
      const tasks = await waitTasks(24)
      expect(tasks.filter((t) => t.status === 'open')).toHaveLength(1)
      expect(tasks.find((t) => t.status === 'open')!.due_on).toBe('2026-12-29')
      expect(tasks.filter((t) => t.status !== 'open').length).toBeGreaterThanOrEqual(1)
    })

    test('still wait refuses a date in the past or a date that is not a date', async () => {
      const o = (await bookingWithOffers(env, 25, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      await decide(25, { offerId: o.id, choice: 'wait' })
      for (const until of ['2026-09-01', 'next week', '']) {
        expect({ until, status: (await decide(25, { offerId: o.id, choice: 'still_wait', until })).status }).toEqual({
          until,
          status: 400
        })
      }
    })

    test('waiting changes no confirmed event and does not reach Legal', async () => {
      const o = (await bookingWithOffers(env, 26, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      const before = (await env.db.eventsForBooking(idOf(26))).map((e) => `${e.id}:${e.status}`)
      await decide(26, { offerId: o.id, choice: 'wait' })
      expect((await env.db.eventsForBooking(idOf(26))).map((e) => `${e.id}:${e.status}`)).toEqual(before)
      expect((await tasksOf(env, 26)).filter((t) => t.owner_role === 'legal')).toHaveLength(0)
      expect((await view(env, P.nurul, 26)).body.spaDraft).toBeUndefined()
    })

    test('the loan admin may wait too once the booking is theirs', async () => {
      const o = (await bookingWithOffers(env, 27, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
      await giveAccess(env, 27, 'loan')
      expect((await decide(27, { offerId: o.id, choice: 'wait' }, P.loan)).status).toBe(200)
    })
  })

  test('unknown choices and bodies are plain 400s', async () => {
    const o = (await bookingWithOffers(env, 30, ['Apex Bank']))['Apex Bank']
    for (const body of [{ offerId: o.id, choice: 'dance' }, { offerId: o.id }, {}, { choice: 'says_yes' }, 'text']) {
      expect({ body, status: (await decide(30, body)).status }).toEqual({ body, status: 400 })
    }
  })
})

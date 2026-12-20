/**
 * PR C: GET /api/flow/needs, the list behind Mortar Needs. Read-only, built from the same cards and actions the flow
 * page uses, scoped like every flow route, in a bounded number of queries. Plus `FlowView.didCount`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { createApp } from '../../app'
import { createDatabase } from '../../../db/index'
import { fakeJev } from '../../documents/__tests__/harness'
import {
  P,
  TEST_DATABASE_URL,
  approveSpa,
  base,
  bookingWithOffers,
  cleanup,
  filePapers,
  giveAccess,
  icOf,
  idOf,
  json,
  keyIt,
  makeEnv,
  reset,
  saveDetails,
  sayYes,
  seedBooking,
  send,
  unitOf,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(120_000)

type Row = {
  bookingId: string
  buyerFirstName: string
  unit: string
  card: { id: string }
  actions: { id: string }[]
  espaMissing: string[]
  option?: Record<string, unknown>
  needs?: { kind: string; action: string; fields?: string[] }[]
}
type Needs = { bookings: Row[]; nothingCount: number }

describe.skipIf(!TEST_DATABASE_URL)('GET /api/flow/needs and didCount (PR C)', () => {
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

  const needs = async (profile: string): Promise<Needs> => {
    const res = await send(env, profile, 'GET', '/api/flow/needs')
    expect(res.status).toBe(200)
    return (await json(res)) as Needs
  }
  const optionByHand = (n: number, paidSen: number) => send(env, P.nurul, 'POST', `${base(n)}/option`, { paidSen })
  /** What a person has on each booking: the need actions, by booking number. */
  const actionsByBooking = (body: Needs) => {
    const out: Record<string, string[]> = {}
    for (const r of body.bookings) out[r.bookingId] = [...new Set((r.needs ?? []).map((x) => x.action))].sort()
    return out
  }

  /**
   * 1 papers missing (a file need)    2 yes, no eSPA details    3 details saved, waiting for Legal
   * 4 approved, to key into HIMS      5 deposit waiting         6 waiting for the banks (nothing for anyone)
   * 7 papers missing, another sales desk's booking
   */
  const world = async () => {
    await seedBooking(env, { n: 1 })
    for (const n of [2, 3, 4]) {
      const o = (await bookingWithOffers(env, n, ['Apex Bank']))['Apex Bank']
      await sayYes(env, n, o.id)
    }
    await saveDetails(env, 3)
    await saveDetails(env, 4)
    expect((await approveSpa(env, 4)).status).toBe(200)
    await seedBooking(env, { n: 5 })
    await filePapers(env, 5, ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'])
    expect((await optionByHand(5, 1_200_000)).status).toBe(200)
    await seedBooking(env, { n: 6, banks: ['Apex Bank'] })
    // submitted yesterday, so the bank is not slow yet and the card has no button
    await env.sql`update events set occurred_at = '2026-09-17T10:00:00+08:00', recorded_at = '2026-09-17T10:00:00+08:00' where booking_id = ${idOf(6)} and kind = 'loan_submitted'`
    env.db.forgetSnapshot?.()
    await seedBooking(env, { n: 7, salesOwner: 'Farah Izzati' })
    for (const n of [2, 3, 4, 5, 6]) await giveAccess(env, n, 'legal')
    for (const n of [2, 4, 5]) await giveAccess(env, n, 'loan')
  }

  test('no session gets 401, and the route only reads', async () => {
    const res = await env.app.fetch(new Request('http://test/api/flow/needs'))
    expect(res?.status).toBe(401)
    await seedBooking(env, { n: 1 })
    const post = await send(env, P.nurul, 'POST', '/api/flow/needs', {})
    expect([404, 405]).toContain(post.status)
  })

  test('Sales Admin: a file need, the eSPA fields, the yes to key it, the deposit yes; nothing for the rest', async () => {
    await world()
    const body = await needs(P.nurul)
    const by = actionsByBooking(body)
    expect(by[idOf(1)]).toEqual(['drop_papers'])
    expect(by[idOf(2)]).toEqual(['save_espa_details'])
    expect(by[idOf(4)]).toEqual(['key_into_hims'])
    expect(by[idOf(5)]).toEqual(['confirm_deposit'])
    for (const n of [3, 6, 7]) expect(by[idOf(n)]).toBeUndefined()
    expect(body.nothingCount).toBe(2) // bookings 3 and 6
  })

  test('Legal Admin never gets a work-desk need: only the eSPA review, and the rest is counted', async () => {
    await world()
    const body = await needs(P.legal)
    const by = actionsByBooking(body)
    expect(by).toEqual({ [idOf(3)]: ['review_spa'] })
    expect(JSON.stringify(body.bookings)).not.toMatch(
      /save_espa_details|key_into_hims|confirm_deposit|buyer_ready|tick_signer/
    )
    expect(body.nothingCount).toBe(4) // 2, 4, 5 and 6 are Legal's to open but need nothing from Legal
  })

  test('Loan Admin gets the work needs on the bookings they hold, but not the deposit confirmation', async () => {
    await world()
    const body = await needs(P.loan)
    const by = actionsByBooking(body)
    expect(by).toEqual({ [idOf(2)]: ['save_espa_details'], [idOf(4)]: ['key_into_hims'] })
    expect(body.nothingCount).toBe(2) // bookings 5 and 6 (a loan booking with a bank application is the Loan desk's to open)
  })

  test('the Manager sees every booking and the review as an open need', async () => {
    await world()
    const body = await needs(P.manager)
    const by = actionsByBooking(body)
    expect(by[idOf(7)]).toEqual(['drop_papers'])
    expect(by[idOf(3)]).toEqual(['review_spa'])
    expect(by[idOf(5)]).toEqual(['confirm_deposit'])
    expect(body.nothingCount).toBe(1) // booking 6
  })

  test('a booking the person may not open appears nowhere, and every visible booking is either a row or counted', async () => {
    await world()
    const body = await needs(P.nurul)
    const text = JSON.stringify(body)
    expect(text).not.toContain(idOf(7))
    expect(text).not.toContain(unitOf(7))
    const visible = (await json(await send(env, P.nurul, 'GET', '/api/snapshot'))).bookings.length
    expect(body.bookings.length + body.nothingCount).toBe(visible)
    const farah = await needs(P.farah)
    expect(Object.keys(actionsByBooking(farah))).toEqual([idOf(7)])
    expect(JSON.stringify(farah)).not.toContain(idOf(1))
  })

  test('each row is the very card and actions the flow page gives the same person', async () => {
    await world()
    for (const profile of [P.nurul, P.legal, P.manager]) {
      const body = await needs(profile)
      expect(body.bookings.length).toBeGreaterThan(0)
      for (const row of body.bookings) {
        const n = Number(row.bookingId.split('-').pop())
        const v = (await view(env, profile, n)).body
        expect({ profile, id: row.bookingId, card: row.card }).toEqual({ profile, id: row.bookingId, card: v.card })
        expect(row.actions).toEqual(v.actions)
      }
    }
  })

  test('the row shape: first name, unit, missing eSPA keys, the option as amount and limit only', async () => {
    await world()
    const rows = Object.fromEntries((await needs(P.nurul)).bookings.map((r) => [r.bookingId, r]))
    expect(rows[idOf(2)]).toMatchObject({ buyerFirstName: 'Testbuyer', unit: unitOf(2) })
    expect(rows[idOf(2)]!.espaMissing).toHaveLength(11)
    expect(rows[idOf(4)]!.espaMissing).toEqual([])
    expect(rows[idOf(5)]!.option).toEqual({ paidSen: 1_200_000, limitSen: 2_750_000 })
    expect(rows[idOf(1)]!.option).toBeUndefined()
    for (const key of ['bookingId', 'buyerFirstName', 'unit', 'card', 'actions', 'espaMissing'])
      expect(Object.keys(rows[idOf(1)]!)).toContain(key)
  })

  test('no IC, phone, full name or booking price in the answer', async () => {
    await world()
    const text = JSON.stringify(await needs(P.manager))
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(text).not.toContain(icOf(n))
    expect(text).not.toMatch(/\+60 00-000|Number\d+ Syn|550000/)
  })

  test('the deposit confirmation needs are only for the people who may confirm', async () => {
    await world()
    for (const profile of [P.loan, P.legal])
      expect(JSON.stringify(await needs(profile))).not.toContain('confirm_deposit')
  })

  test('a closed booking and a signed booking need nothing and are counted', async () => {
    await seedBooking(env, { n: 8, stage: 'cancelled' })
    await seedBooking(env, { n: 9, stage: 'spa_signed' })
    const body = await needs(P.nurul)
    expect(body.bookings).toEqual([])
    expect(body.nothingCount).toBe(2)
  })

  test('an empty desk answers an empty list', async () => {
    const body = await needs(P.nurul)
    expect(body).toEqual({ bookings: [], nothingCount: 0 })
  })

  test('one flow route still gives the same answer after the needs list was read (no shared state)', async () => {
    await world()
    const before = (await view(env, P.nurul, 1)).body
    await needs(P.nurul)
    await needs(P.legal)
    expect((await view(env, P.nurul, 1)).body).toEqual(before)
  })

  test('the number of queries does not grow with the number of bookings', async () => {
    // The same database and app, but with a counting wrapper around every tagged-template query.
    let count = 0
    const counting = new Proxy(env.sql, {
      apply(target, thisArg, args) {
        if (Array.isArray(args[0]) && 'raw' in (args[0] as object)) count++
        return Reflect.apply(target as unknown as (...a: unknown[]) => unknown, thisArg, args)
      },
      get(target, prop) {
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      }
    }) as unknown as SQL
    const db = createDatabase(counting, () => env.clock.now)
    const app = createApp({ db, jev: fakeJev(), jevAvailable: false, now: () => env.clock.now } as Parameters<
      typeof createApp
    >[0])
    const login = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: P.manager }) })
    )
    const cookie = login?.headers.get('set-cookie')?.split(';')[0] ?? ''
    const measure = async () => {
      db.forgetSnapshot()
      count = 0
      const res = await app.fetch(new Request('http://test/api/flow/needs', { headers: { cookie } }))
      expect(res?.status).toBe(200)
      return count
    }
    for (let n = 1; n <= 3; n++) await seedBooking(env, { n })
    const few = await measure()
    for (let n = 4; n <= 30; n++) await seedBooking(env, { n })
    const many = await measure()
    expect(few).toBeGreaterThan(0)
    expect(many - few).toBeLessThanOrEqual(2)
    expect(many).toBeLessThan(40)
  })

  // ----- didCount -----

  test('didCount is the whole list behind Mortar Did This, and didThis stays at three', async () => {
    await seedBooking(env, { n: 20 })
    expect((await view(env, P.nurul, 20)).body.didCount).toBe(0)
    await filePapers(env, 20, ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter'])
    const v = (await view(env, P.nurul, 20)).body
    expect(v.didThis).toHaveLength(3)
    expect(v.didCount).toBe(5)
    await filePapers(env, 20, ['tax_form'])
    expect((await view(env, P.nurul, 20)).body.didCount).toBe(6)
  })

  test('didCount never falls below what didThis shows, on every flow answer', async () => {
    await world()
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const v = (await view(env, P.manager, n)).body
      expect(typeof v.didCount).toBe('number')
      expect(v.didCount).toBeGreaterThanOrEqual(v.didThis.length)
    }
  })

  test('the key step still works through the old route after needs were read, and writes once', async () => {
    await world()
    await needs(P.nurul)
    expect((await keyIt(env, 4)).status).toBe(200)
    expect((await keyIt(env, 4)).status).toBe(409)
    const after = await needs(P.nurul)
    expect(actionsByBooking(after)[idOf(4)]).toEqual(['buyer_ready'])
  })
})

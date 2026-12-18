/** AC1: Mark As Sent records one application and one loan_submitted per bank, however many requests arrive. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  base,
  cardId,
  cleanup,
  idOf,
  json,
  makeEnv,
  reset,
  seedBooking,
  send,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow mark as sent', () => {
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
  const apex = { bank: 'Apex Bank', banker: 'Kelvin Teo' }
  const bumi = { bank: 'Bumi Bank', banker: 'Aida Rahman' }
  const mark = (n: number, banks: unknown, profile: string = P.nurul) =>
    send(env, profile, 'POST', `${base(n)}/mark-sent`, { banks })
  const counts = async (n: number) => {
    const events = await env.db.eventsForBooking(idOf(n))
    const apps = (await env.db.caseData()).applications.filter((a) => a.bookingId === idOf(n))
    return {
      apps: apps.length,
      submitted: events.filter((e) => e.kind === 'loan_submitted' && e.status === 'confirmed').length,
      perBank: Object.fromEntries(
        apps.map((a) => [a.bank, events.filter((e) => e.kind === 'loan_submitted' && e.applicationId === a.id).length])
      )
    }
  }

  test('records one application and one loan_submitted for each ticked bank', async () => {
    await seedBooking(env, { n: 1 })
    const res = await mark(1, [apex, bumi])
    expect(res.status).toBe(200)
    expect((await json(res)).results).toEqual([
      { bank: 'Apex Bank', status: 'recorded' },
      { bank: 'Bumi Bank', status: 'recorded' }
    ])
    expect(await counts(1)).toEqual({ apps: 2, submitted: 2, perBank: { 'Apex Bank': 1, 'Bumi Bank': 1 } })
  })

  test('a bank that already has an open application counts as done, not as a failure', async () => {
    await seedBooking(env, { n: 2, banks: ['Apex Bank'] })
    const res = await mark(2, [apex, bumi])
    expect(res.status).toBe(200)
    expect((await json(res)).results).toEqual([
      { bank: 'Apex Bank', status: 'already_open' },
      { bank: 'Bumi Bank', status: 'recorded' }
    ])
    expect(await counts(2)).toEqual({ apps: 2, submitted: 2, perBank: { 'Apex Bank': 1, 'Bumi Bank': 1 } })
  })

  test('two requests at once, and a double click, give one record per bank', async () => {
    await seedBooking(env, { n: 3 })
    const answers = await Promise.all([
      mark(3, [apex, bumi]),
      mark(3, [apex, bumi]),
      mark(3, [bumi, apex], P.manager),
      mark(3, [apex]),
      mark(3, [bumi], P.loan).catch(() => null)
    ])
    for (const a of answers) if (a) expect([200, 404, 403]).toContain(a.status)
    const ok = answers.filter((a) => a?.status === 200)
    expect(ok.length).toBeGreaterThanOrEqual(4)
    expect(await counts(3)).toEqual({ apps: 2, submitted: 2, perBank: { 'Apex Bank': 1, 'Bumi Bank': 1 } })
    const statuses = (await Promise.all(ok.map((a) => json(a!)))).flatMap((b) =>
      b.results.map((r: { status: string }) => r.status)
    )
    expect(statuses.filter((s) => s === 'recorded')).toHaveLength(2)
  })

  test('the card moves on to waiting for the banks once they are marked sent', async () => {
    await seedBooking(env, { n: 4 })
    await mark(4, [apex])
    expect(['waiting_for_banks', 'bank_wants_more', 'bank_slow']).toContain(await cardId(env, P.nurul, 4))
  })

  test('bad input is a plain 400 and records nothing', async () => {
    await seedBooking(env, { n: 5 })
    for (const banks of [
      [],
      'Apex',
      [{ bank: '', banker: 'X' }],
      Array.from({ length: 9 }, (_, i) => ({ bank: `B${i}`, banker: 'X' }))
    ]) {
      expect((await mark(5, banks)).status).toBe(400)
    }
    expect((await counts(5)).apps).toBe(0)
  })

  test('a closed booking takes no application', async () => {
    await seedBooking(env, { n: 6, stage: 'cancelled' })
    const res = await mark(6, [apex])
    expect([400, 409]).toContain(res.status)
    expect((await counts(6)).apps).toBe(0)
  })
})

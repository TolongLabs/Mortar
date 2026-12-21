/** Every flow route: another desk gets 404, a wrong role 403 (404 first), no session 401. Real database. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  cleanup,
  giveAccess,
  idOf,
  json,
  makeEnv,
  reset,
  seedBooking,
  send,
  wipeFlow,
  bookingWithOffers,
  base,
  filePapers,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow routes: desk and role', () => {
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

  type Route = { name: string; method: string; path: string; body?: unknown }
  const routes = (offerId: string): Route[] => [
    { name: 'view', method: 'GET', path: '' },
    {
      name: 'save drafts',
      method: 'PUT',
      path: '/drafts',
      body: { banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo' }] }
    },
    { name: 'eml', method: 'GET', path: '/drafts/Apex%20Bank/eml' },
    { name: 'zip', method: 'GET', path: '/papers.zip' },
    {
      name: 'mark sent',
      method: 'POST',
      path: '/mark-sent',
      body: { banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo' }] }
    },
    { name: 'edit offer', method: 'PUT', path: `/offers/${offerId}`, body: { amountRm: 400000 } },
    { name: 'decision', method: 'POST', path: '/decision', body: { offerId, choice: 'better_rate' } },
    { name: 'spa draft', method: 'GET', path: '/spa-draft' },
    { name: 'spa review', method: 'POST', path: '/spa-review', body: { decision: 'approve' } },
    { name: 'spa resend', method: 'POST', path: '/spa-resend', body: {} },
    { name: 'signing date', method: 'POST', path: '/signing-date', body: { date: '2026-09-30' } }
  ]
  const WORK = ['save drafts', 'zip', 'mark sent', 'edit offer', 'decision', 'spa resend', 'signing date']
  const LEGAL = ['spa review']

  test('another desk gets 404 on every route, even with a bad body', async () => {
    const o = await bookingWithOffers(env, 1, ['Apex Bank'])
    for (const r of routes(o['Apex Bank'].id)) {
      const res = await send(
        env,
        P.farah,
        r.method,
        base(1) + r.path,
        r.body === undefined ? undefined : { junk: true }
      )
      expect({ route: r.name, status: res.status }).toEqual({ route: r.name, status: 404 })
      expect(JSON.stringify(await json(res))).not.toMatch(/Testbuyer|000000-00/)
    }
  })

  test('a booking that does not exist gets 404', async () => {
    for (const r of routes('nope')) {
      const res = await send(env, P.manager, r.method, `/api/bookings/B4TEST-9999/flow${r.path}`, r.body)
      expect({ route: r.name, status: res.status }).toEqual({ route: r.name, status: 404 })
    }
  })

  test('no session gets 401', async () => {
    await seedBooking(env, { n: 2 })
    const res = await env.app.fetch(new Request(`http://test${base(2)}`))
    expect(res?.status).toBe(401)
  })

  test('the legal admin cannot do the work steps or download the papers (403) but can view', async () => {
    const o = await bookingWithOffers(env, 3, ['Apex Bank'])
    await giveAccess(env, 3, 'legal')
    await filePapers(env, 3, ['payslip'])
    for (const r of routes(o['Apex Bank'].id).filter((x) => WORK.includes(x.name))) {
      const res = await send(env, P.legal, r.method, base(3) + r.path, r.body)
      expect({ route: r.name, status: res.status }).toEqual({ route: r.name, status: 403 })
    }
    await send(env, P.nurul, 'PUT', base(3) + '/drafts', { banks: [{ bank: 'Apex Bank', banker: 'Kelvin Teo' }] })
    for (const name of ['view', 'eml']) {
      const r = routes('x').find((x) => x.name === name)!
      const res = await send(env, P.legal, r.method, base(3) + r.path)
      expect(res.status).not.toBe(403)
      expect(res.status).not.toBe(404)
    }
  })

  test('only the sending desks see Download Papers', async () => {
    await seedBooking(env, { n: 10 })
    await giveAccess(env, 10, 'legal')
    await filePapers(env, 10, [
      'payslip',
      'epf_statement',
      'bank_statement',
      'ic_copy',
      'employment_letter',
      'tax_form'
    ])
    const ids = async (p: (typeof P)[keyof typeof P]) =>
      ((await json(await send(env, p, 'GET', base(10)))).actions as { id: string }[]).map((a) => a.id)
    expect(await ids(P.nurul)).toContain('download_papers')
    expect(await ids(P.legal)).not.toContain('download_papers')
  })

  test('the sales admin and the loan admin cannot check the eSPA details (403)', async () => {
    await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
    await giveAccess(env, 4, 'loan')
    for (const profile of [P.nurul, P.loan]) {
      for (const r of routes('x').filter((x) => LEGAL.includes(x.name))) {
        for (const body of [{ decision: 'approve' }, { decision: 'send_back', note: 'wrong unit' }]) {
          const res = await send(env, profile, r.method, base(4) + r.path, body)
          expect({ profile, status: res.status }).toEqual({ profile, status: 403 })
        }
      }
    }
  })

  test('only the manager may release or keep trying after the buyer says no', async () => {
    const o = await bookingWithOffers(env, 5, ['Apex Bank'])
    await giveAccess(env, 5, 'loan')
    const id = o['Apex Bank'].id
    for (const profile of [P.nurul, P.loan]) {
      for (const choice of ['release', 'keep_trying']) {
        const res = await send(env, profile, 'POST', base(5) + '/decision', { offerId: id, choice })
        expect({ profile, choice, status: res.status }).toEqual({ profile, choice, status: 403 })
      }
    }
    const says = await send(env, P.nurul, 'POST', base(5) + '/decision', { offerId: id, choice: 'says_no' })
    expect(says.status).toBe(200)
    const keep = await send(env, P.manager, 'POST', base(5) + '/decision', { offerId: id, choice: 'keep_trying' })
    expect(keep.status).toBe(200)
  })

  test('the loan admin may do the work steps once the booking is theirs', async () => {
    const o = await bookingWithOffers(env, 6, ['Apex Bank'])
    await giveAccess(env, 6, 'loan')
    const res = await send(env, P.loan, 'POST', base(6) + '/decision', {
      offerId: o['Apex Bank'].id,
      choice: 'better_rate'
    })
    expect(res.status).toBe(200)
    expect(idOf(6)).toBeTruthy()
  })

  test('errors say what went wrong in plain words and hold no buyer data', async () => {
    const o = await bookingWithOffers(env, 7, ['Apex Bank'])
    const bad = [
      await send(env, P.nurul, 'PUT', base(7) + '/drafts', { banks: [] }),
      await send(env, P.nurul, 'POST', base(7) + '/decision', { offerId: o['Apex Bank'].id, choice: 'dance' }),
      await send(env, P.nurul, 'POST', base(7) + '/signing-date', { date: 'tomorrow' }),
      await send(env, P.legal, 'POST', base(7) + '/mark-sent', {}),
      await send(env, P.farah, 'GET', base(7))
    ]
    for (const res of bad) {
      expect([400, 403, 404, 409]).toContain(res.status)
      const body = await json(res)
      expect(typeof body.error).toBe('string')
      expect(body.error.length).toBeGreaterThan(5)
      expect(JSON.stringify(body)).not.toMatch(/Testbuyer|000000-00|\+60|stack|at .*\.ts/)
    }
  })
})

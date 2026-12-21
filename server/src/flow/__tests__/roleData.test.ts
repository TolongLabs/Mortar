/**
 * What each desk is sent: the option deposit (amount, slips, reference, end date) goes only to Sales Admin and
 * Manager, and Legal Admin sees only the offer the buyer said yes to. Real database.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cleanup,
  giveAccess,
  idOf,
  json,
  makeEnv,
  reset,
  sayYes,
  seedBooking,
  send,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow data: each desk sees what it needs', () => {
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

  const withOption = async (n: number) => {
    await seedBooking(env, { n })
    await giveAccess(env, n, 'loan')
    await giveAccess(env, n, 'legal')
    const res = await send(env, P.nurul, 'POST', `${base(n)}/option`, {
      paidSen: 1_200_000,
      reference: 'SYN-REF-4410',
      endsOn: '2026-10-02'
    })
    expect(res.status).toBe(200)
  }

  const needsOf = async (profile: string, n: number) =>
    (await json(await send(env, profile, 'GET', '/api/flow/needs'))).bookings.find(
      (b: { bookingId: string }) => b.bookingId === idOf(n)
    )

  test('only Sales Admin and Manager are sent the option, on the flow page, in Needs and in the options list', async () => {
    await withOption(1)
    // Unconfirmed, the deposit is a need for the two desks that confirm it, and the need carries the amount.
    for (const profile of [P.nurul, P.manager]) {
      expect((await view(env, profile, 1)).body.option).toMatchObject({ paidSen: 1_200_000, endsOn: '2026-10-02' })
      expect((await json(await send(env, profile, 'GET', '/api/flow/options'))).options[idOf(1)]).toBeTruthy()
      expect((await needsOf(profile, 1))?.option?.paidSen).toBe(1_200_000)
    }
    // Confirmed, the booking moves on to Papers, which is Loan Admin's need too: it must come without the deposit.
    const seen = (await view(env, P.nurul, 1)).body.option
    expect(
      (await send(env, P.nurul, 'POST', `${base(1)}/option/confirm`, { optionId: seen.id, paidSen: seen.paidSen }))
        .status
    ).toBe(200)
    const loanNeed = await needsOf(P.loan, 1)
    expect(loanNeed).toBeTruthy()
    expect(loanNeed.option).toBeUndefined()
    for (const profile of [P.loan, P.legal]) {
      const page = (await view(env, profile, 1)).body
      expect(page.option).toBeUndefined()
      expect(JSON.stringify(page)).not.toMatch(/SYN-REF|1200000|2026-10-02|slipDocumentIds|confirmedBy/)
      expect((await json(await send(env, profile, 'GET', '/api/flow/options'))).options).toEqual({})
      const needs = await json(await send(env, profile, 'GET', '/api/flow/needs'))
      expect(JSON.stringify(needs)).not.toMatch(/paidSen|limitSen|SYN-REF|2026-10-02/)
    }
  })

  test('Loan Admin may no longer record a deposit by hand or by slip, and nothing is written', async () => {
    await seedBooking(env, { n: 2 })
    await giveAccess(env, 2, 'loan')
    expect((await send(env, P.loan, 'POST', `${base(2)}/option`, { paidSen: 1_000 })).status).toBe(403)
    const form = new FormData()
    form.append('file', new File(['x'], 'slip-2.pdf', { type: 'application/pdf' }))
    expect((await env.call(P.loan, `${base(2)}/option/slip`, { method: 'POST', body: form })).status).toBe(403)
    const rows = await env.sql`select id from flow_records where booking_id = ${idOf(2)} and kind = 'option'`
    expect(rows).toHaveLength(0)
  })

  test('Legal Admin sees no offer before the buyer says yes, then only the accepted one; the desks see all', async () => {
    const o = await bookingWithOffers(env, 3, ['Apex Bank', 'Nusantara Bank'])
    await giveAccess(env, 3, 'legal')
    expect((await view(env, P.legal, 3)).body.offers).toEqual([])
    expect((await view(env, P.nurul, 3)).body.offers).toHaveLength(2)
    expect((await sayYes(env, 3, o['Nusantara Bank'].id)).status).toBe(200)
    const legal = (await view(env, P.legal, 3)).body.offers
    expect(legal.map((x: { id: string }) => x.id)).toEqual([o['Nusantara Bank'].id])
    expect(JSON.stringify((await view(env, P.legal, 3)).body)).not.toContain(o['Apex Bank'].id)
    await giveAccess(env, 3, 'loan')
    for (const profile of [P.nurul, P.loan, P.manager]) {
      expect((await view(env, profile, 3)).body.offers).toHaveLength(2)
    }
  })
})

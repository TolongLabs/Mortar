/** eSPA details, keyed into HIMS, buyer ready and the signer ticks: routes, rules and what the view shows. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { CaseEvent } from '@mortar/core'
import {
  DETAILS,
  P,
  TEST_DATABASE_URL,
  approveSpa,
  base,
  bookingWithOffers,
  cardId,
  cleanup,
  confirmed,
  giveAccess,
  idOf,
  json,
  keyIt,
  makeEnv,
  readyIt,
  reset,
  saveDetails,
  sayYes,
  seedBooking,
  send,
  setCash,
  tasksOf,
  tick,
  untick,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

const HOUR = 3_600_000
const DAY = 24 * HOUR

describe.skipIf(!TEST_DATABASE_URL)('eSPA details and the signing steps', () => {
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
    env.clock.now = new Date('2026-09-18T04:00:00Z') // Friday 18 September 2026, midday in Malaysia
  })

  /** The buyer said yes and Legal can open the booking. Details are not saved. */
  const yes = async (n: number) => {
    const o = (await bookingWithOffers(env, n, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, n, o.id)).status).toBe(200)
    await giveAccess(env, n, 'legal')
  }
  /** Approved by Legal, keyed into HIMS. */
  const keyed = async (n: number) => {
    await yes(n)
    expect((await approveSpa(env, n)).status).toBe(200)
    expect((await keyIt(env, n)).status).toBe(200)
  }
  /** Keyed and the buyer is ready: the signers can be ticked. */
  const ready = async (n: number) => {
    await keyed(n)
    expect((await readyIt(env, n)).status).toBe(200)
  }
  const rows = async (n: number, kind: string) =>
    await env.sql`select data from flow_records where booking_id = ${idOf(n)} and kind = ${kind}`
  const advance = (ms: number) => {
    env.clock.now = new Date(env.clock.now.getTime() + ms)
  }
  const actionIds = (body: { actions: { id: string }[] }) => body.actions.map((a) => a.id)

  // ----- AC4: missing details -----

  test('before any detail is saved every desk sees the missing-details card and the view lists what is missing', async () => {
    await yes(1)
    for (const p of [P.nurul, P.legal, P.manager]) {
      const v = (await view(env, p, 1)).body
      expect(v.card.id).toBe('espa_details_missing')
      expect(v.card.missingDetails.length).toBe(11)
      expect(v.espaDetails.missing).toEqual(v.card.missingDetails)
    }
    expect(actionIds((await view(env, P.nurul, 1)).body)).toContain('save_espa_details')
    expect(actionIds((await view(env, P.legal, 1)).body)).not.toContain('save_espa_details')
  })

  test('a partial save is allowed and the card lists only what is still missing', async () => {
    await yes(2)
    const res = await saveDetails(env, 2, {
      buyer: { address: DETAILS.buyer.address },
      witness: { name: 'Testwitness Syn' }
    })
    expect(res.status).toBe(200)
    const v = await json(res)
    expect(v.card.id).toBe('espa_details_missing')
    expect(v.card.missingDetails).not.toContain('buyer.address')
    expect(v.card.missingDetails).not.toContain('witness.name')
    expect(v.card.missingDetails).toContain('buyer.postcode')
    expect(v.card.missingDetails).toContain('witness.ic')
  })

  test('a blank or spaces-only value is stored as missing, and values are trimmed', async () => {
    await yes(3)
    const body = {
      buyer: { ...DETAILS.buyer, address: '   ', postcode: ' 00123 ' },
      witness: DETAILS.witness
    }
    const v = await json(await saveDetails(env, 3, body))
    expect(v.card.missingDetails).toEqual(['buyer.address'])
    const groups = v.espaDetails.groups
    expect(groups.buyer.postcode).toBe('00123')
    expect(groups.buyer.address).toBeNull()
  })

  test('the latest save wins', async () => {
    await yes(4)
    await saveDetails(env, 4)
    const v = await json(await saveDetails(env, 4, { ...DETAILS, buyer: { ...DETAILS.buyer, city: 'Newsynville' } }))
    expect(v.espaDetails.groups.buyer.city).toBe('Newsynville')
    expect(v.espaDetails.missing).toEqual([])
  })

  test('a complete save moves Legal to the review card', async () => {
    await yes(5)
    await saveDetails(env, 5)
    expect(await cardId(env, P.legal, 5)).toBe('spa_review')
    expect(await cardId(env, P.nurul, 5)).toBe('spa_with_legal')
  })

  test('a cash buyer gets the details card at once', async () => {
    await seedBooking(env, { n: 6 })
    await setCash(env, 6)
    const v = (await view(env, P.nurul, 6)).body
    expect(['espa_details_missing', 'papers_missing']).toContain(v.card.id)
  })

  test('approving is a 409 while any detail is missing, records nothing, and works once they are all saved', async () => {
    await yes(7)
    await saveDetails(env, 7, { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, mobile: null } })
    const refused = await send(env, P.legal, 'POST', `${base(7)}/spa-review`, { decision: 'approve' })
    expect(refused.status).toBe(409)
    expect(await rows(7, 'spa_draft_review')).toHaveLength(0)
    await saveDetails(env, 7)
    expect((await send(env, P.legal, 'POST', `${base(7)}/spa-review`, { decision: 'approve' })).status).toBe(200)
  })

  test('sending the draft back still works with details missing', async () => {
    await yes(8)
    const res = await send(env, P.legal, 'POST', `${base(8)}/spa-review`, {
      decision: 'send_back',
      note: 'The unit is wrong'
    })
    expect(res.status).toBe(200)
  })

  // ----- the details route -----

  test('only the work desks save details: Legal gets 403, another desk 404', async () => {
    await yes(9)
    expect((await saveDetails(env, 9, DETAILS, P.legal)).status).toBe(403)
    expect((await saveDetails(env, 9, DETAILS, P.farah)).status).toBe(404)
    expect((await saveDetails(env, 9, DETAILS, P.loan)).status).toBe(404) // no task on this booking, so no access
    expect(await rows(9, 'espa_details')).toHaveLength(0)
  })

  test('both objects are required and every bad shape is a 400 that echoes nothing typed', async () => {
    await yes(10)
    const planted = 'Plantedvalue77'
    const bad: unknown[] = [
      {},
      { buyer: DETAILS.buyer },
      { witness: DETAILS.witness },
      { buyer: 'x', witness: DETAILS.witness },
      { buyer: { ...DETAILS.buyer, address: 12345 }, witness: DETAILS.witness },
      { buyer: { ...DETAILS.buyer, address: 'a'.repeat(201) + planted }, witness: DETAILS.witness },
      { buyer: { ...DETAILS.buyer, address: `bad\0${planted}` }, witness: DETAILS.witness },
      { buyer: { ...DETAILS.buyer, postcode: `${planted}` }, witness: DETAILS.witness },
      { buyer: { ...DETAILS.buyer, postcode: '1234' }, witness: DETAILS.witness },
      { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, email: `${planted}` } },
      { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, mobile: `${planted}` } },
      { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, mobile: '12345' } },
      { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, ic: `${planted}!` } },
      { buyer: DETAILS.buyer, witness: { ...DETAILS.witness, ic: '12345' } }
    ]
    for (const body of bad) {
      const res = await saveDetails(env, 10, body)
      expect({ body, status: res.status }).toEqual({ body, status: 400 })
      const text = JSON.stringify(await json(res))
      expect(text).not.toContain(planted)
      expect(text).not.toContain('Syntest')
    }
    expect(await rows(10, 'espa_details')).toHaveLength(0)
  })

  test('a lone surrogate in any value is a 400 with fixed text that holds no typed value', async () => {
    await yes(33)
    for (const bad of ['\ud800', 'ok\udc00more']) {
      const res = await saveDetails(env, 33, { buyer: { ...DETAILS.buyer, address: bad }, witness: DETAILS.witness })
      expect(res.status).toBe(400)
      const text = JSON.stringify(await json(res))
      expect(text).not.toContain('ok')
      expect(text).not.toContain('Syntest')
    }
    expect(await rows(33, 'espa_details')).toHaveLength(0)
  })

  test('good shapes are accepted: a passport number, a plain mobile, a null for any value', async () => {
    await yes(11)
    const body = {
      buyer: { ...DETAILS.buyer, postcode: null },
      witness: { name: 'Testwitness Syn', ic: 'A1234567', mobile: '0000004902', email: null }
    }
    expect((await saveDetails(env, 11, body)).status).toBe(200)
  })

  test('details are refused once Legal approved, and once keyed (also for an old booking keyed before this build)', async () => {
    await yes(12)
    await approveSpa(env, 12)
    const late = await saveDetails(env, 12, { ...DETAILS, buyer: { ...DETAILS.buyer, city: 'Latesynville' } })
    expect(late.status).toBe(409)
    expect(JSON.stringify(await json(late))).not.toContain('Latesynville')
    await keyIt(env, 12)
    expect((await saveDetails(env, 12)).status).toBe(409)
    await yes(13) // an old booking: keyed event recorded by the old way, no review record
    await insertKeyedEvent(13)
    expect((await saveDetails(env, 13)).status).toBe(409)
  })

  const insertKeyedEvent = async (n: number, at = '2026-09-10T10:00:00+08:00') => {
    const ev: CaseEvent = {
      id: `B4TEST-EV-${n}-KEYED`,
      bookingId: idOf(n),
      applicationId: null,
      track: 'legal',
      kind: 'spa_appointment_set',
      occurredAt: at as CaseEvent['occurredAt'],
      recordedAt: at as CaseEvent['recordedAt'],
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: 'Sent For Signing On 2026-09-25'
    }
    await env.db.insertEvent(ev)
    env.db.forgetSnapshot?.()
  }

  // ----- AC3: a booking keyed the old way -----

  test('a booking with a confirmed keyed event skips details, review and keying whatever its records say', async () => {
    await yes(14)
    await insertKeyedEvent(14)
    for (const p of [P.nurul, P.legal, P.manager]) {
      expect(['buyer_not_ready', 'signing_waiting', 'signed_check']).toContain(await cardId(env, p, 14))
    }
    expect(await cardId(env, P.nurul, 14)).toBe('buyer_not_ready')
  })

  // ----- keyed into HIMS -----

  test('keying needs Legal to have approved, and a second click is a 409', async () => {
    await yes(15)
    expect((await keyIt(env, 15)).status).toBe(409)
    expect(await confirmed(env, 15, 'spa_appointment_set')).toHaveLength(0)
    await approveSpa(env, 15)
    expect((await keyIt(env, 15)).status).toBe(200)
    expect((await keyIt(env, 15)).status).toBe(409)
    expect(await confirmed(env, 15, 'spa_appointment_set')).toHaveLength(1)
  })

  test('keying is refused on a closed booking and records nothing', async () => {
    await yes(16)
    await approveSpa(env, 16)
    await env.db.insertEvent({
      id: 'B4TEST-EV-16-CANCEL',
      bookingId: idOf(16),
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
    env.db.forgetSnapshot?.()
    const res = await keyIt(env, 16)
    expect([404, 409]).toContain(res.status)
    expect(await confirmed(env, 16, 'spa_appointment_set')).toHaveLength(0)
  })

  // ----- buyer ready -----

  test('buyer ready needs keying first and works once', async () => {
    await yes(17)
    await approveSpa(env, 17)
    expect((await readyIt(env, 17)).status).toBe(409)
    await keyIt(env, 17)
    expect((await readyIt(env, 17)).status).toBe(200)
    expect((await readyIt(env, 17)).status).toBe(409)
    expect(await rows(17, 'buyer_ready')).toHaveLength(1)
  })

  test('two buyer-ready clicks at once record one', async () => {
    await keyed(18)
    const [a, b] = await Promise.all([readyIt(env, 18), readyIt(env, 18)])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await rows(18, 'buyer_ready')).toHaveLength(1)
  })

  test('the iDsaya text is only on the buyer-not-ready card, holds the first name and no personal number', async () => {
    await keyed(19)
    const v = (await view(env, P.nurul, 19)).body
    expect(v.card.id).toBe('buyer_not_ready')
    expect(typeof v.message).toBe('string')
    expect(v.message).toContain('Testbuyer')
    expect(v.message).not.toMatch(/000000-00|\+60/)
    expect(actionIds(v)).toContain('copy_message')
    await readyIt(env, 19)
    const after = (await view(env, P.nurul, 19)).body
    expect(after.message).toBeUndefined()
    expect(actionIds(after)).not.toContain('copy_message')
  })

  // ----- signers (AC8) -----

  test('ticking needs the buyer ready', async () => {
    await keyed(20)
    expect((await tick(env, 20, 'buyer')).status).toBe(409)
    expect(await rows(20, 'signer_signed')).toHaveLength(0)
  })

  test('a tick records the day, by hand; a second tick of the same signer is a 409', async () => {
    await ready(21)
    const res = await tick(env, 21, 'buyer')
    expect(res.status).toBe(200)
    const v = await json(res)
    const buyer = v.signers.find((s: { who: string }) => s.who === 'buyer')
    expect(buyer.signedOn).toBe('2026-09-18')
    expect(v.signers).toHaveLength(3)
    expect((await tick(env, 21, 'buyer')).status).toBe(409)
    const [row] = await rows(21, 'signer_signed')
    expect(row!.data).toMatchObject({ who: 'buyer', on: '2026-09-18' })
  })

  test('the day can be earlier but not in the future; the signer must be one of three', async () => {
    await ready(22)
    expect((await tick(env, 22, 'buyer', '2026-09-19')).status).toBe(400)
    expect((await tick(env, 22, 'buyer', 'soon')).status).toBe(400)
    expect((await tick(env, 22, 'nobody')).status).toBe(400)
    expect((await tick(env, 22, 'buyer', '2026-09-17')).status).toBe(200)
    const v = (await view(env, P.nurul, 22)).body
    expect(v.signers.find((s: { who: string }) => s.who === 'buyer').signedOn).toBe('2026-09-17')
  })

  test('Legal cannot tick or untick (403)', async () => {
    await ready(23)
    expect((await tick(env, 23, 'buyer', undefined, P.legal)).status).toBe(403)
    await tick(env, 23, 'buyer')
    expect((await untick(env, 23, 'buyer', P.legal)).status).toBe(403)
  })

  test('two ticks of one signer at once record one', async () => {
    await ready(24)
    const [a, b] = await Promise.all([tick(env, 24, 'developer'), tick(env, 24, 'developer')])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await rows(24, 'signer_signed')).toHaveLength(1)
  })

  test('an untick works inside 24 hours, shows canUntick only then, and the signer can be ticked again', async () => {
    await ready(25)
    await tick(env, 25, 'buyer')
    const v = (await view(env, P.nurul, 25)).body
    expect(v.signers.find((s: { who: string }) => s.who === 'buyer').canUntick).toBe(true)
    expect(actionIds(v)).toContain('untick_signer')
    expect(v.signers.find((s: { who: string }) => s.who === 'developer').canUntick).toBe(false)
    advance(23 * HOUR)
    const res = await untick(env, 25, 'buyer')
    expect(res.status).toBe(200)
    const after = await json(res)
    expect(after.signers.find((s: { who: string }) => s.who === 'buyer').signedOn).toBeNull()
    expect((await tick(env, 25, 'buyer')).status).toBe(200)
  })

  test('after 24 hours the untick is a 409 and canUntick is false', async () => {
    await ready(26)
    await tick(env, 26, 'buyer')
    advance(DAY + HOUR)
    const v = (await view(env, P.nurul, 26)).body
    expect(v.signers.find((s: { who: string }) => s.who === 'buyer').canUntick).toBe(false)
    expect(actionIds(v)).not.toContain('untick_signer')
    expect((await untick(env, 26, 'buyer')).status).toBe(409)
    expect(await rows(26, 'signer_unticked')).toHaveLength(0)
  })

  test('an untick of someone not ticked is a 409', async () => {
    await ready(27)
    expect((await untick(env, 27, 'buyer')).status).toBe(409)
  })

  test('once any spa_signed event exists (even provisional) there is no untick', async () => {
    await ready(28)
    for (const who of ['buyer', 'buyer_witness', 'developer']) await tick(env, 28, who)
    await env.db.insertEvent({
      id: 'B4TEST-EV-28-SIGNED',
      bookingId: idOf(28),
      applicationId: null,
      track: 'legal',
      kind: 'spa_signed',
      occurredAt: '2026-09-18T12:00:00+08:00',
      recordedAt: '2026-09-18T12:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: null,
      status: 'provisional',
      source: 'document',
      messageId: null,
      document: null,
      note: null
    } as unknown as CaseEvent)
    env.db.forgetSnapshot?.()
    const v = (await view(env, P.nurul, 28)).body
    // the card now asks for the confirmation; if it still lists the signers, none can be taken back
    expect((v.signers ?? []).every((s: { canUntick: boolean }) => s.canUntick === false)).toBe(true)
    expect(actionIds(v)).not.toContain('untick_signer')
    expect((await untick(env, 28, 'buyer')).status).toBe(409)
  })

  test('with a provisional spa_signed event and an unsigned signer, a tick is a 409 and the view offers no tick action', async () => {
    await ready(34)
    await tick(env, 34, 'buyer')
    await env.db.insertEvent({
      id: 'B4TEST-EV-34-SIGNED',
      bookingId: idOf(34),
      applicationId: null,
      track: 'legal',
      kind: 'spa_signed',
      occurredAt: '2026-09-18T12:00:00+08:00',
      recordedAt: '2026-09-18T12:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: null,
      status: 'provisional',
      source: 'document',
      messageId: null,
      document: null,
      note: null
    } as unknown as CaseEvent)
    env.db.forgetSnapshot?.()
    expect((await tick(env, 34, 'developer')).status).toBe(409)
    expect(await rows(34, 'signer_signed')).toHaveLength(1)
    expect(actionIds((await view(env, P.nurul, 34)).body)).not.toContain('tick_signer')
  })

  test('saving again with the masked witness IC and mobile exactly as the view shows them is a 200 and keeps the full stored values', async () => {
    await yes(35)
    expect((await saveDetails(env, 35)).status).toBe(200)
    const shown = (await view(env, P.nurul, 35)).body.espaDetails.groups.witness
    expect(shown.ic).not.toBe(DETAILS.witness.ic)
    expect(shown.mobile).not.toBe(DETAILS.witness.mobile)
    const again = await saveDetails(env, 35, {
      buyer: DETAILS.buyer,
      witness: { ...DETAILS.witness, ic: shown.ic, mobile: shown.mobile }
    })
    expect(again.status).toBe(200)
    const stored = (await env.db.flow!.listEspaDetails([idOf(35)])) as unknown as {
      data: { witness: { ic: string; mobile: string } }
    }[]
    const last = stored[stored.length - 1]!.data.witness
    expect(last.ic).toBe(DETAILS.witness.ic)
    expect(last.mobile).toBe(DETAILS.witness.mobile)
    const { espaKnownValues } = await import('../espaKnown')
    const known = espaKnownValues(stored as never).map((k) => k.value)
    expect(known).toContain(DETAILS.witness.ic)
    expect(known).toContain(DETAILS.witness.mobile)
    expect(known).not.toContain(shown.ic)
    expect(known).not.toContain(shown.mobile)
    expect((await view(env, P.nurul, 35)).body.espaDetails.missing).toEqual([])
  })

  test('the nudge appears for an unsigned signer after 3 working days from the keyed day, never for a signed one', async () => {
    await ready(29) // keyed Friday 18 September 2026
    await tick(env, 29, 'buyer')
    advance(4 * DAY) // Tuesday 22: 2 working days (Mon, Tue)
    let v = (await view(env, P.nurul, 29)).body
    expect(v.signers.map((s: { nudge: boolean }) => s.nudge)).toEqual([false, false, false])
    advance(DAY) // Wednesday 23: 3 working days
    v = (await view(env, P.nurul, 29)).body
    const by = Object.fromEntries(v.signers.map((s: { who: string; nudge: boolean }) => [s.who, s.nudge]))
    expect(by).toEqual({ buyer: false, buyer_witness: true, developer: true })
  })

  test('the actions on the signing card: tick for the work desks, none for Legal', async () => {
    await ready(30)
    expect(actionIds((await view(env, P.nurul, 30)).body)).toContain('tick_signer')
    expect(actionIds((await view(env, P.legal, 30)).body)).not.toContain('tick_signer')
    expect(actionIds((await view(env, P.nurul, 30)).body)).not.toContain('untick_signer')
  })

  test('the keyed day uses Malaysia time: an event at 17:00 UTC counts as the next calendar day', async () => {
    env.clock.now = new Date('2026-09-12T04:00:00Z') // Saturday 12 September in Malaysia
    await yes(31)
    await insertKeyedEvent(31, '2026-09-11T17:00:00Z') // 01:00 on Saturday 12 September in Malaysia
    await readyIt(env, 31)
    // Working days after Sat 12: Mon 14, Tue 15, (Wed 16 is a holiday), Thu 17. Wed 16 has 2, Thu 17 has 3.
    env.clock.now = new Date('2026-09-16T04:00:00Z')
    const w = (await view(env, P.nurul, 31)).body
    expect(w.card.id).toBe('signing_waiting')
    expect(w.signers.some((s: { nudge: boolean }) => s.nudge)).toBe(false)
    env.clock.now = new Date('2026-09-17T04:00:00Z')
    const v = (await view(env, P.nurul, 31)).body
    expect(v.signers.every((s: { nudge: boolean }) => s.nudge)).toBe(true)
  })

  test('the tasks written by keying are the only ones: ticking adds none', async () => {
    await ready(32)
    const before = (await tasksOf(env, 32)).length
    await tick(env, 32, 'buyer')
    expect((await tasksOf(env, 32)).length).toBe(before)
  })
})

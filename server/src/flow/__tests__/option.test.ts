/**
 * PR B, the Option step: a deposit slip is read as a proposal, a fixed 5% rule blocks anything over, and a person
 * confirms. Routes, locks, roles, money and privacy. No sentence or label is pinned.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { CaseEvent } from '@mortar/core'
import {
  MIME,
  P,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cardId,
  cleanup,
  giveAccess,
  idOf,
  json,
  makeDocx,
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

const REF = 'SYN-REF-7731'
/** A slip as plain text: unique per call (the reference differs) so no two slips are the same bytes. */
let uniq = 0
const slipLines = (amount: string | null, opts: { date?: string; ref?: string | null; extra?: string[] } = {}) => [
  'DEPOSIT SLIP',
  ...(opts.date === undefined ? ['Date: 2026-12-18'] : opts.date ? [`Date: ${opts.date}`] : []),
  ...(opts.ref === null ? [] : [`Ref No: ${opts.ref ?? `${REF}-${++uniq}`}`]),
  ...(amount ? [`Amount: ${amount}`] : []),
  ...(opts.extra ?? [])
]

describe.skipIf(!TEST_DATABASE_URL)('the option deposit (PR B)', () => {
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
    await env.sql`delete from documents where file_name like 'slip-%'`
    env.clock.now = new Date('2026-09-18T04:00:00Z') // Friday 18 September 2026, midday in Malaysia
    env.aiCalls.length = 0
  })

  const booking = async (n: number, price = 500000) => {
    await seedBooking(env, { n })
    await env.sql`update bookings set price_rm = ${price} where id = ${idOf(n)}`
    env.db.forgetSnapshot?.()
  }
  const slip = (n: number, lines: string[], profile: string = P.nurul, name = `slip-${n}-${++uniq}.docx`) => {
    const form = new FormData()
    form.append('file', new File([makeDocx(lines)], name, { type: MIME.docx }))
    return env.call(profile, `${base(n)}/option/slip`, { method: 'POST', body: form })
  }
  const hand = (n: number, body: unknown, profile: string = P.nurul) =>
    send(env, profile, 'POST', `${base(n)}/option`, body)
  const confirm = (n: number, body: unknown, profile: string = P.nurul) =>
    send(env, profile, 'POST', `${base(n)}/option/confirm`, body)
  /** Confirms what the page shows. */
  const confirmShown = async (n: number, profile: string = P.nurul) => {
    const o = (await view(env, profile, n)).body.option
    return confirm(n, { optionId: o.id, paidSen: o.paidSen }, profile)
  }
  const optionRows = (n: number) =>
    env.sql`select id, kind, data from flow_records where booking_id = ${idOf(n)} and kind in ('option', 'option_confirmed') order by created_at, seq`
  const liveSlips = async () =>
    (await env.sql`select id, booking_id, removed_at, doc_type from documents where file_name like 'slip-%'`).filter(
      (d: { removed_at: unknown }) => d.removed_at === null
    )
  const closeIt = async (n: number, kind: 'cancelled' | 'spa_signed' = 'cancelled') => {
    await env.db.insertEvent({
      id: `B4TEST-EV-${n}-${kind}`,
      bookingId: idOf(n),
      applicationId: null,
      track: 'sales',
      kind,
      occurredAt: '2026-09-18T11:00:00+08:00',
      recordedAt: '2026-09-18T11:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    } as CaseEvent)
    env.db.forgetSnapshot?.()
  }

  // ----- B1: the walk guard -----

  test('a booking with no option record shows no option anywhere and its card is the usual one', async () => {
    await booking(1)
    const v = (await view(env, P.nurul, 1)).body
    expect(v.option).toBeUndefined()
    expect(v.card.id).toBe('papers_missing')
    expect(JSON.stringify(v)).not.toMatch(/option_/)
    const list = await json(await send(env, P.nurul, 'GET', '/api/flow/options'))
    expect(list.options[idOf(1)]).toBeUndefined()
  })

  // ----- hand entry and the card -----

  test('typing the amount writes an unconfirmed record and the waiting card; only Sales Admin and Manager get the confirm button', async () => {
    await booking(2)
    await giveAccess(env, 2, 'loan')
    const res = await hand(2, { paidSen: 1_200_000 })
    expect(res.status).toBe(200)
    const v = await json(res)
    expect(v.option).toMatchObject({
      paidSen: 1_200_000,
      limitSen: 2_500_000,
      confirmed: false,
      confirmedBy: null,
      slipDocumentIds: []
    })
    expect(v.card.id).toBe('option_waiting')
    expect(v.card.step).toBe('option')
    expect(v.card.waitingFor).toBeNull()
    expect(v.card.sentence).toContain('RM 12,000')
    expect(v.progressStep).toBe('option')
    const ids = (body: { actions: { id: string; main: boolean }[] }) =>
      body.actions.filter((a) => a.main).map((a) => a.id)
    expect(ids(v)).toEqual(['confirm_deposit'])
    expect(ids((await view(env, P.manager, 2)).body)).toEqual(['confirm_deposit'])
    expect(ids((await view(env, P.loan, 2)).body)).toEqual([])
    expect((await view(env, P.loan, 2)).body.card.id).toBe('option_waiting')
  })

  test('RM 25,000.00 on RM 500,000 passes the 5% rule and RM 25,000.01 is over it', async () => {
    await booking(3)
    let v = await json(await hand(3, { paidSen: 2_500_000 }))
    expect(v.card.id).toBe('option_waiting')
    v = await json(await hand(3, { paidSen: 2_500_001 }))
    expect(v.card.id).toBe('option_over_limit')
    expect(v.card.button).toBeNull()
    expect(v.actions.filter((a: { main: boolean }) => a.main)).toEqual([])
    expect(v.actions.map((a: { id: string }) => a.id)).not.toContain('confirm_deposit')
    const shown = v.option
    expect((await confirm(3, { optionId: shown.id, paidSen: shown.paidSen })).status).toBe(409)
    expect(
      await optionRows(3).then((r: unknown[]) => r.filter((x) => (x as { kind: string }).kind === 'option_confirmed'))
    ).toHaveLength(0)
  })

  test('the limit follows the booking price', async () => {
    await booking(4, 123457) // 5% is RM 6,172.85
    const v = await json(await hand(4, { paidSen: 617_286 }))
    expect(v.option.limitSen).toBe(617_285)
    expect(v.card.id).toBe('option_over_limit')
    expect((await json(await hand(4, { paidSen: 617_285 }))).card.id).toBe('option_waiting')
  })

  test('every bad body is a 400 with fixed text that echoes nothing typed', async () => {
    await booking(5)
    const planted = 'Plantedvalue99'
    const bad: unknown[] = [
      {},
      [],
      'text',
      { paidSen: 0 },
      { paidSen: -5 },
      { paidSen: 1.5 },
      { paidSen: '100' },
      { paidSen: null },
      { paidSen: 10_000_000_001 },
      { slipDate: 'soon' },
      { slipDate: '2026-02-30' },
      { endsOn: '31-12-2026' },
      { endsOn: `${planted}` },
      { reference: 'x'.repeat(61) + planted },
      { reference: `bad\0${planted}` },
      { reference: 12345 }
    ]
    for (const body of bad) {
      const res = await hand(5, body)
      expect({ body, status: res.status }).toEqual({ body, status: 400 })
      expect(JSON.stringify(await json(res))).not.toContain(planted)
    }
    expect(await optionRows(5)).toHaveLength(0)
  })

  test('the upper money bound is accepted and a hand edit keeps the other fields (every write is a full snapshot)', async () => {
    await booking(6)
    await hand(6, { paidSen: 1_000_000, reference: 'RF-1', slipDate: '2026-12-01' })
    const v = await json(await hand(6, { endsOn: '2026-10-30' }))
    expect(v.option).toMatchObject({
      paidSen: 1_000_000,
      reference: 'RF-1',
      slipDate: '2026-12-01',
      endsOn: '2026-10-30'
    })
    expect((await optionRows(6)).length).toBe(2)
    expect((await hand(6, { paidSen: 10_000_000_000 })).status).toBe(200)
  })

  test('a blank reference is stored as none', async () => {
    await booking(7)
    await hand(7, { reference: 'RF-2' })
    expect((await json(await hand(7, { reference: '   ' }))).option.reference).toBeNull()
  })

  // ----- the slip -----

  test('a slip is read as a proposal: amount, date and reference land on an unconfirmed record, and no confirmation is written', async () => {
    await booking(8)
    const res = await slip(8, slipLines('RM 12,000.00', { ref: 'SYN-REF-A' }))
    expect(res.status).toBe(200)
    const v = await json(res)
    expect(v.option).toMatchObject({
      paidSen: 1_200_000,
      slipDate: '2026-12-18',
      reference: 'SYN-REF-A',
      confirmed: false
    })
    expect(v.option.slipDocumentIds).toHaveLength(1)
    expect(v.card.id).toBe('option_waiting')
    const kinds = (await optionRows(8)).map((r: { kind: string }) => r.kind)
    expect(kinds).toEqual(['option'])
  })

  test('the slip is stored as a booking document that is no paper: no paper kind, no receipt, papers unchanged', async () => {
    await booking(9)
    const before = (await view(env, P.nurul, 9)).body
    const res = await slip(9, slipLines('RM 8,000.00'))
    expect(res.status).toBe(200)
    const docs = await env.sql`select id, booking_id, doc_type, removed_at from documents where file_name like 'slip-%'`
    expect(docs).toHaveLength(1)
    expect(docs[0].booking_id).toBe(idOf(9))
    expect(docs[0].doc_type).toBeNull()
    expect(docs[0].removed_at).toBeNull()
    expect(await env.db.getDocumentBytes(docs[0].id)).not.toBeNull()
    const receipts = (await env.db.eventsForBooking(idOf(9))).filter((e) => e.kind === 'documents_received')
    expect(receipts).toHaveLength(0)
    const after = (await view(env, P.nurul, 9)).body
    expect(after.papers).toEqual(before.papers)
    // once the deposit is confirmed the usual card is back, with the same missing papers
    expect((await confirmShown(9)).status).toBe(200)
    const back = (await view(env, P.nurul, 9)).body
    expect(back.card.id).toBe('papers_missing')
    expect(back.card.missing).toEqual(before.card.missing)
    expect(back.papers).toEqual(before.papers)
  })

  test('a slip whose amount cannot be read still writes the record, with the amount missing, and staff type it', async () => {
    await booking(10)
    const v = await json(await slip(10, slipLines(null)))
    expect(v.option.paidSen).toBeNull()
    expect(v.card.id).toBe('option_needs_amount')
    expect(v.card.button.action).toBe('record_option')
    expect((await confirm(10, { optionId: v.option.id, paidSen: null })).status).toBe(400)
    const typed = await json(await hand(10, { paidSen: 500_000 }))
    expect(typed.card.id).toBe('option_waiting')
    expect(typed.option.slipDocumentIds).toHaveLength(1)
  })

  test('a slip with two different amounts is not guessed; fee, charge and balance lines are ignored', async () => {
    await booking(11)
    expect(
      (await json(await slip(11, slipLines('RM 5,000.00', { extra: ['Total: RM 9,000.00'] })))).option.paidSen
    ).toBeNull()
    const v = await json(
      await slip(11, slipLines('RM 7,000.00', { extra: ['Service charge: RM 5.00', 'Balance: RM 20,000.00'] }))
    )
    // the first slip left the total unknown (null), so a new readable slip cannot make it known
    expect(v.option.paidSen).toBeNull()
    await booking(12)
    const ok = await json(
      await slip(12, slipLines('RM 7,000.00', { extra: ['Service charge: RM 5.00', 'Baki: RM 20,000.00'] }))
    )
    expect(ok.option.paidSen).toBe(700_000)
  })

  test('a second slip adds to the total and keeps both documents; an unreadable second slip makes the total unknown', async () => {
    await booking(13)
    await slip(13, slipLines('RM 12,000.00'))
    const two = await json(await slip(13, slipLines('RM 8,000.50')))
    expect(two.option.paidSen).toBe(2_000_050)
    expect(two.option.slipDocumentIds).toHaveLength(2)
    expect(two.card.id).toBe('option_waiting')
    const three = await json(await slip(13, slipLines(null)))
    expect(three.option.paidSen).toBeNull()
    expect(three.option.slipDocumentIds).toHaveLength(3)
    expect(three.card.id).toBe('option_needs_amount')
    expect((await json(await hand(13, { paidSen: 2_000_050 }))).card.id).toBe('option_waiting')
  })

  test('the 5% check runs on the total of the slips', async () => {
    await booking(14)
    await slip(14, slipLines('RM 15,000.00'))
    const v = await json(await slip(14, slipLines('RM 10,000.01')))
    expect(v.option.paidSen).toBe(2_500_001)
    expect(v.card.id).toBe('option_over_limit')
  })

  test('the same file twice is refused and changes nothing', async () => {
    await booking(15)
    const lines = slipLines('RM 3,000.00', { ref: 'SYN-REF-DUP' })
    expect((await slip(15, lines, P.nurul, 'slip-15-a.docx')).status).toBe(200)
    const again = await slip(15, lines, P.nurul, 'slip-15-b.docx')
    expect(again.status).toBe(409)
    expect(JSON.stringify(await json(again))).not.toContain('SYN-REF-DUP')
    expect((await view(env, P.nurul, 15)).body.option.paidSen).toBe(300_000)
    expect((await liveSlips()).length).toBe(1)
  })

  test('two slips at once both land and the total is their sum', async () => {
    await booking(16)
    const [a, b] = await Promise.all([slip(16, slipLines('RM 4,000.00')), slip(16, slipLines('RM 6,000.00'))])
    expect([a.status, b.status]).toEqual([200, 200])
    const o = (await view(env, P.nurul, 16)).body.option
    expect(o.paidSen).toBe(1_000_000)
    expect(o.slipDocumentIds).toHaveLength(2)
    expect((await liveSlips()).length).toBe(2)
  })

  test('a refused upload leaves no live slip: wrong type, empty file, no file, wrong role, closed booking, signed booking, confirmed deposit', async () => {
    await booking(17)
    await giveAccess(env, 17, 'legal')
    const post = (file: File | null, profile: string = P.nurul) => {
      const form = new FormData()
      if (file) form.append('file', file)
      return env.call(profile, `${base(17)}/option/slip`, { method: 'POST', body: form })
    }
    expect(
      (
        await post(
          new File([new TextEncoder().encode('plain text, not a slip')], 'slip-17-t.txt', { type: 'text/plain' })
        )
      ).status
    ).toBe(415)
    expect((await post(new File([], 'slip-17-e.docx', { type: MIME.docx }))).status).toBe(400)
    expect((await post(null)).status).toBe(400)
    expect((await slip(17, slipLines('RM 1,000.00'), P.legal)).status).toBe(403)
    expect(await liveSlips()).toHaveLength(0)
    await hand(17, { paidSen: 100_000 })
    expect((await confirmShown(17)).status).toBe(200)
    expect((await slip(17, slipLines('RM 1,000.00'))).status).toBe(409)
    expect(await liveSlips()).toHaveLength(0)
    await booking(18)
    await closeIt(18)
    expect((await slip(18, slipLines('RM 1,000.00'))).status).toBe(409)
    await booking(19)
    await closeIt(19, 'spa_signed')
    expect((await slip(19, slipLines('RM 1,000.00'))).status).toBe(409)
    expect(await liveSlips()).toHaveLength(0)
  })

  test('a refusal inside the lock deletes the stored slip: the booking closes between the checks and the write', async () => {
    for (const kind of ['spa_signed', 'cancelled'] as const) {
      await booking(20)
      const flow = env.db.flow as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
      const originals: Record<string, (...a: unknown[]) => Promise<unknown>> = {}
      let fired = false
      for (const [name, fn] of Object.entries(flow)) {
        if (typeof fn !== 'function' || /^(list|latest|get)/.test(name)) continue
        originals[name] = fn
        flow[name] = async function (this: unknown, ...a: unknown[]) {
          if (!fired) {
            fired = true
            await closeIt(20, kind)
          }
          return fn.apply(flow, a)
        }
      }
      let res: Response
      try {
        res = await slip(20, slipLines('RM 2,000.00'), P.nurul, `slip-20-${kind}.docx`)
      } finally {
        for (const [name, fn] of Object.entries(originals)) flow[name] = fn
      }
      expect({ kind, fired, status: res.status }).toEqual({ kind, fired: true, status: 409 })
      expect(await liveSlips()).toHaveLength(0)
      const left = await env.sql`select id from documents where file_name = ${`slip-20-${kind}.docx`}`
      for (const d of left) expect(await env.db.getDocumentBytes(d.id)).toBeNull()
      expect(await optionRows(20)).toHaveLength(0)
      await reset(env)
      await wipeFlow(env)
    }
  })

  // ----- confirmation -----

  test('Sales Admin confirms what the page showed: one confirmation record, the usual card returns, the progress shows it done', async () => {
    await booking(21)
    await hand(21, { paidSen: 1_200_000 })
    const res = await confirmShown(21)
    expect(res.status).toBe(200)
    const v = await json(res)
    expect(v.option).toMatchObject({ confirmed: true, confirmedBy: 'Nurul Aina' })
    expect(v.option.confirmedAt).toMatch(/^2026-09-18T/)
    expect(v.card.id).toBe('papers_missing')
    const rows = await optionRows(21)
    const c = rows.filter((r: { kind: string }) => r.kind === 'option_confirmed')
    expect(c).toHaveLength(1)
    expect(c[0].data).toMatchObject({ paidSen: 1_200_000, by: 'Nurul Aina', optionId: v.option.id })
  })

  test('the Manager may confirm too', async () => {
    await booking(22)
    await hand(22, { paidSen: 1_200_000 })
    expect((await confirmShown(22, P.manager)).status).toBe(200)
    expect((await view(env, P.manager, 22)).body.option.confirmedBy).toBeTruthy()
  })

  test('Loan Admin and Legal Admin get 403 on confirm, even with a bad body, and nothing is written', async () => {
    await booking(23)
    await giveAccess(env, 23, 'loan')
    await giveAccess(env, 23, 'legal')
    await hand(23, { paidSen: 1_200_000 })
    const o = (await view(env, P.nurul, 23)).body.option
    for (const profile of [P.loan, P.legal]) {
      expect((await confirm(23, { optionId: o.id, paidSen: o.paidSen }, profile)).status).toBe(403)
      expect((await confirm(23, { nonsense: true }, profile)).status).toBe(403)
    }
    expect((await confirm(23, { optionId: o.id, paidSen: o.paidSen }, P.farah)).status).toBe(404)
    expect((await optionRows(23)).filter((r: { kind: string }) => r.kind === 'option_confirmed')).toHaveLength(0)
  })

  test('confirm is bound to what was seen: a stale option id or a different amount is a 409; a bad body is a 400; nothing to confirm is a 409', async () => {
    await booking(24)
    expect((await confirm(24, { optionId: 'x', paidSen: 100 })).status).toBe(409)
    await hand(24, { paidSen: 1_000_000 })
    const seen = (await view(env, P.nurul, 24)).body.option
    expect((await confirm(24, { optionId: seen.id, paidSen: 999_999 })).status).toBe(409)
    expect((await confirm(24, { optionId: 'FL-not-it', paidSen: seen.paidSen })).status).toBe(409)
    for (const body of [
      {},
      { optionId: seen.id },
      { paidSen: 1 },
      { optionId: 5, paidSen: 1 },
      { optionId: seen.id, paidSen: 1.5 },
      'x'
    ])
      expect({ body, status: (await confirm(24, body)).status }).toEqual({ body, status: 400 })
    // the amount changed after the page loaded
    await hand(24, { paidSen: 1_100_000 })
    expect((await confirm(24, { optionId: seen.id, paidSen: seen.paidSen })).status).toBe(409)
    expect((await optionRows(24)).filter((r: { kind: string }) => r.kind === 'option_confirmed')).toHaveLength(0)
    expect((await confirmShown(24)).status).toBe(200)
  })

  test('two confirms at once record one confirmation', async () => {
    await booking(25)
    await hand(25, { paidSen: 1_000_000 })
    const o = (await view(env, P.nurul, 25)).body.option
    const [a, b] = await Promise.all([
      confirm(25, { optionId: o.id, paidSen: o.paidSen }),
      confirm(25, { optionId: o.id, paidSen: o.paidSen }, P.manager)
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect((await optionRows(25)).filter((r: { kind: string }) => r.kind === 'option_confirmed')).toHaveLength(1)
  })

  test('after confirmation only the end date can change, and it does not need a new confirmation', async () => {
    await booking(26)
    await hand(26, { paidSen: 1_000_000, reference: 'RF-26', slipDate: '2026-12-01' })
    await confirmShown(26)
    for (const body of [
      { paidSen: 2_000_000 },
      { slipDate: '2026-12-02' },
      { reference: 'RF-X' },
      { paidSen: 1_000_000, endsOn: '2026-10-30' }
    ]) {
      expect({ body, status: (await hand(26, body)).status }).toEqual({ body, status: 409 })
    }
    expect((await slip(26, slipLines('RM 1,000.00'))).status).toBe(409)
    const v = await json(await hand(26, { endsOn: '2026-10-30' }))
    expect(v.option).toMatchObject({ endsOn: '2026-10-30', confirmed: true, paidSen: 1_000_000, reference: 'RF-26' })
    expect(v.option.confirmedBy).toBeTruthy()
    expect((await confirmShown(26)).status).toBe(409)
  })

  test('the end date can be set before confirmation and days left counts calendar days from today', async () => {
    await booking(27)
    await hand(27, { paidSen: 1_000_000 })
    expect((await json(await hand(27, { endsOn: '2026-09-28' }))).option.daysLeft).toBe(10)
    expect((await json(await hand(27, { endsOn: '2026-09-18' }))).option.daysLeft).toBe(0)
    expect((await json(await hand(27, { endsOn: '2026-09-15' }))).option.daysLeft).toBe(-3)
    const none = await booking(28)
    void none
    await hand(28, { paidSen: 1_000_000 })
    expect((await view(env, P.nurul, 28)).body.option.daysLeft).toBeNull()
  })

  test('a closed or signed booking answers 409 on every option route', async () => {
    for (const [n, kind] of [
      [29, 'cancelled'],
      [30, 'spa_signed']
    ] as const) {
      await booking(n)
      await hand(n, { paidSen: 1_000_000 })
      const o = (await view(env, P.nurul, n)).body.option
      await closeIt(n, kind)
      expect({ n, status: (await hand(n, { endsOn: '2026-10-30' })).status }).toEqual({ n, status: 409 })
      expect({ n, status: (await hand(n, { paidSen: 2_000_000 })).status }).toEqual({ n, status: 409 })
      expect({ n, status: (await confirm(n, { optionId: o.id, paidSen: o.paidSen })).status }).toEqual({
        n,
        status: 409
      })
      expect({ n, status: (await slip(n, slipLines('RM 1,000.00'))).status }).toEqual({ n, status: 409 })
    }
  })

  test('hand entry is for the work desks: Legal gets 403, another desk 404', async () => {
    await booking(31)
    await giveAccess(env, 31, 'legal')
    expect((await hand(31, { paidSen: 1 }, P.legal)).status).toBe(403)
    expect((await hand(31, { paidSen: 1 }, P.farah)).status).toBe(404)
    expect((await slip(31, slipLines('RM 1.00'), P.farah)).status).toBe(404)
    expect(await optionRows(31)).toHaveLength(0)
  })

  test('an unconfirmed option never hides the confirm-signed card', async () => {
    const o = (await bookingWithOffers(env, 32, ['Apex Bank']))['Apex Bank']
    await sayYes(env, 32, o.id)
    await hand(32, { paidSen: 1_000_000 })
    expect(await cardId(env, P.nurul, 32)).toBe('option_waiting')
    await env.db.insertEvent({
      id: 'B4TEST-EV-32-PROV',
      bookingId: idOf(32),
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
    expect(await cardId(env, P.nurul, 32)).toBe('signed_check')
    expect((await view(env, P.nurul, 32)).body.option).toBeDefined()
  })

  // ----- privacy and the AI -----

  test('no AI request is made and the slip text and reference stay out of responses, errors, logs and stored rows', async () => {
    await booking(33)
    const lines: string[] = []
    const real = { log: console.log, error: console.error, warn: console.warn, info: console.info }
    const keep = (...a: unknown[]) =>
      void lines.push(
        a
          .map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x)))
          .join(' ')
      )
    console.log = console.error = console.warn = console.info = keep
    const answers: string[] = []
    try {
      const file = slipLines('RM 4,000.00', {
        ref: 'SYN-REF-PRIV',
        extra: ['Payer: Plantedpayer Syn', 'Narration: Plantednarration']
      })
      const first = await slip(33, file, P.nurul, 'slip-33-p.docx')
      answers.push(await first.text())
      const dup = await slip(33, file, P.nurul, 'slip-33-q.docx')
      answers.push(await dup.text())
      answers.push(await (await hand(33, { reference: 'x'.repeat(70) + 'SYN-REF-PRIV' })).text())
      answers.push(await (await slip(33, slipLines('RM 1.00'), P.legal)).text())
    } finally {
      Object.assign(console, real)
    }
    expect(env.aiCalls).toHaveLength(0)
    const errors = answers.filter((a) => a.includes('"error"')).join('\n')
    expect(errors).not.toContain('SYN-REF-PRIV')
    expect(lines.join('\n')).not.toMatch(/SYN-REF-PRIV|Plantedpayer|Plantednarration/)
    const stored = JSON.stringify(await env.sql`select data from flow_records where booking_id = ${idOf(33)}`)
    expect(stored).not.toMatch(/Plantedpayer|Plantednarration|DEPOSIT SLIP/)
  })

  // ----- the deposit list for the Bookings page -----

  test('GET /api/flow/options lists only bookings with a record that the person may open, with the amount and the limit', async () => {
    await booking(34)
    await booking(35, 600000)
    await booking(36)
    await hand(34, { paidSen: 1_200_000 })
    await slip(35, slipLines(null))
    const mine = (await json(await send(env, P.nurul, 'GET', '/api/flow/options'))).options
    expect(mine[idOf(34)]).toEqual({ paidSen: 1_200_000, limitSen: 2_500_000 })
    expect(mine[idOf(35)]).toEqual({ paidSen: null, limitSen: 3_000_000 })
    expect(mine[idOf(36)]).toBeUndefined()
    await hand(34, { paidSen: 1_300_000 })
    expect((await json(await send(env, P.nurul, 'GET', '/api/flow/options'))).options[idOf(34)].paidSen).toBe(1_300_000)
    const other = (await json(await send(env, P.farah, 'GET', '/api/flow/options'))).options
    expect(other[idOf(34)]).toBeUndefined()
    const noSession = await env.app.fetch(new Request('http://test/api/flow/options'))
    expect(noSession?.status).toBe(401)
  })
})

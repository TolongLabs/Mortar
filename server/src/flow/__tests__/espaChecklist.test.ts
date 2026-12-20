/** eSPA details checklist (decision 0050): item routes, roles, masking, locks, undo and the view. Synthetic data only. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import {
  DETAILS,
  P,
  TEST_DATABASE_URL,
  approveSpa,
  base,
  bookingWithOffers,
  cleanup,
  giveAccess,
  idOf,
  json,
  makeEnv,
  reset,
  saveDetails,
  sayYes,
  send,
  view,
  wipeFlow,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)
const HOUR = 3_600_000
const KEYS = [
  'buyer.address',
  'buyer.postcode',
  'buyer.city',
  'buyer.state',
  'buyer.country',
  'buyer.citizenship',
  'buyer.race',
  'witness.name',
  'witness.ic',
  'witness.mobile',
  'witness.email'
] as const
const RAW_IC = DETAILS.witness.ic // 000000-00-4901
const RAW_MOBILE = DETAILS.witness.mobile // +60 00-000 4902
const ALL_VALUES = [...Object.values(DETAILS.buyer), ...Object.values(DETAILS.witness)]

describe.skipIf(!TEST_DATABASE_URL)('eSPA checklist routes and view', () => {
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

  const item = (n: number, key: string, who: string = P.nurul) =>
    view(env, who, n).then((v) => (v.body.espaDetails.items as { key: string }[]).find((i) => i.key === key) as Loose)
  type Loose = ReturnType<typeof JSON.parse>
  const itemsOf = async (n: number, who: string = P.nurul) =>
    (await view(env, who, n)).body.espaDetails.items as Loose[]
  const act = (n: number, key: string, action: string, who: string = P.nurul, body: unknown = {}) =>
    send(env, who, 'POST', `${base(n)}/espa-items/${key}/${action}`, body)
  const advance = (ms: number) => void (env.clock.now = new Date(env.clock.now.getTime() + ms))
  const rows = async (n: number, kind: string) =>
    (await env.sql`select id, data from flow_records where booking_id = ${idOf(n)} and kind = ${kind} order by created_at, seq`) as Loose[]

  /** Buyer said yes, Legal has access, Loan has access; nothing saved yet. */
  const yes = async (n: number) => {
    const o = (await bookingWithOffers(env, n, ['Apex Bank']))['Apex Bank']
    expect((await sayYes(env, n, o.id)).status).toBe(200)
    await giveAccess(env, n, 'legal')
  }
  /** All 11 saved by hand (old form route), nothing approved. */
  const filled = async (n: number) => {
    await yes(n)
    expect((await saveDetails(env, n)).status).toBe(200)
  }
  /** Seeds what Mortar's reader would have stored: one espa_details row and one mortar tick per key. */
  const seedMortar = async (n: number, buyer: Record<string, string | null>, docId = 'DOC-IC-1') => {
    const t = env.clock.now.toISOString()
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by)
      values (${`SEED-D-${n}`}, ${idOf(n)}, 'espa_details', ${JSON.stringify({ buyer: { ...Object.fromEntries(Object.keys(DETAILS.buyer).map((k) => [k, null])), ...buyer }, witness: { name: null, ic: null, mobile: null, email: null } })}::jsonb, ${t}, 'Mortar')`
    let i = 0
    for (const [k, v] of Object.entries(buyer)) {
      if (v === null) continue
      await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by)
        values (${`SEED-T-${n}-${i++}`}, ${idOf(n)}, 'espa_tick', ${JSON.stringify({ key: `buyer.${k}`, ticked: true, by: 'mortar', documentId: docId, requested: false, prev: null, prevDetailsId: null })}::jsonb, ${t}, 'Mortar')`
    }
    advance(1000)
  }

  // ----- AC3/AC5: hand entry writes ticks -----
  test('per-key /value stores the typed value, ticks it by person with no document, and keeps every other key', async () => {
    await yes(1)
    expect((await saveDetails(env, 1, { buyer: { address: DETAILS.buyer.address }, witness: {} })).status).toBe(200)
    const res = await act(1, 'buyer.city', 'value', P.nurul, { value: ' Synville ' })
    expect(res.status).toBe(200)
    const i = await item(1, 'buyer.city')
    expect(i).toMatchObject({ value: 'Synville', state: 'ticked', by: 'person', documentId: null })
    expect((await item(1, 'buyer.address')).value).toBe(DETAILS.buyer.address)
    const ticks = await rows(1, 'espa_tick')
    const last = ticks[ticks.length - 1].data
    expect(last).toMatchObject({ key: 'buyer.city', ticked: true, by: 'person', documentId: null })
    // espa_tick never holds a value (G1)
    for (const t of ticks) expect(JSON.stringify(t.data)).not.toContain('Synville')
  })

  test('the old /espa-details route merges (a missing key keeps its stored value) and ticks only the keys it set', async () => {
    await yes(2)
    await saveDetails(env, 2, { buyer: { address: DETAILS.buyer.address, city: 'Synville' }, witness: {} })
    const before = (await rows(2, 'espa_tick')).length
    await saveDetails(env, 2, { buyer: { postcode: '00123' }, witness: {} })
    expect((await item(2, 'buyer.address')).value).toBe(DETAILS.buyer.address)
    expect((await item(2, 'buyer.city')).value).toBe('Synville')
    expect((await item(2, 'buyer.postcode')).value).toBe('00123')
    const added = (await rows(2, 'espa_tick')).slice(before).map((r) => r.data.key)
    expect(added).toEqual(['buyer.postcode'])
  })

  test('/value refuses blank, over-long, bad-format and masked values with fixed text that never echoes the value', async () => {
    await yes(3)
    const bad: [string, string, unknown][] = [
      ['buyer.postcode', 'value', '1234x'],
      ['buyer.city', 'value', 'x'.repeat(201)],
      ['buyer.city', 'value', '   '],
      ['witness.email', 'value', 'not-an-email-9988'],
      ['witness.mobile', 'value', 'abc-secret-phone'],
      ['witness.ic', 'value', '****-**-4901'],
      ['witness.ic', 'value', '••••••-••-4901'],
      ['witness.mobile', 'value', '+•• ••-••• 4902'],
      ['buyer.address', 'value', '12 Lorong *** Syntest'],
      ['buyer.city', 'value', 42]
    ]
    for (const [key, action, value] of bad) {
      const res = await act(3, key, action, P.nurul, { value })
      expect([key, value, res.status]).toEqual([key, value, 400])
      const text = await res.text()
      if (typeof value === 'string' && value.trim()) expect(text).not.toContain(value.trim())
    }
    const star = await act(3, 'witness.ic', 'value', P.nurul, { value: '****-**-4901' })
    expect(await star.text()).toContain('Type the full value.')
    expect((await rows(3, 'espa_details')).length).toBe(0)
  })

  test('a bad key is 400 with fixed text on every item route', async () => {
    await yes(4)
    for (const a of ['tick', 'untick', 'undo', 'request', 'value']) {
      const res = await act(4, 'buyer.nonsense', a, P.nurul, { value: 'x' })
      expect(res.status).toBe(400)
      expect(await res.text()).not.toContain('nonsense')
    }
  })

  // ----- AC5 / F2 / K1: roles -----
  test('another desk gets 404 before any role check, on every item route and the old route', async () => {
    await filled(5)
    for (const a of ['tick', 'untick', 'undo', 'request', 'value']) {
      expect((await act(5, 'buyer.address', a, P.farah, { value: 'x' })).status).toBe(404)
    }
    expect((await saveDetails(env, 5, DETAILS, P.farah)).status).toBe(404)
  })

  test('Loan Admin (with access) gets 403 on every item write and sees no espaDetails', async () => {
    await filled(6)
    await giveAccess(env, 6, 'loan')
    for (const a of ['tick', 'untick', 'undo', 'request', 'value']) {
      expect((await act(6, 'buyer.address', a, P.loan, { value: 'x' })).status).toBe(403)
    }
    expect((await saveDetails(env, 6, DETAILS, P.loan)).status).toBe(403)
    const v = await view(env, P.loan, 6)
    expect(v.status).toBe(200)
    expect(v.body.espaDetails).toBeUndefined()
  })

  test('Legal Admin may tick, untick and undo, but not type (value, old route) and not request', async () => {
    await filled(7)
    expect((await act(7, 'buyer.city', 'untick', P.legal)).status).toBe(200)
    expect((await act(7, 'buyer.city', 'tick', P.legal)).status).toBe(200)
    expect((await act(7, 'buyer.city', 'untick', P.legal)).status).toBe(200)
    expect((await act(7, 'buyer.city', 'undo', P.legal)).status).toBe(200)
    expect((await act(7, 'buyer.city', 'value', P.legal, { value: 'Newville' })).status).toBe(403)
    expect((await act(7, 'buyer.address', 'request', P.legal)).status).toBe(403)
    expect((await saveDetails(env, 7, DETAILS, P.legal)).status).toBe(403)
    expect((await item(7, 'buyer.city')).value).toBe(DETAILS.buyer.city)
  })

  test('Sales Admin and Manager may do everything; Delete And Request only on keys that have a document', async () => {
    await filled(8)
    for (const who of [P.nurul, P.manager]) {
      expect((await act(8, 'buyer.city', 'untick', who)).status).toBe(200)
      expect((await act(8, 'buyer.city', 'tick', who)).status).toBe(200)
      expect((await act(8, 'buyer.city', 'value', who, { value: 'Synville' })).status).toBe(200)
    }
    expect((await act(8, 'buyer.address', 'request', P.manager)).status).toBe(200)
    // G4: hand-only keys cannot be requested
    for (const k of ['buyer.race', 'buyer.citizenship', 'witness.mobile', 'witness.email']) {
      expect((await act(8, k, 'request', P.nurul)).status).toBe(400)
    }
  })

  // ----- AC4 / F4: tick, untick, request -----
  test('/tick with no value is 409; /untick keeps the document id and makes the key a to-do that blocks Legal approval', async () => {
    await yes(9)
    await seedMortar(9, { address: DETAILS.buyer.address, postcode: '00123', city: null })
    expect((await act(9, 'buyer.city', 'tick')).status).toBe(409)
    expect((await item(9, 'buyer.address')).documentId).toBe('DOC-IC-1')
    expect((await act(9, 'buyer.address', 'untick')).status).toBe(200)
    expect(await item(9, 'buyer.address')).toMatchObject({
      state: 'todo',
      documentId: 'DOC-IC-1',
      value: DETAILS.buyer.address
    })
    expect((await view(env, P.nurul, 9)).body.espaDetails.missing).toContain('buyer.address')
    // H4: tick keeps the document, by becomes person
    expect((await act(9, 'buyer.address', 'tick')).status).toBe(200)
    expect(await item(9, 'buyer.address')).toMatchObject({ state: 'ticked', by: 'person', documentId: 'DOC-IC-1' })
  })

  test('Legal approval is refused with 409 while a key is unticked, and works once it is ticked again', async () => {
    await filled(10)
    await act(10, 'witness.name', 'untick')
    const r1 = await send(env, P.legal, 'POST', `${base(10)}/spa-review`, { decision: 'approve' })
    expect(r1.status).toBe(409)
    await act(10, 'witness.name', 'tick')
    expect((await send(env, P.legal, 'POST', `${base(10)}/spa-review`, { decision: 'approve' })).status).toBe(200)
  })

  test('/request deletes that key only, marks it requested, and puts the document wanted in the ready message', async () => {
    await filled(11)
    expect((await act(11, 'buyer.address', 'request')).status).toBe(200)
    expect(await item(11, 'buyer.address')).toMatchObject({ value: null, state: 'requested' })
    expect((await item(11, 'buyer.city')).value).toBe(DETAILS.buyer.city)
    let text = JSON.stringify((await view(env, P.nurul, 11)).body)
    expect(text).toContain('IC Copy')
    expect(text).not.toContain(DETAILS.buyer.address)
    expect((await act(11, 'witness.ic', 'request')).status).toBe(200)
    text = JSON.stringify((await view(env, P.nurul, 11)).body)
    expect(text).toContain('Witness IC Copy')
    expect((await view(env, P.nurul, 11)).body.espaDetails.missing).toEqual(
      expect.arrayContaining(['buyer.address', 'witness.ic'])
    )
    // Mortar never messages the buyer: no message or email row is written by the request
    const sent = await env.sql`select 1 from messages where booking_id = ${idOf(11)}`.catch(() => [])
    expect(sent.length).toBe(0)
  })

  // ----- G2: approved details are frozen -----
  test('every item write is 409 while Legal stands approved; after a send-back the writes work again, and a new approval freezes them again', async () => {
    await yes(12)
    expect((await approveSpa(env, 12)).status).toBe(200)
    for (const a of ['tick', 'untick', 'undo', 'request', 'value']) {
      expect((await act(12, 'buyer.address', a, P.nurul, { value: 'Newville' })).status).toBe(409)
    }
    expect((await saveDetails(env, 12, DETAILS)).status).toBe(409)
    expect((await item(12, 'buyer.address')).value).toBe(DETAILS.buyer.address)
    // an approved review cannot be sent back (Legal already checked); the plain path is a send-back before approval
    expect(
      (await send(env, P.legal, 'POST', `${base(12)}/spa-review`, { decision: 'send_back', note: 'x' })).status
    ).toBe(409)

    await yes(34)
    await saveDetails(env, 34)
    expect(
      (await send(env, P.legal, 'POST', `${base(34)}/spa-review`, { decision: 'send_back', note: 'Fix the city' }))
        .status
    ).toBe(200)
    expect((await act(34, 'buyer.city', 'untick')).status).toBe(200)
    expect((await act(34, 'buyer.city', 'value', P.nurul, { value: 'Newville' })).status).toBe(200)
    expect((await item(34, 'buyer.city')).value).toBe('Newville')
    expect((await act(34, 'buyer.address', 'request')).status).toBe(200)
    expect((await act(34, 'buyer.address', 'undo')).status).toBe(200)
    expect((await send(env, P.nurul, 'POST', `${base(34)}/spa-resend`)).status).toBe(200)
    expect((await send(env, P.legal, 'POST', `${base(34)}/spa-review`, { decision: 'approve' })).status).toBe(200)
    expect((await act(34, 'buyer.city', 'untick')).status).toBe(409)
  })

  // ----- undo (F4, G5, H1, H2, K4) -----
  test('undo of an untick restores ticked; a second undo straight after is 409; undo with no tick is 409', async () => {
    await yes(13)
    // a value saved before this change has no espa_tick row at all: nothing to undo (K4)
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by)
      values ('LEGACY-D-13', ${idOf(13)}, 'espa_details', ${JSON.stringify(DETAILS)}::jsonb, ${env.clock.now.toISOString()}, 'Nurul')`
    env.clock.now = new Date(env.clock.now.getTime() + 1000)
    expect((await act(13, 'buyer.city', 'undo')).status).toBe(409)
    expect(await item(13, 'buyer.city')).toMatchObject({ state: 'ticked', by: 'person' }) // legacy value counts as ticked by person
    await act(13, 'buyer.city', 'untick')
    expect((await act(13, 'buyer.city', 'undo')).status).toBe(200)
    expect(await item(13, 'buyer.city')).toMatchObject({ state: 'ticked', by: 'person' })
    expect((await act(13, 'buyer.city', 'undo')).status).toBe(409)
  })

  test('undo of a request restores that one value and its tick, and leaves every other key as it is now', async () => {
    await filled(14)
    await act(14, 'buyer.address', 'request')
    await act(14, 'buyer.city', 'value', P.nurul, { value: 'Newville' })
    expect((await act(14, 'buyer.address', 'undo')).status).toBe(200)
    expect(await item(14, 'buyer.address')).toMatchObject({ value: DETAILS.buyer.address, state: 'ticked' })
    expect((await item(14, 'buyer.city')).value).toBe('Newville')
  })

  test('undo of a Mortar-first tick (value came with it) gives not_found; undo of a first hand entry gives not_found', async () => {
    await yes(15)
    await seedMortar(15, { address: DETAILS.buyer.address })
    expect(await item(15, 'buyer.address')).toMatchObject({ state: 'ticked', by: 'mortar', documentId: 'DOC-IC-1' })
    // undo the Mortar tick itself: the value came with it, so the key goes back to not_found
    expect((await act(15, 'buyer.address', 'undo')).status).toBe(200)
    expect(await item(15, 'buyer.address')).toMatchObject({ value: null, state: 'not_found' })
    // hand entry on an empty key, then undo
    await act(15, 'buyer.city', 'value', P.nurul, { value: 'Synville' })
    expect((await act(15, 'buyer.city', 'undo')).status).toBe(200)
    expect(await item(15, 'buyer.city')).toMatchObject({ value: null, state: 'not_found' })
  })

  test('a requested item has no document and its undo restores the value and its document', async () => {
    await yes(33)
    await seedMortar(33, { address: DETAILS.buyer.address })
    expect((await act(33, 'buyer.address', 'request')).status).toBe(200)
    expect(await item(33, 'buyer.address')).toMatchObject({
      value: null,
      state: 'requested',
      documentId: null,
      documentName: null
    })
    expect((await act(33, 'buyer.address', 'undo')).status).toBe(200)
    expect(await item(33, 'buyer.address')).toMatchObject({
      value: DETAILS.buyer.address,
      state: 'ticked',
      by: 'mortar',
      documentId: 'DOC-IC-1'
    })
  })

  test('undo works within 24 hours and is 409 after', async () => {
    await filled(16)
    await act(16, 'buyer.city', 'untick')
    advance(23 * HOUR)
    expect((await act(16, 'buyer.city', 'undo')).status).toBe(200)
    await act(16, 'buyer.race', 'untick')
    advance(25 * HOUR)
    expect((await act(16, 'buyer.race', 'undo')).status).toBe(409)
    expect((await item(16, 'buyer.race')).state).toBe('todo')
  })

  test('the missing-details card says how many eSPA details are not ticked yet, with the right singular, and no longer says to ask and save', async () => {
    await yes(35)
    const none = (await view(env, P.nurul, 35)).body.card
    expect(none.id).toBe('espa_details_missing')
    expect(none.sentence).toBe('11 eSPA details are not ticked yet.')
    await saveDetails(env, 35)
    expect((await act(35, 'buyer.city', 'untick')).status).toBe(200)
    const one = (await view(env, P.nurul, 35)).body.card
    expect(one.id).toBe('espa_details_missing')
    expect(one.sentence).toBe('1 eSPA detail is not ticked yet.')
    for (const c of [none, one]) expect(c.sentence).not.toMatch(/missing|save them|\bAsk\b/)
    await act(35, 'buyer.city', 'tick')
    expect((await view(env, P.nurul, 35)).body.card.id).not.toBe('espa_details_missing')
  })

  // ----- K8 / K10: the view's flags -----
  test('canType is true only for Sales Admin and Manager, and false for Legal and for everyone once approved; approved follows Legal', async () => {
    await filled(30)
    for (const [who, can] of [
      [P.nurul, true],
      [P.manager, true],
      [P.legal, false]
    ] as const) {
      const d = (await view(env, who, 30)).body.espaDetails
      expect([who, d.canType]).toEqual([who, can])
      expect(d.approved).toBe(false)
      expect(d.todoMessage).toBeNull()
    }
    expect((await send(env, P.legal, 'POST', `${base(30)}/spa-review`, { decision: 'approve' })).status).toBe(200)
    for (const who of [P.nurul, P.manager, P.legal]) {
      const d = (await view(env, who, 30)).body.espaDetails
      expect([who, d.canType, d.approved]).toEqual([who, false, true])
    }
  })

  test('requestable is false for race, citizenship, witness mobile and email, and for any Legal viewer; wanted names the document', async () => {
    await filled(31)
    const sales = await itemsOf(31)
    for (const i of sales) {
      const hand = ['buyer.citizenship', 'buyer.race', 'witness.mobile', 'witness.email'].includes(i.key)
      expect([i.key, i.requestable]).toEqual([i.key, !hand])
      const wanted =
        i.key.startsWith('buyer.') && !hand
          ? 'IC Copy'
          : ['witness.name', 'witness.ic'].includes(i.key)
            ? 'Witness IC Copy'
            : null
      expect([i.key, i.wanted]).toEqual([i.key, wanted])
      expect(typeof i.undoable).toBe('boolean')
    }
    for (const i of await itemsOf(31, P.legal)) expect([i.key, i.requestable]).toEqual([i.key, false])
  })

  test('todoMessage is set only while an item is requested, names the document, and holds no buyer value', async () => {
    await filled(32)
    expect((await view(env, P.nurul, 32)).body.espaDetails.todoMessage).toBeNull()
    await act(32, 'buyer.address', 'request')
    const m = (await view(env, P.nurul, 32)).body.espaDetails.todoMessage as string
    expect(m).toMatch(/copy of .*\bIC\b/i) // names the document in plain words
    for (const v of ALL_VALUES) expect(m).not.toContain(v)
    await act(32, 'buyer.address', 'undo')
    expect((await view(env, P.nurul, 32)).body.espaDetails.todoMessage).toBeNull()
  })

  // ----- AC6 / F1: the view and masking -----
  test('items are the 11 keys for Sales Admin, Legal Admin and Manager, with documentName null when no document', async () => {
    await filled(17)
    for (const who of [P.nurul, P.legal, P.manager]) {
      const items = await itemsOf(17, who)
      expect(items.map((i) => i.key)).toEqual([...KEYS])
      for (const i of items) {
        expect(i).toMatchObject({ state: 'ticked', by: 'person', documentId: null, documentName: null })
        expect(typeof i.label).toBe('string')
      }
    }
  })

  test('witness IC and mobile are masked to the last 4 in every espaDetails payload; address shows in full', async () => {
    await filled(18)
    const check = (body: Loose) => {
      const s = JSON.stringify(body.espaDetails ?? body)
      expect(s).not.toContain(RAW_IC)
      expect(s).not.toContain(RAW_MOBILE)
      expect(s).not.toContain('000000-00-4901')
      const items = body.espaDetails.items as Loose[]
      expect(items.find((i) => i.key === 'witness.ic').value).toMatch(/4901$/)
      expect(items.find((i) => i.key === 'witness.mobile').value).toMatch(/4902$/)
      expect(items.find((i) => i.key === 'witness.ic').value).not.toContain('000000')
      expect(body.espaDetails.groups.witness.ic).toMatch(/4901$/)
      expect(body.espaDetails.groups.witness.mobile).toMatch(/4902$/)
      expect(items.find((i) => i.key === 'buyer.address').value).toBe(DETAILS.buyer.address)
    }
    for (const who of [P.nurul, P.legal, P.manager]) check((await view(env, who, 18)).body)
    // and in the answer to every write that returns the view
    for (const [a, who, body] of [
      ['untick', P.nurul, {}],
      ['tick', P.legal, {}],
      ['value', P.manager, { value: 'Synville' }]
    ] as const) {
      const res = await act(18, a === 'value' ? 'buyer.city' : 'witness.ic', a, who, body)
      expect(res.status).toBe(200)
      check(await json(res))
    }
    check(await json(await saveDetails(env, 18, { buyer: { city: 'Synville' }, witness: {} })))
    check(await json(await act(18, 'witness.ic', 'undo')))
  })

  test('a masked witness value sent back through the old route is never written as the new value', async () => {
    await filled(19)
    const masked = (await item(19, 'witness.ic')).value as string
    await saveDetails(env, 19, { buyer: {}, witness: { ic: masked } })
    const stored = await rows(19, 'espa_details')
    expect(JSON.stringify(stored[stored.length - 1].data)).toContain(RAW_IC)
  })

  // ----- AC8: no buyer value in logs or errors -----
  test('no detail value reaches the console or any error body', async () => {
    const spies = (['log', 'warn', 'error', 'info'] as const).map((m) => spyOn(console, m))
    try {
      await filled(20)
      const bodies: string[] = []
      for (const [k, a, who] of [
        ['buyer.address', 'request', P.legal],
        ['buyer.city', 'value', P.legal], // Legal may not type: 403, body must not echo
        ['buyer.race', 'request', P.nurul],
        ['buyer.city', 'tick', P.farah],
        ['witness.ic', 'value', P.nurul]
      ] as const) {
        const res = await act(20, k, a, who, { value: '****-**-4901' })
        if (res.status >= 400) bodies.push(await res.text())
      }
      const bad = await saveDetails(env, 20, { buyer: 'x', witness: DETAILS.witness })
      expect(bad.status).toBe(400)
      bodies.push(await bad.text())
      const undo = await act(20, 'buyer.city', 'undo', P.nurul)
      if (undo.status >= 400) bodies.push(await undo.text())
      const seen = [...bodies, ...spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' ')))].join('\n')
      for (const v of ALL_VALUES) expect(seen).not.toContain(v)
    } finally {
      spies.forEach((s) => s.mockRestore())
    }
  })

  // ----- G3: one transaction per combined write -----
  test('saveEspaItems writes nothing when any row of the combined write fails (one transaction)', async () => {
    await yes(21)
    const dup = `DUP-${Date.now()}`
    const at = env.clock.now.toISOString()
    const mk = (id: string, kind: 'espa_details' | 'espa_tick', data: Record<string, unknown>) => ({
      id,
      bookingId: idOf(21),
      kind,
      data,
      createdAt: at,
      createdBy: 'Test'
    })
    const details = mk(`${dup}-d`, 'espa_details', { buyer: { address: 'x' }, witness: {} })
    const t1 = mk(`${dup}-t`, 'espa_tick', {
      key: 'buyer.address',
      ticked: true,
      by: 'person',
      documentId: null,
      requested: false,
      prev: null,
      prevDetailsId: null
    })
    const t2 = { ...t1 } // same primary key: the second insert must fail
    await expect(env.db.flow!.saveEspaItems({ bookingId: idOf(21), make: () => [details, t1, t2] })).rejects.toThrow()
    expect((await rows(21, 'espa_details')).length).toBe(0)
    expect((await rows(21, 'espa_tick')).length).toBe(0)
  })

  test('the lock makes two simultaneous ticks of the same key write consistent state (no torn pair)', async () => {
    await filled(22)
    await Promise.all([
      act(22, 'buyer.city', 'untick'),
      act(22, 'buyer.city', 'untick'),
      act(22, 'buyer.race', 'untick')
    ])
    const items = await itemsOf(22)
    expect(items.find((i) => i.key === 'buyer.city')!.state).toBe('todo')
    expect(items.find((i) => i.key === 'buyer.race')!.state).toBe('todo')
    expect(items.filter((i) => i.state === 'ticked').length).toBe(9)
  })
})

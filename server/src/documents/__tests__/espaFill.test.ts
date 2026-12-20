/** AC2 / F6 / G2 / G3: an uploaded IC copy read by the script alone ticks what it found, and never more. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  idOf,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  type Env
} from './harness'

setDefaultTimeout(60_000)

interface Data {
  buyer: Record<string, string | null>
  key: string
  ticked: boolean
  by: string
  documentId: string | null
}

const icCopy = (n: number, address = ['12 LORONG SYNTEST 99', 'TAMAN SYNVILLE', '40000 SHAH ALAM, SELANGOR']) => [
  'MYKAD',
  icOf(n),
  nameOf(n),
  ...address,
  'WARGANEGARA'
]

describe.skipIf(!TEST_DATABASE_URL)('Mortar fills the eSPA checklist from an IC copy', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await env.sql`delete from flow_records where booking_id like 'B4TEST-%'`
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await env.sql`delete from flow_records where booking_id like 'B4TEST-%'`
    env.aiCalls.length = 0
    env.clock.now = new Date('2026-09-18T04:00:00Z')
  })
  const rows = async (n: number, kind: string) =>
    (await env.sql`select id, data from flow_records where booking_id = ${idOf(n)} and kind = ${kind} order by created_at, seq`) as {
      id: string
      data: Data
    }[]
  const upload = (lines: string[], name = 'ic.docx') => env.upload(P.nurul, name, makeDocx(lines), MIME.docx)
  const latestBuyer = async (n: number): Promise<Record<string, string | null> | null> => {
    const r = await rows(n, 'espa_details')
    return r.length ? r[r.length - 1].data.buyer : null
  }

  test('writes one espa_details and one mortar espa_tick per found key, with the document id; race and citizenship never', async () => {
    await seedBooking(env, { n: 1 })
    const res = await upload(icCopy(1))
    expect(res.status).toBe(201)
    const doc = ((await res.json()) as { document: { id: string } }).document.id
    expect(env.aiCalls.length).toBe(0)
    expect((await rows(1, 'espa_details')).length).toBe(1)
    const b = await latestBuyer(1)
    expect(b!).toMatchObject({ postcode: '40000', state: 'Selangor', country: 'Malaysia' })
    expect(String(b!.address).toLowerCase()).toContain('lorong syntest 99')
    expect(b!.race ?? null).toBeNull()
    expect(b!.citizenship ?? null).toBeNull()
    const ticks = await rows(1, 'espa_tick')
    expect(ticks.map((t) => t.data.key).sort()).toEqual([
      'buyer.address',
      'buyer.city',
      'buyer.country',
      'buyer.postcode',
      'buyer.state'
    ])
    for (const t of ticks) expect(t.data).toMatchObject({ ticked: true, by: 'mortar', documentId: doc })
  })

  test('never overwrites a value a person typed or ticked, and never touches a key a person unticked', async () => {
    await seedBooking(env, { n: 2 })
    const t = env.clock.now.toISOString()
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by) values
      ('PRE-D-1', ${idOf(2)}, 'espa_details', ${JSON.stringify({ buyer: { address: '99 Typed Street', postcode: '11111', city: 'Typedcity', state: null, country: null, citizenship: 'Syncitizen', race: 'Synrace' }, witness: { name: null, ic: null, mobile: null, email: null } })}::jsonb, ${t}, 'Nurul'),
      ('PRE-D-2', ${idOf(2)}, 'espa_tick', ${JSON.stringify({ key: 'buyer.city', ticked: false, by: 'person', documentId: null, requested: false, prev: null, prevDetailsId: null })}::jsonb, ${t}, 'Nurul')`
    env.clock.now = new Date(env.clock.now.getTime() + 5000)
    expect((await upload(icCopy(2))).status).toBe(201)
    const b = await latestBuyer(2)
    expect(b!).toMatchObject({
      address: '99 Typed Street',
      postcode: '11111',
      city: 'Typedcity',
      citizenship: 'Syncitizen',
      race: 'Synrace'
    })
    expect(b!.state).toBe('Selangor') // empty key: filled
    const keys = (await rows(2, 'espa_tick')).filter((r) => r.id !== 'PRE-D-2').map((r) => r.data.key)
    expect(keys).not.toContain('buyer.city')
    expect(keys).not.toContain('buyer.address')
    expect(keys).not.toContain('buyer.postcode')
  })

  test('refills a key that was requested (deleted) or not found, but only that', async () => {
    await seedBooking(env, { n: 3 })
    const t = env.clock.now.toISOString()
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by) values
      ('PRE-D-3', ${idOf(3)}, 'espa_details', ${JSON.stringify({ buyer: { address: null, postcode: '11111', city: null, state: null, country: null, citizenship: null, race: null }, witness: { name: null, ic: null, mobile: null, email: null } })}::jsonb, ${t}, 'Nurul'),
      ('PRE-D-4', ${idOf(3)}, 'espa_tick', ${JSON.stringify({ key: 'buyer.address', ticked: false, by: 'person', documentId: null, requested: true, prev: null, prevDetailsId: null })}::jsonb, ${t}, 'Nurul')`
    env.clock.now = new Date(env.clock.now.getTime() + 5000)
    await upload(icCopy(3))
    const b = await latestBuyer(3)
    expect(String(b!.address).toLowerCase()).toContain('lorong syntest 99')
    expect(b!.postcode).toBe('11111') // had a value with no tick (hand, legacy): kept
  })

  test('does nothing when Legal already approved the details (stands approved)', async () => {
    await seedBooking(env, { n: 4 })
    const t = env.clock.now.toISOString()
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by) values
      ('PRE-D-5', ${idOf(4)}, 'spa_draft_review', ${JSON.stringify({ verdict: 'approved' })}::jsonb, ${t}, 'Legal')`
    env.clock.now = new Date(env.clock.now.getTime() + 5000)
    expect((await upload(icCopy(4))).status).toBe(201)
    expect((await rows(4, 'espa_details')).length).toBe(0)
    expect((await rows(4, 'espa_tick')).length).toBe(0)
  })

  test('does nothing when the reading used AI (usedAi true) or the document is not an IC copy', async () => {
    await seedBooking(env, { n: 5 })
    await upload([
      'PAYSLIP',
      'Month: August 2026',
      icOf(5),
      nameOf(5),
      '12 LORONG SYNTEST 99',
      '40000 SHAH ALAM, SELANGOR'
    ])
    expect((await rows(5, 'espa_tick')).length).toBe(0)
    // an IC copy the script cannot place (no IC printed) goes to the AI backup in this harness: nothing is ticked
    await seedBooking(env, { n: 6 })
    env.ai.answer = { docType: { value: 'ic_copy', confidence: 'high' } }
    await upload(['MYKAD', '12 LORONG SYNTEST 99', '40000 SHAH ALAM, SELANGOR'])
    expect((await rows(6, 'espa_tick')).length).toBe(0)
  })

  test('does nothing when the IC matches no booking, or two bookings, or a booking this person may not open', async () => {
    await seedBooking(env, { n: 7 })
    await upload(icCopy(8)) // IC of nobody
    expect((await rows(7, 'espa_tick')).length).toBe(0)
    // farah owns no booking here: a copy uploaded by her for booking 7's buyer must not write to it
    const res = await env.upload(P.farah, 'ic.docx', makeDocx(icCopy(7)), MIME.docx)
    expect(res.status).toBe(201)
    expect((await rows(7, 'espa_tick')).length).toBe(0)
  })

  test('does nothing when two bookings share the IC on the copy (never guesses which one)', async () => {
    await seedBooking(env, { n: 11, ic: icOf(11) })
    await seedBooking(env, { n: 12, ic: icOf(11) })
    expect((await upload(icCopy(11))).status).toBe(201)
    expect((await rows(11, 'espa_tick')).length).toBe(0)
    expect((await rows(12, 'espa_tick')).length).toBe(0)
    expect((await rows(11, 'espa_details')).length + (await rows(12, 'espa_details')).length).toBe(0)
  })

  test('a refused fill (details stand approved) leaves the uploaded paper unlinked from the checklist', async () => {
    await seedBooking(env, { n: 13 })
    await env.sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by) values
      ('PRE-D-13', ${idOf(13)}, 'spa_draft_review', ${JSON.stringify({ verdict: 'approved' })}::jsonb, ${env.clock.now.toISOString()}, 'Legal')`
    env.clock.now = new Date(env.clock.now.getTime() + 5000)
    const res = await upload(icCopy(13))
    expect(res.status).toBe(201)
    const id = ((await res.json()) as { document: { id: string } }).document.id
    expect((await rows(13, 'espa_tick')).length).toBe(0)
    // nothing the fill wrote: no checklist row points at this paper
    const pointing =
      await env.sql`select 1 from flow_records where booking_id = ${idOf(13)} and data->>'documentId' = ${id}`
    expect(pointing.length).toBe(0)
  })

  test('an IC copy that is only a proposal (another IC is on the file) ticks nothing', async () => {
    await seedBooking(env, { n: 14 })
    // a second person's IC on the same file: decide keeps it a proposal for a person to confirm
    const res = await upload([...icCopy(14), icOf(88)])
    expect(res.status).toBe(201)
    expect(((await res.json()) as { result: { outcome: string } }).result.outcome).toBe('proposal')
    expect((await rows(14, 'espa_tick')).length).toBe(0)
    expect((await rows(14, 'espa_details')).length).toBe(0)
  })

  test('a text with no address ticks nothing and still stores the upload', async () => {
    await seedBooking(env, { n: 9 })
    const res = await upload(['MYKAD', icOf(9), nameOf(9), 'WARGANEGARA'])
    expect(res.status).toBe(201)
    expect((await rows(9, 'espa_tick')).length).toBe(0)
  })

  test('a failing fill never fails the upload and logs no buyer value', async () => {
    await seedBooking(env, { n: 10 })
    const spies = (['log', 'warn', 'error', 'info'] as const).map((m) => spyOn(console, m))
    try {
      // break the write: the booking row is gone from flow_records' point of view by locking out the kind
      await env.sql`alter table flow_records drop constraint if exists flow_records_kind_check`
      await env.sql`alter table flow_records add constraint flow_records_kind_check check (kind <> 'espa_tick' and kind <> 'espa_details')`
      const res = await upload(icCopy(10))
      expect(res.status).toBe(201)
      const seen = spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' '))).join('\n')
      for (const v of ['LORONG SYNTEST', '40000', 'SHAH ALAM', icOf(10), nameOf(10)])
        expect(seen.toLowerCase()).not.toContain(v.toLowerCase())
      expect((await rows(10, 'espa_details')).length).toBe(0) // one transaction: no half write
    } finally {
      spies.forEach((s) => s.mockRestore())
      await env.sql`alter table flow_records drop constraint if exists flow_records_kind_check`
      await env.sql`alter table flow_records add constraint flow_records_kind_check check (kind in ('bank_draft', 'offer', 'offer_decision', 'spa_draft_review', 'espa_details', 'buyer_ready', 'signer_signed', 'signer_unticked', 'option', 'option_confirmed', 'espa_tick'))`
    }
  })
})

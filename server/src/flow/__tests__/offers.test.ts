/** AC6: a dropped letter of offer makes one offer row linked to its document; an offer changes nothing confirmed. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  PAST_THE_DEADLINE,
  TERMS,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cardId,
  cleanup,
  confirmed,
  dropOffer,
  idOf,
  json,
  makeEnv,
  offers,
  reset,
  sayYes,
  seedBooking,
  send,
  tasksOf,
  icOf,
  nameOf,
  unitOf,
  wipeFlow,
  makeDocx,
  MIME,
  textFor,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow offers from a dropped letter', () => {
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

  test('one letter makes exactly one offer row, linked to its stored document', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    const up = await dropOffer(env, 1, 'Apex Bank')
    expect(up.status).toBe(201)
    const list = await offers(env, 1)
    expect(list).toHaveLength(1)
    const o = list[0]
    expect(o).toMatchObject({
      bank: 'Apex Bank',
      amountRm: 450000,
      ratePct: 4.1,
      monthlyRm: 2100.35,
      acceptBy: '2026-12-31',
      source: 'upload',
      nameUnit: 'match',
      aiRead: []
    })
    expect(o.documentId).toBe(up.document.id)
    const rows = await env.sql`select kind from flow_records where booking_id = ${idOf(1)} and kind = 'offer'`
    expect(rows).toHaveLength(1)
  })

  test('the same letter dropped twice still gives one offer row', async () => {
    await seedBooking(env, { n: 2, banks: ['Apex Bank'] })
    await dropOffer(env, 2, 'Apex Bank')
    await dropOffer(env, 2, 'Apex Bank')
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(2)} and kind = 'offer'`).toHaveLength(1)
  })

  test('fields the letter does not state are null, never a guess', async () => {
    await seedBooking(env, { n: 3, banks: ['Apex Bank'] })
    await dropOffer(env, 3, 'Apex Bank', [])
    const [o] = await offers(env, 3)
    expect(o).toMatchObject({ amountRm: null, ratePct: null, monthlyRm: null, acceptBy: null })
    expect(await cardId(env, P.nurul, 3)).toBe('offer_ready')
  })

  test('a letter with a different name is a mismatch, one with no name or unit is unverified', async () => {
    await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
    await dropOffer(env, 4, 'Apex Bank', TERMS, { name: 'Somebody Else Entirely' })
    expect((await offers(env, 4))[0].nameUnit).toBe('mismatch')
    await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
    const lines = ['Apex Bank Berhad', 'LETTER OF OFFER', `NRIC No.: ${icOf(5)}`, ...TERMS]
    await env.upload(P.nurul, 'bare.docx', makeDocx(lines), MIME.docx)
    const list = await offers(env, 5)
    if (list.length) expect(list[0].nameUnit).toBe('unverified')
  })

  test('an offer changes no confirmed event, no stage and no task', async () => {
    await seedBooking(env, { n: 6, banks: ['Apex Bank'] })
    const before = (await env.db.eventsForBooking(idOf(6))).filter((e) => e.status === 'confirmed').map((e) => e.id)
    const tasksBefore = (await tasksOf(env, 6)).length
    await dropOffer(env, 6, 'Apex Bank')
    const after = (await env.db.eventsForBooking(idOf(6))).filter((e) => e.status === 'confirmed').map((e) => e.id)
    expect(after).toEqual(before)
    expect(await confirmed(env, 6, 'loan_approved')).toHaveLength(0)
    expect((await tasksOf(env, 6)).length).toBe(tasksBefore)
    expect(['offer_ready', 'offer_unclear']).toContain(await cardId(env, P.nurul, 6))
  })

  test('a newer offer from the same bank replaces the older on the card, the old row stays', async () => {
    await seedBooking(env, { n: 7, banks: ['Apex Bank'] })
    await dropOffer(env, 7, 'Apex Bank', TERMS, { file: 'first.docx' })
    await dropOffer(env, 7, 'Apex Bank', ['Facility amount: RM 430,000', 'Accept by: 20 January 2027'], {
      file: 'second.docx'
    })
    const list = await offers(env, 7)
    expect(list).toHaveLength(1)
    expect(list[0].amountRm).toBe(430000)
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(7)} and kind = 'offer'`).toHaveLength(2)
  })

  test('editing an offer writes a new row from staff and clears the AI label of that field', async () => {
    const o = (await bookingWithOffers(env, 8, ['Apex Bank'], PAST_THE_DEADLINE))['Apex Bank']
    const res = await send(env, P.nurul, 'PUT', `${base(8)}/offers/${o.id}`, { ratePct: 4.25, monthlyRm: 2200 })
    expect(res.status).toBe(200)
    const edited = await json(res)
    expect(edited).toMatchObject({
      bank: 'Apex Bank',
      amountRm: 450000,
      ratePct: 4.25,
      monthlyRm: 2200,
      source: 'staff'
    })
    expect(edited.aiRead).not.toContain('ratePct')
    const list = await offers(env, 8)
    expect(list).toHaveLength(1)
    expect(list[0].ratePct).toBe(4.25)
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(8)} and kind = 'offer'`).toHaveLength(2)
    expect(await cardId(env, P.nurul, 8)).toBe('offer_ready')
  })

  test('typing in the missing amount lets the buyer say yes', async () => {
    await seedBooking(env, { n: 9, banks: ['Apex Bank'] })
    await dropOffer(env, 9, 'Apex Bank', [])
    const [o] = await offers(env, 9)
    expect((await sayYes(env, 9, o.id)).status).toBe(400)
    const edited = await send(env, P.nurul, 'PUT', `${base(9)}/offers/${o.id}`, { amountRm: 400000 })
    expect(edited.status).toBe(200)
    expect((await sayYes(env, 9, (await json(edited)).id)).status).toBe(200)
  })

  test('edit refuses nonsense and an offer of another booking', async () => {
    const a = (await bookingWithOffers(env, 10, ['Apex Bank']))['Apex Bank']
    await seedBooking(env, { n: 11, banks: ['Apex Bank'] })
    for (const body of [
      { amountRm: -5 },
      { amountRm: 0.001 },
      { amountRm: 6_000_000 },
      { ratePct: 25 },
      { acceptBy: 'soon' },
      { amountRm: 'a lot' }
    ]) {
      expect({ body, status: (await send(env, P.nurul, 'PUT', `${base(10)}/offers/${a.id}`, body)).status }).toEqual({
        body,
        status: 400
      })
    }
    const other = await send(env, P.nurul, 'PUT', `${base(11)}/offers/${a.id}`, { amountRm: 400000 })
    expect([400, 404]).toContain(other.status)
    expect((await offers(env, 10))[0].amountRm).toBe(450000)
  })

  test('an edit changes no confirmed event', async () => {
    const o = (await bookingWithOffers(env, 12, ['Apex Bank']))['Apex Bank']
    const before = (await env.db.eventsForBooking(idOf(12))).map((e) => `${e.id}:${e.status}`)
    await send(env, P.nurul, 'PUT', `${base(12)}/offers/${o.id}`, { amountRm: 400000 })
    expect((await env.db.eventsForBooking(idOf(12))).map((e) => `${e.id}:${e.status}`)).toEqual(before)
  })

  test('an empty edit is refused and writes no row', async () => {
    const o = (await bookingWithOffers(env, 13, ['Apex Bank']))['Apex Bank']
    for (const body of [{}, { somethingElse: true }]) {
      expect((await send(env, P.nurul, 'PUT', `${base(13)}/offers/${o.id}`, body)).status).toBe(400)
    }
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(13)} and kind = 'offer'`).toHaveLength(1)
    expect((await offers(env, 13))[0].amountRm).toBe(450000)
  })

  test('editing an offer a later edit already replaced is a stale 409 and changes nothing', async () => {
    const o = (await bookingWithOffers(env, 14, ['Apex Bank']))['Apex Bank']
    const edited = await send(env, P.nurul, 'PUT', `${base(14)}/offers/${o.id}`, { amountRm: 430000 })
    expect(edited.status).toBe(200)
    const stale = await send(env, P.nurul, 'PUT', `${base(14)}/offers/${o.id}`, { amountRm: 410000 })
    expect(stale.status).toBe(409)
    expect((await json(stale)).error).toBe('That offer was already changed. Refresh the page.')
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(14)} and kind = 'offer'`).toHaveLength(2)
    const list = await offers(env, 14)
    expect(list).toHaveLength(1)
    expect(list[0].amountRm).toBe(430000)
  })

  test('two edits of the same current offer at once land once, the other is a 409', async () => {
    const o = (await bookingWithOffers(env, 15, ['Apex Bank']))['Apex Bank']
    const [a, b] = await Promise.all([
      send(env, P.nurul, 'PUT', `${base(15)}/offers/${o.id}`, { amountRm: 430000 }),
      send(env, P.nurul, 'PUT', `${base(15)}/offers/${o.id}`, { ratePct: 4.5 })
    ])
    expect([a.status, b.status].sort()).toEqual([200, 409])
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(15)} and kind = 'offer'`).toHaveLength(2)
    expect(await offers(env, 15)).toHaveLength(1)
  })

  test('a duplicate letter the AI backup had to read links nothing and adds no offer row', async () => {
    await seedBooking(env, { n: 16, banks: ['Apex Bank'] })
    await dropOffer(env, 16, 'Apex Bank')
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(16)} and kind = 'offer'`).toHaveLength(1)
    env.aiCalls.length = 0
    env.ai.answer = { docType: 'letter_of_offer' }
    // No heading for the script reader to be sure of, so only the AI backup can call this a letter of offer.
    const lines = textFor('letter_of_offer', 16, { bank: 'Apex Bank' }).filter((l) => l !== 'LETTER OF OFFER')
    lines.push('Facility amount: RM 430,000', 'Accept by: 20 January 2027')
    const up = await env.upload(P.nurul, 'revised-ai.docx', makeDocx(lines), MIME.docx)
    env.ai.answer = { docType: null }
    const body = await json(up)
    expect(env.aiCalls).toHaveLength(1)
    expect(up.status).toBe(201)
    expect(body.result.outcome).toBe('no_match')
    const [doc] = await env.sql`select booking_id from documents where id = ${body.document.id}`
    expect(doc.booking_id).toBeNull()
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(16)} and kind = 'offer'`).toHaveLength(1)
    expect((await offers(env, 16))[0].amountRm).toBe(450000)
  })

  test('a letter that mentions another bank before its labelled bank makes no banked offer', async () => {
    await seedBooking(env, { n: 17, banks: ['Apex Bank', 'Nusantara Bank'] })
    const lines = [
      'Apex Bank Berhad',
      'LETTER OF OFFER',
      'Bank: Nusantara Bank',
      `Name: ${nameOf(17)}`,
      `NRIC No.: ${icOf(17)}`,
      `Unit: ${unitOf(17)}, B4TEST Project`,
      ...TERMS
    ]
    const up = await env.upload(P.nurul, 'mixed.docx', makeDocx(lines), MIME.docx)
    expect(up.status).toBe(201)
    const list = await offers(env, 17)
    expect(list).toHaveLength(1)
    expect(list[0].bank).toBe('')
    expect(list[0].amountRm).toBe(450000)
    expect(await cardId(env, P.nurul, 17)).toBe('offer_unclear')
  })

  test('editing the rate clears only the rate AI label of a seeded AI read offer', async () => {
    await bookingWithOffers(env, 19, ['Apex Bank'])
    await env.sql`update flow_records
      set data = jsonb_set(data, '{aiRead}', '["ratePct", "monthlyRm"]'::jsonb)
      where booking_id = ${idOf(19)} and kind = 'offer'`
    const [seeded] = await offers(env, 19)
    expect(seeded.aiRead).toEqual(['ratePct', 'monthlyRm'])
    const res = await send(env, P.nurul, 'PUT', `${base(19)}/offers/${seeded.id}`, { ratePct: 4.25 })
    expect(res.status).toBe(200)
    const edited = await json(res)
    expect(edited.ratePct).toBe(4.25)
    expect(edited.aiRead).toEqual(['monthlyRm'])
    expect(edited.monthlyRm).toBe(2100.35)
  })

  test('a failed offer row does not report success, and the same file then makes the offer', async () => {
    await seedBooking(env, { n: 18, banks: ['Apex Bank'] })
    const lines = [...textFor('letter_of_offer', 18, { bank: 'Apex Bank' }), ...TERMS]
    const bytes = makeDocx(lines)
    await env.sql`alter table flow_records rename to flow_records_hidden`
    let firstOutcome = ''
    try {
      const first = await env.upload(P.nurul, 'offer-18.docx', bytes, MIME.docx)
      firstOutcome = (await json(first)).result.outcome
    } finally {
      await env.sql`alter table flow_records_hidden rename to flow_records`
    }
    expect(firstOutcome).toBe('no_match')
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(18)} and kind = 'offer'`).toHaveLength(0)
    const retry = await env.upload(P.nurul, 'offer-18.docx', bytes, MIME.docx)
    expect(retry.status).toBe(201)
    expect((await json(retry)).result.outcome).toBe('proposal')
    const list = await offers(env, 18)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ bank: 'Apex Bank', amountRm: 450000 })
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(18)} and kind = 'offer'`).toHaveLength(1)
  })

  test('an offer whose letter was dismissed is off the card and its yes is refused', async () => {
    await seedBooking(env, { n: 20, banks: ['Apex Bank'] })
    const up = await dropOffer(env, 20, 'Apex Bank')
    const [o] = await offers(env, 20)
    expect(o.documentId).toBe(up.document.id)
    const review = await send(env, P.nurul, 'POST', `/api/events/${up.result.eventId}/review`, {
      decision: 'dismiss',
      reviewer: 'Nurul Aina'
    })
    expect(review.status).toBe(200)
    expect(await offers(env, 20)).toHaveLength(0)
    expect((await sayYes(env, 20, o.id)).status).toBe(409)
    expect(await confirmed(env, 20, 'loan_approved')).toHaveLength(0)
  })

  test('an offer whose letter was moved to another booking is off the card and its yes is refused', async () => {
    await seedBooking(env, { n: 21, banks: ['Apex Bank'] })
    await seedBooking(env, { n: 22 })
    await dropOffer(env, 21, 'Apex Bank')
    const [o] = await offers(env, 21)
    await env.sql`update documents set booking_id = ${idOf(22)} where id = ${o.documentId}`
    expect(await offers(env, 21)).toHaveLength(0)
    expect((await sayYes(env, 21, o.id)).status).toBe(409)
    expect(await confirmed(env, 21, 'loan_approved')).toHaveLength(0)
  })

  test('dismissing the newer letter leaves the older offer on the page, and a yes on it succeeds', async () => {
    await seedBooking(env, { n: 23, banks: ['Apex Bank'] })
    await dropOffer(env, 23, 'Apex Bank', TERMS, { file: 'older.docx' })
    await dropOffer(env, 23, 'Apex Bank', ['Facility amount: RM 430,000', 'Accept by: 20 January 2027'], {
      file: 'newer.docx'
    })
    const shown = await offers(env, 23)
    expect(shown).toHaveLength(1)
    expect(shown[0].amountRm).toBe(430000)
    // The newer letter is dismissed: its paper leaves the booking, as a dismissed proposal leaves it.
    await env.sql`update documents
      set booking_id = null, dismissed_at = '2026-09-18T12:00:00+08:00', unlinked_at = '2026-09-18T12:00:00+08:00'
      where id = ${shown[0].documentId}`
    const list = await offers(env, 23)
    expect(list).toHaveLength(1)
    expect(list[0].amountRm).toBe(450000)
    expect((await sayYes(env, 23, list[0].id)).status).toBe(200)
    expect(await confirmed(env, 23, 'loan_approved')).toHaveLength(1)
  })

  test('a refused attach keeps the offer row when the same letter ended up on the booking anyway', async () => {
    await seedBooking(env, { n: 25, banks: ['Apex Bank'] })
    // Another pipeline links the same file to the booking between this one's decision and its locked recording.
    env.hooks.beforeAttach = async () => {
      const [doc] = await env.sql`select id from documents order by uploaded_at desc limit 1`
      await env.sql`update documents set booking_id = ${idOf(25)} where id = ${doc.id}`
      await env.db.insertEvent({
        id: 'B4TEST-EV-25-OTHER',
        bookingId: idOf(25),
        applicationId: null,
        track: 'loan',
        kind: 'documents_received',
        occurredAt: '2026-09-18T10:00:00+08:00',
        recordedAt: '2026-09-18T10:00:00+08:00',
        reportedBy: 'Farah Izzati',
        verifiedBy: 'Farah Izzati',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
      await env.sql`update events set source_document_id = ${doc.id} where id = 'B4TEST-EV-25-OTHER'`
    }
    await dropOffer(env, 25, 'Apex Bank')
    env.hooks.beforeAttach = null
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(25)} and kind = 'offer'`).toHaveLength(1)
  })

  test('when the locked recheck refuses a letter, no offer row remains for it', async () => {
    const { applications } = await seedBooking(env, { n: 24, banks: ['Apex Bank'] })
    // A confirmed approval lands between the pipeline decision and the locked recording.
    env.hooks.beforeAttach = async () => {
      await env.db.insertEvent({
        id: 'B4TEST-EV-24-RACE',
        bookingId: idOf(24),
        applicationId: applications[0].id,
        track: 'loan',
        kind: 'loan_approved',
        occurredAt: '2026-09-18T10:00:00+08:00',
        recordedAt: '2026-09-18T10:00:00+08:00',
        reportedBy: 'Farah Izzati',
        verifiedBy: 'Farah Izzati',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
    }
    const up = await dropOffer(env, 24, 'Apex Bank')
    env.hooks.beforeAttach = null
    expect(up.status).toBe(201)
    expect(up.result.outcome).toBe('no_match')
    expect(await env.sql`select 1 from flow_records where booking_id = ${idOf(24)} and kind = 'offer'`).toHaveLength(0)
    expect(await offers(env, 24)).toHaveLength(0)
    const [doc] = await env.sql`select booking_id from documents where id = ${up.document.id}`
    expect(doc.booking_id).toBeNull()
  })
})

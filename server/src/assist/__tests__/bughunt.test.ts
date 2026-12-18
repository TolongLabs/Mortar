/**
 * Bug hunt round 1 (joined copy, 17 Dec 2026): three wrong answers found by hitting the new routes with odd input.
 * Each test fails today and states the answer it should give.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  base,
  cleanup,
  bookingWithOffers,
  idOf,
  json,
  makeEnv,
  offers,
  reset,
  seedBooking,
  send,
  tasksOf,
  wipeFlow,
  type Env
} from '../../flow/__tests__/flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('bug hunt: odd ids, finished cases, a second Keep', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
    env.ai.throws = true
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

  // BUG 1: a booking id with a NUL byte in it ends in a database error: 500 where every other unknown id is a plain 404.
  test.each([
    ['POST', 'update-assist', { note: 'no answer' }],
    ['POST', 'say', undefined],
    ['GET', 'whatsapp?kind=say', undefined]
  ] as const)('%s /api/bookings/<id with a NUL byte>/%s is a plain 404, not a 500', async (method, tail, body) => {
    const res = await send(env, P.manager, method, `/api/bookings/BK-0005%00/${tail}`, body)
    expect(res.status).toBe(404)
    expect(typeof (await json(res)).error).toBe('string')
  })

  // BUG 2: a signed or closed booking is offered a follow-up call ("Call X again on Tue 22 Dec").
  test.each([['spa_signed' as const], ['cancelled' as const]])(
    'a %s booking gets no follow-up from update-assist',
    async (stage) => {
      await seedBooking(env, { n: 1, stage })
      const res = await send(env, P.manager, 'POST', `/api/bookings/${idOf(1)}/update-assist`, {
        note: 'Called, no answer'
      })
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.followUp).toBeNull()
      expect(body.nextSentence).toBeNull()
    }
  )

  // BUG 3: Keep on a follow-up while an open task for the same step exists returns the OLD task (old date, old title)
  // with a 200, so the person believes the new date was set. A later Keep must not silently lose its date.
  test('a second Keep for the same step either sets its date or says it was not set', async () => {
    await seedBooking(env, { n: 2, banks: ['Apex Bank'] })
    const task = (title: string, dueOn: string) => ({
      bookingId: idOf(2),
      action: 'call_buyer',
      title,
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn,
      origin: 'staff'
    })
    const first = await send(env, P.nurul, 'POST', '/api/tasks', task('Call again', '2026-09-30'))
    expect(first.status).toBe(200)
    const second = await send(env, P.nurul, 'POST', '/api/tasks', task('Call again, sooner', '2026-09-23'))
    const open = (await tasksOf(env, 2)).filter((t) => t.status === 'open')
    if (second.status === 409) return // an honest refusal is fine
    expect(second.status).toBe(200)
    const body = await json(second)
    // The answer must describe a task that really has the date just asked for.
    expect(body.dueOn).toBe('2026-09-23')
    expect(open.map((t) => t.due_on)).toContain('2026-09-23')
  })

  // BUG 4 (round 2): a phone field with text or an extension after the number has its stray digits joined onto the
  // number, so the link dials a different number. "+60 00-000 6789 ext 5" became tel:+600000067895.
  test.each([
    ['+60 00-000 6789 ext 5'],
    ['+60 00-000 6789 x5'],
    ['+60 00-000 6789 (office) 2'],
    ['call +60 00-000 6789 after 5'],
    ['+60 00-000 6789\r\nSet-Cookie: x=1']
  ])('a phone with extra text (%j) is refused, not dialled as a different number', async (phone) => {
    await seedBooking(env, { n: 3, banks: ['Apex Bank'] })
    await env.sql`update bookings set buyer = buyer || jsonb_build_object('phone', ${phone}::text) where id = ${idOf(3)}`
    for (const path of [`/api/bookings/${idOf(3)}/call`, `/api/bookings/${idOf(3)}/whatsapp?kind=say`]) {
      const res = await send(env, P.manager, 'GET', path)
      expect({ path, status: res.status, location: res.headers.get('location') }).toEqual({
        path,
        status: 400,
        location: null
      })
    }
  })

  // Kept as a guard (it passes): ten Keeps at once with mixed dates leave one open task with the earliest date.
  test('ten Keeps at once with mixed dates leave one open task with the earliest date', async () => {
    await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
    const dates = [
      '2026-10-09',
      '2026-09-28',
      '2026-10-02',
      '2026-09-24',
      '2026-11-01',
      '2026-09-26',
      '2026-10-31',
      '2026-10-15',
      '2026-09-29',
      '2026-10-04'
    ]
    const answers = await Promise.all(
      dates.map((dueOn, i) =>
        send(env, P.nurul, 'POST', '/api/tasks', {
          bookingId: idOf(4),
          action: 'call_buyer',
          title: `Call again ${i}`,
          ownerRole: 'sales_admin',
          ownerName: 'Nurul Aina',
          dueOn,
          origin: 'staff'
        })
      )
    )
    for (const a of answers) expect(a.status).toBe(200)
    const open = (await tasksOf(env, 4)).filter((t) => t.status === 'open')
    expect(open.map((t) => t.due_on)).toEqual(['2026-09-24'])
  })

  // BUG 5 (round 3): a phone of only zeros, or "+0 ..." (a plus with a local zero), is dialled.
  test.each([['000000000000'], ['+0 00 000 6789'], ['+00 00 000 6789'], ['0000000000']])(
    'the phone %j is refused',
    async (phone) => {
      await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
      await env.sql`update bookings set buyer = buyer || jsonb_build_object('phone', ${phone}::text) where id = ${idOf(5)}`
      for (const path of [`/api/bookings/${idOf(5)}/call`, `/api/bookings/${idOf(5)}/whatsapp?kind=say`]) {
        const res = await send(env, P.manager, 'GET', path)
        expect({ path, status: res.status, location: res.headers.get('location') }).toEqual({
          path,
          status: 400,
          location: null
        })
      }
    }
  )

  // BUG 6 (round 3): a booking whose stored phone is not text (missing, null, a number, a list) gives a 500.
  test.each([
    ['missing', `buyer - 'phone'`],
    ['null', `buyer || '{"phone":null}'::jsonb`],
    ['a number', `buyer || '{"phone":60000006789}'::jsonb`],
    ['a list', `buyer || '{"phone":["+60000006789"]}'::jsonb`]
  ])('a stored phone that is %s is a 400, not a 500', async (_name, expr) => {
    await seedBooking(env, { n: 6, banks: ['Apex Bank'] })
    await env.sql.unsafe(`update bookings set buyer = ${expr} where id = '${idOf(6)}'`)
    for (const path of [
      `/api/bookings/${idOf(6)}/call`,
      `/api/bookings/${idOf(6)}/whatsapp?kind=say`,
      `/api/bookings/${idOf(6)}/whatsapp?kind=papers&lang=en`
    ]) {
      const res = await send(env, P.manager, 'GET', path)
      expect({ path, status: res.status }).toEqual({ path, status: 400 })
      expect(res.headers.get('location')).toBeNull()
    }
  })
})

describe.skipIf(!TEST_DATABASE_URL)('bug hunt round 4: reviewer claims', () => {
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
    env.clock.now = new Date('2026-09-18T04:00:00Z') // Friday 18 Sep 2026
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })

  // Claim 3: an offer that has already ended hides the other bank's offer that ends in two days.
  test('an ended offer of one bank does not hide the offer of another bank that ends soon', async () => {
    await bookingWithOffers(env, 50, ['Apex Bank', 'Nusantara Bank'])
    const dates = { 'Apex Bank': '2026-09-10', 'Nusantara Bank': '2026-09-20' } as const
    for (const o of await offers(env, 50)) {
      const edit = await send(env, P.nurul, 'PUT', `${base(50)}/offers/${o.id}`, {
        acceptBy: dates[o.bank as keyof typeof dates]
      })
      expect(edit.status).toBe(200)
    }
    const body = await json(await send(env, P.nurul, 'POST', `/api/bookings/${idOf(50)}/say`))
    expect(body.say).toContain('Nusantara Bank')
    expect(body.say).not.toContain('Apex Bank')
  })
  // Claim 13: a half-written placeholder is not turned back, so the model's bracket text would reach staff or the buyer.
  test.each([['[NAME]'], ['[NAME_1'], ['[name_1]'], ['[NAME_ONE]']])(
    'a model line holding the broken placeholder %s is dropped for the rule line',
    async (broken) => {
      await seedBooking(env, { n: 51, banks: ['Apex Bank'] })
      env.ai.answer = { say: `Hi ${broken}, please send us your papers today.` }
      const said = await json(await send(env, P.nurul, 'POST', `/api/bookings/${idOf(51)}/say`))
      expect(said.source).toBe('rules')
      expect(said.say).not.toMatch(/\[/)
      env.ai.answer = { rewrite: `Called ${broken}, no answer.`, followUpKind: 'none', days: 1 }
      const note = await json(
        await send(env, P.nurul, 'POST', `/api/bookings/${idOf(51)}/update-assist`, { note: 'Called, no answer' })
      )
      expect(note.source).toBe('rules')
      expect(note.rewrite).toBeNull()
    }
  )
})

describe.skipIf(!TEST_DATABASE_URL)('rules for update-assist and the WhatsApp language (round 4 pins)', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
    env.ai.throws = true // the AI is off: the rules answer
  })
  afterAll(async () => {
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
    env.clock.now = new Date('2026-12-17T04:00:00Z') // Thursday 17 Dec 2026
  })
  const assist = async (n: number, note: string, banks: string[] = []) => {
    await seedBooking(env, { n, banks })
    const res = await send(env, P.nurul, 'POST', `/api/bookings/${idOf(n)}/update-assist`, { note })
    expect(res.status).toBe(200)
    return json(res)
  }

  test.each([
    [
      'a buyer who wants to think and will revert',
      'spoke to buyer, he want think first, will revert next wk',
      'call_buyer',
      '2026-12-24'
    ],
    ['a named day', 'will revert on Monday', 'call_buyer', '2026-12-21'],
    ['no answer', 'Called, no answer', 'call_buyer', '2026-12-22'],
    ['no answer in Malay', 'tak angkat', 'call_buyer', '2026-12-22'],
    ['a paper promised later', 'buyer will send payslip later', 'request_document', '2026-12-22'],
    ['the bank will revert', 'bank will revert, waiting', 'chase_banker', '2026-12-24'],
    ['a plain wait', 'waiting', 'wait', '2026-12-24']
  ])('%s: %s -> %s on %s', async (_name, note, action, dueOn) => {
    const body = await assist(1, note, ['Apex Bank'])
    expect(body.source).toBe('rules')
    expect(body.followUp).toMatchObject({ action, dueOn })
  })

  test('a buyer who wants to think is not sent to chase the bank, and the reason says so', async () => {
    const body = await assist(2, 'spoke to buyer, he want think first, will revert next wk', ['Apex Bank'])
    expect(body.followUp.action).not.toBe('chase_banker')
    expect(body.followUp.reason).toMatch(/think/i)
  })

  test('a plain "waiting" on a case with a bank application is a wait, not a chase of the bank', async () => {
    const body = await assist(3, 'waiting', ['Apex Bank'])
    expect(body.followUp.action).toBe('wait')
  })

  test.each([
    [[], 4],
    [['Apex Bank'], 5]
  ] as const)('a note the rules cannot read gives no follow-up and no sentence, with banks %j', async (banks, n) => {
    const body = await assist(n, 'met the buyer for coffee', [...banks])
    expect(body).toMatchObject({ followUp: null, nextSentence: null, rewrite: null, source: 'rules' })
  })

  test('the next sentence has no "Next:" prefix and names the day', async () => {
    const body = await assist(6, 'Called, no answer')
    expect(body.nextSentence).toMatch(/^Call .+ again on Tue 22 Dec\.$/)
  })

  // Round 4 hunt on the joined copy: notes the rules did not read.
  test.each([
    ['Buyer akan revert hari Isnin', '2026-12-21'],
    ['Buyer akan revert hari Jumaat', '2026-12-18'],
    ['Buyer akan revert hari Selasa', '2026-12-22'],
    ['Buyer akan revert hari Rabu', '2026-12-23']
  ])('a Malay weekday names the day: %s -> %s', async (note, dueOn) => {
    const body = await assist(10, note, ['Apex Bank'])
    expect(body.followUp).toMatchObject({ action: 'call_buyer', dueOn })
  })

  test.each([['bank still processing the loan'], ['Bank masih proses pinjaman']])(
    'a bank still processing is a chase of the bank: %s',
    async (note) => {
      const body = await assist(11, note, ['Apex Bank'])
      expect(body.followUp).toMatchObject({ action: 'chase_banker' })
    }
  )

  test.each([
    ['will revert on Saturday', '2026-12-21'],
    ['will revert on Sunday', '2026-12-21'],
    ['Buyer akan revert hari Sabtu', '2026-12-21']
  ])('a named weekend day moves to the next working day: %s', async (note, dueOn) => {
    const body = await assist(12, note, ['Apex Bank'])
    expect(body.followUp).toMatchObject({ dueOn })
  })

  test('a negated revert does not count as a buyer who will come back', async () => {
    const body = await assist(13, 'buyer did not say he will revert', ['Apex Bank'])
    expect(body.followUp?.reason ?? '').not.toMatch(/thinking it over/i)
  })

  test.each([
    ['打电话没人接', 'Called, no answer'],
    ['客户下周会交文件', 'buyer will send the payslips next week'],
    ['银行还在处理贷款', 'bank still processing the loan'],
    ['客户说星期五回复', 'will revert on Friday']
  ])('a Chinese note gets the answer of its English twin: %s', async (zh, en) => {
    const twin = await assist(14, en, ['Apex Bank'])
    const body = await assist(15, zh, ['Apex Bank'])
    expect(twin.followUp).not.toBeNull()
    expect(body.followUp).toMatchObject({ action: twin.followUp.action, dueOn: twin.followUp.dueOn })
  })

  describe('WhatsApp language', () => {
    const get = (n: number, tail: string) => send(env, P.nurul, 'GET', `/api/bookings/${idOf(n)}/whatsapp?${tail}`)
    beforeEach(async () => {
      await seedBooking(env, { n: 7, banks: ['Apex Bank'] })
    })

    test('say refuses a language other than en or ms', async () => {
      expect((await get(7, 'kind=say&lang=zh')).status).toBe(400)
    })

    test.each([['lang=en'], ['lang=ms'], ['']])('say accepts "%s"', async (lang) => {
      const res = await get(7, `kind=say${lang ? `&${lang}` : ''}`)
      expect(res.status).toBeLessThan(400)
      expect(res.headers.get('location')).not.toBeNull()
    })

    test.each([['papers'], ['followup']])('%s still needs lang en or ms', async (kind) => {
      expect((await get(7, `kind=${kind}`)).status).toBe(400)
      expect((await get(7, `kind=${kind}&lang=zh`)).status).toBe(400)
    })
  })
})

describe.skipIf(!TEST_DATABASE_URL)('final review pins: the call page, snooze, partial names, the AI reason', () => {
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
    env.clock.now = new Date('2026-09-18T04:00:00Z') // Friday 18 Sep 2026
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })
  const outbound = () => env.aiCalls.map((c) => decodeURIComponent(c.body)).join('\n')
  const rename = (n: number, name: string) =>
    env.sql`update bookings set buyer = buyer || jsonb_build_object('name', ${name}::text) where id = ${idOf(n)}`
  const assist = (n: number, note: string) =>
    send(env, P.nurul, 'POST', `/api/bookings/${idOf(n)}/update-assist`, { note })

  test('the call page for an unknown id does not echo markup', async () => {
    const id = '%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E'
    const res = await env.call(P.nurul, `/api/bookings/${id}/call`, { headers: { accept: 'text/html' } })
    expect(res.status).toBe(404)
    const page = await res.text()
    expect(page).not.toContain('<img')
    expect(page).not.toContain('onerror=alert')
  })

  test('a Snoozed task for a step that already has an open task due today moves the due day forward', async () => {
    await seedBooking(env, { n: 60, banks: ['Apex Bank'] })
    const task = (title: string, dueOn: string) => ({
      bookingId: idOf(60),
      action: 'call_buyer',
      title,
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn,
      origin: 'staff'
    })
    expect((await send(env, P.nurul, 'POST', '/api/tasks', task('Call again', '2026-09-18'))).status).toBeLessThan(300)
    const snooze = await send(env, P.nurul, 'POST', '/api/tasks', task('Snoozed: buyer is away', '2026-09-25'))
    expect(snooze.status).toBeLessThan(300)
    const open = (await tasksOf(env, 60)).filter((t) => t.status === 'open')
    expect(open).toHaveLength(1)
    expect(open[0]!.due_on).toBe('2026-09-25')
  })

  test.each([
    ['Tan Wei Ming', 'Tan', 'Tan called back and will send the payslip'],
    ['Encik Ahmad bin Ali', 'Ahmad', 'Ahmad did not answer the call'],
    ['Encik Ahmad bin Ali', 'Ahmad bin Ali', 'Ahmad bin Ali will send papers']
  ])('update-assist masks a part of the name: buyer %s, note word %s', async (name, word, note) => {
    await seedBooking(env, { n: 61, banks: ['Apex Bank'] })
    await rename(61, name)
    env.ai.answer = { rewrite: 'Called [NAME_1].', followUpKind: 'call_buyer', days: 3 }
    expect((await assist(61, note)).status).toBe(200)
    expect(env.aiCalls.length).toBeGreaterThan(0)
    expect(outbound()).not.toMatch(new RegExp(`\\b${word}\\b`))
  })

  test('a follow-up call that the model proposes does not say the call was not answered', async () => {
    await seedBooking(env, { n: 62, banks: ['Apex Bank'] })
    env.ai.answer = { rewrite: 'Spoke to the buyer, who wants time to decide.', followUpKind: 'call_buyer', days: 3 }
    const body = await json(await assist(62, 'Spoke to buyer, wants time to decide until Friday'))
    expect(body.source).toBe('ai')
    expect(body.followUp.action).toBe('call_buyer')
    expect(body.followUp.reason).not.toMatch(/not answered/i)
  })
  test.each([['<script>alert(1)</script>'], [`a"b'c&d`], ['x onerror=alert(1)']])(
    'the call page for the unknown id %j holds none of the id',
    async (id) => {
      const res = await env.call(P.nurul, `/api/bookings/${encodeURIComponent(id)}/call`, {
        headers: { accept: 'text/html' }
      })
      expect(res.status).toBe(404)
      const page = await res.text()
      for (const part of [id, encodeURIComponent(id), 'alert', 'onerror']) expect(page).not.toContain(part)
      expect(page).toContain('This booking could not be found.')
    }
  )

  test('the call page for a phone that cannot be used holds no part of the phone', async () => {
    await seedBooking(env, { n: 63, banks: ['Apex Bank'] })
    await env.sql`update bookings set buyer = buyer || jsonb_build_object('phone', ${'call me xyz 7788'}::text) where id = ${idOf(63)}`
    const res = await env.call(P.nurul, `/api/bookings/${idOf(63)}/call`, { headers: { accept: 'text/html' } })
    expect(res.status).toBe(400)
    const page = await res.text()
    for (const part of ['xyz', '7788', 'call me']) expect(page).not.toContain(part)
  })

  describe('snooze and the earlier day', () => {
    const task = (n: number, title: string, dueOn: string) => ({
      bookingId: idOf(n),
      action: 'call_buyer',
      title,
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn,
      origin: 'staff'
    })
    const post = (n: number, title: string, dueOn: string) =>
      send(env, P.nurul, 'POST', '/api/tasks', task(n, title, dueOn))
    const open = async (n: number) => (await tasksOf(env, n)).filter((t) => t.status === 'open')

    test('a snooze moves the open task to the chosen day, sets its title and returns it', async () => {
      await seedBooking(env, { n: 64, banks: ['Apex Bank'] })
      await post(64, 'Call again', '2026-09-18')
      const res = await post(64, 'Snoozed: buyer is away', '2026-09-25')
      expect(res.status).toBeLessThan(300)
      const body = await json(res)
      expect(body.dueOn ?? body.task?.dueOn).toBe('2026-09-25')
      expect(body.title ?? body.task?.title).toBe('Snoozed: buyer is away')
      const rows = await open(64)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ due_on: '2026-09-25', title: 'Snoozed: buyer is away' })
    })

    test('a second snooze from a task that came back moves it again', async () => {
      await seedBooking(env, { n: 65, banks: ['Apex Bank'] })
      await post(65, 'Snoozed: first', '2026-09-18')
      await post(65, 'Snoozed: second', '2026-10-02')
      expect(await open(65)).toMatchObject([{ due_on: '2026-10-02', title: 'Snoozed: second' }])
    })

    test('a later day from a request that is not a snooze leaves the open task as it is, an earlier day moves it', async () => {
      await seedBooking(env, { n: 66, banks: ['Apex Bank'] })
      await post(66, 'Call again', '2026-09-22')
      await post(66, 'Call later', '2026-09-30')
      expect(await open(66)).toMatchObject([{ due_on: '2026-09-22', title: 'Call again' }])
      await post(66, 'Call sooner', '2026-09-21')
      expect(await open(66)).toMatchObject([{ due_on: '2026-09-21', title: 'Call sooner' }])
    })

    test('two snoozes at once leave one open task', async () => {
      await seedBooking(env, { n: 67, banks: ['Apex Bank'] })
      await post(67, 'Call again', '2026-09-18')
      const both = await Promise.all([post(67, 'Snoozed: one', '2026-09-24'), post(67, 'Snoozed: two', '2026-09-28')])
      for (const r of both) expect(r.status).toBeLessThan(300)
      expect(await open(67)).toHaveLength(1)
    })
  })

  describe('update-assist hides every word of the name', () => {
    const note = 'Tan called back, Wei Ming wants to wait'
    test.each([
      ['Tan Wei Ming', ['Tan', 'Wei', 'Ming']],
      ['Dr Tan Wei Ming bin Ali', ['Tan', 'Wei', 'Ming', 'Ali']]
    ])('buyer %s', async (name, words) => {
      await seedBooking(env, { n: 68, banks: ['Apex Bank'] })
      await env.sql`update bookings set buyer = buyer || jsonb_build_object('name', ${name}::text) where id = ${idOf(68)}`
      env.ai.answer = { rewrite: 'x', followUpKind: 'none', days: 1 }
      await send(env, P.nurul, 'POST', `/api/bookings/${idOf(68)}/update-assist`, { note })
      expect(env.aiCalls.length).toBeGreaterThan(0)
      const sent = outbound()
      for (const word of words) expect(sent, `must not send ${word}`).not.toMatch(new RegExp(`\\b${word}\\b`))
      // The model echoes the masked note back: the restored rewrite shows the real words again.
      const masked = (() => {
        const all = [...sent.matchAll(/<note>([\s\S]*?)<\/note>/g)]
        return all[all.length - 1]?.[1]?.trim()
      })()
      expect(masked).toBeTruthy()
      env.ai.answer = { rewrite: masked, followUpKind: 'none', days: 1 }
      const body = await json(await send(env, P.nurul, 'POST', `/api/bookings/${idOf(68)}/update-assist`, { note }))
      for (const part of ['Tan', 'Wei Ming', 'called back', 'wants to wait']) expect(body.rewrite).toContain(part)
      expect(body.rewrite).not.toMatch(/\[[A-Z]+_\d+\]/)
    })
  })

  test('the reason of a call the model proposes is neutral, the rules keep the no-answer reason', async () => {
    await seedBooking(env, { n: 69, banks: ['Apex Bank'] })
    env.ai.answer = { rewrite: 'Spoke to the buyer.', followUpKind: 'call_buyer', days: 3 }
    const ai = await json(await assist(69, 'Spoke to buyer, wants time to decide'))
    expect(ai.followUp.reason).not.toMatch(/not answered|no answer|unanswered/i)
    expect(ai.followUp.reason).toMatch(/follow/i)
    env.ai.throws = true
    const rules = await json(await assist(69, 'Called, no answer'))
    expect(rules.source).toBe('rules')
    expect(rules.followUp.reason).toBe('The call was not answered, so try again.')
  })
})

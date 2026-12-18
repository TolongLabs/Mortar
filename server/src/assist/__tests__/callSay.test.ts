/**
 * #651: GET /api/bookings/:id/call (a tel: link) and GET /api/bookings/:id/whatsapp?kind=say (the case's own say line).
 * Real database and routes. The link is built on the server; nothing in it comes from the client, and the phone is never logged.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { nextAction, summarizeCases } from '@mortar/core'
import {
  P,
  TEST_DATABASE_URL,
  cleanup,
  filePapers,
  icOf,
  idOf,
  json,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  wipeFlow,
  type Env
} from '../../flow/__tests__/flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('call and WhatsApp say links', () => {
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

  const get = async (profile: string | null, path: string, headers: Record<string, string> = {}) => {
    if (profile === null) return (await env.app.fetch(new Request(`http://test${path}`, { headers })))!
    const login = await env.app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
    )
    const cookie = login?.headers.get('set-cookie')?.split(';')[0] ?? ''
    return (await env.app.fetch(new Request(`http://test${path}`, { headers: { cookie, ...headers } })))!
  }
  const phoneOf = async (n: number, phone: string) => {
    await env.sql`update bookings set buyer = buyer || jsonb_build_object('phone', ${phone}::text) where id = ${idOf(n)}`
  }
  const call = (n: number, profile: string | null = P.nurul, headers?: Record<string, string>) =>
    get(profile, `/api/bookings/${idOf(n)}/call`, headers)
  const say = (n: number, profile: string | null = P.nurul, extra = '') =>
    get(profile, `/api/bookings/${idOf(n)}/whatsapp?kind=say${extra}`)

  describe('call', () => {
    test('redirects to a tel: link with the buyer number, and the page is not kept or passed on', async () => {
      await seedBooking(env, { n: 1 })
      await phoneOf(1, '+60 00-000 6789')
      const res = await call(1)
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toBe('tel:+60000006789')
      expect(res.headers.get('cache-control')).toMatch(/no-store/)
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    })

    test.each([
      ['+60 00-000 6789', 'tel:+60000006789'],
      ['0060000006789', 'tel:+60000006789'],
      ['60000006789', 'tel:+60000006789'],
      ['03-0000 5678', 'tel:+60300005678']
    ])('reads the number %p as %p', async (phone, location) => {
      await seedBooking(env, { n: 2 })
      await phoneOf(2, phone)
      expect((await call(2)).headers.get('location')).toBe(location)
    })

    test.each([[''], ['12'], ['call me'], ['+60 12'], ['1'.repeat(20)]])(
      'an unusable number (%p) is a plain 400 with no number in it',
      async (phone) => {
        await seedBooking(env, { n: 3 })
        await phoneOf(3, phone)
        const res = await call(3)
        expect(res.status).toBe(400)
        expect(res.headers.get('location')).toBeNull()
        expect(JSON.stringify(await json(res))).not.toContain(phone || 'x-never')
      }
    )

    test('opened as a page, a refusal is a short page with no phone number', async () => {
      await seedBooking(env, { n: 4 })
      await phoneOf(4, 'n/a')
      const res = await call(4, P.nurul, { accept: 'text/html' })
      expect(res.status).toBe(400)
      expect(res.headers.get('content-type')).toMatch(/text\/html/)
      const html = await res.text()
      expect(html).toContain('<p>')
      expect(html).not.toMatch(/n\/a|\+60|000000-00/)
    })

    test('another desk gets 404 and the number is never in the answer; an unknown booking is 404; no session is 401', async () => {
      await seedBooking(env, { n: 5 })
      const other = await call(5, P.farah)
      expect(other.status).toBe(404)
      expect(other.headers.get('location')).toBeNull()
      expect(await other.text()).not.toMatch(/\+60|00-000|60000/)
      expect((await get(P.manager, '/api/bookings/B4TEST-9999/call')).status).toBe(404)
      expect((await call(5, null)).status).toBe(401)
    })

    test('the manager may call any buyer', async () => {
      await seedBooking(env, { n: 6 })
      expect((await call(6, P.manager)).status).toBe(302)
    })

    test('the phone is never logged, whether the call works or not', async () => {
      const seen: string[] = []
      const spies = (['log', 'info', 'warn', 'error'] as const).map((k) =>
        spyOn(console, k).mockImplementation((...a: unknown[]) => void seen.push(a.map(String).join(' ')))
      )
      try {
        await seedBooking(env, { n: 7 })
        await phoneOf(7, '+60 00-000 6789')
        await call(7)
        await call(7, P.farah)
        await phoneOf(7, 'bad')
        await call(7)
      } finally {
        for (const s of spies) s.mockRestore()
      }
      expect(seen.join('\n')).not.toMatch(/60000006789|00-000 6789/)
    })

    test('a call changes nothing in the case', async () => {
      await seedBooking(env, { n: 8 })
      const count = async () =>
        JSON.stringify(
          await Promise.all(
            ['events', 'tasks', 'messages', 'flow_records'].map(
              async (t) => (await env.sql.unsafe(`select count(*)::int as n from ${t}`))[0].n
            )
          )
        )
      const before = await count()
      await call(8)
      expect(await count()).toBe(before)
    })
  })

  describe('whatsapp kind=say', () => {
    /** The line the rules would say for this booking, worked out in the test from the same data. */
    const expectedLine = async (n: number) => {
      const data = await env.db.caseData()
      const summary = summarizeCases(data, '2026-09-18').find((s) => s.bookingId === idOf(n))!
      const booking = data.bookings.find((b) => b.id === idOf(n))!
      return nextAction(summary, booking, '2026-09-18').say
    }
    const textOf = (location: string) => decodeURIComponent(new URL(location).searchParams.get('text') ?? '')

    test('redirects to WhatsApp with exactly the case say line and nothing else in the text', async () => {
      await seedBooking(env, { n: 10, banks: ['Apex Bank'] })
      await phoneOf(10, '+60 00-000 6789')
      const res = await say(10)
      expect(res.status).toBe(302)
      const location = res.headers.get('location')!
      expect(location.startsWith('https://wa.me/60000006789?text=')).toBe(true)
      const want = await expectedLine(10)
      expect(want).toBeTruthy()
      expect(textOf(location)).toBe(want!)
      expect(textOf(location)).toContain(nameOf(10).split(' ')[0])
      expect(res.headers.get('cache-control')).toMatch(/no-store/)
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
    })

    test('holds no IC and no other buyer data', async () => {
      await seedBooking(env, { n: 11, banks: ['Apex Bank'] })
      await seedBooking(env, { n: 12, banks: ['Apex Bank'] })
      await phoneOf(12, '+60 00-000 8877')
      const location = (await say(11)).headers.get('location')!
      const all = `${location}\n${textOf(location)}`
      for (const secret of [icOf(11), nameOf(12), 'Number12', icOf(12), '60000008877', '00-000 8877'])
        expect(all, `must not hold ${secret}`).not.toContain(secret)
      expect(all).not.toMatch(/\d{9,}.*text=.*\d{9,}/) // only the one number, in the path
    })

    test('nothing the client sends reaches the text (text, to, lang, say)', async () => {
      await seedBooking(env, { n: 13, banks: ['Apex Bank'] })
      const plain = textOf((await say(13)).headers.get('location')!)
      const sneaky = await say(13, P.nurul, '&text=EVIL%20LINK&to=buyer&say=PAY%20NOW&lang=ms&message=hello')
      expect(sneaky.status).toBe(302)
      expect(textOf(sneaky.headers.get('location')!)).toBe(plain)
      expect(sneaky.headers.get('location')).not.toMatch(/EVIL|PAY/)
    })

    test('works without a language, while the older kinds still need one', async () => {
      await seedBooking(env, { n: 14, banks: ['Apex Bank'] })
      expect((await say(14)).status).toBe(302)
      expect((await get(P.nurul, `/api/bookings/${idOf(14)}/whatsapp?kind=papers`)).status).toBe(400)
      expect((await get(P.nurul, `/api/bookings/${idOf(14)}/whatsapp?kind=nonsense&lang=en`)).status).toBe(400)
    })

    test('a case with nothing to say to the buyer is a plain 400', async () => {
      await seedBooking(env, { n: 15, stage: 'spa_signed' })
      await phoneOf(15, '+60 00-000 6789')
      const res = await say(15, P.manager)
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
      expect(typeof (await json(res)).error).toBe('string')
    })

    test('a case whose say line is for the banker is not sent to the buyer', async () => {
      await seedBooking(env, { n: 16, banks: ['Apex Bank'] })
      await filePapers(env, 16, [
        'payslip',
        'epf_statement',
        'bank_statement',
        'ic_copy',
        'employment_letter',
        'tax_form'
      ])
      env.clock.now = new Date('2026-12-17T04:00:00Z') // the bank has had the case for weeks: the next move is the banker
      const data = await env.db.caseData()
      const summary = summarizeCases(data, '2026-12-17').find((s) => s.bookingId === idOf(16))!
      const line = nextAction(
        summary,
        data.bookings.find((b) => b.id === idOf(16))!,
        '2026-12-17'
      )
      expect(line.whyKind).toBe('bank_silent')
      const res = await get(P.nurul, `/api/bookings/${idOf(16)}/whatsapp?kind=say`)
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })

    test('an unusable phone is a plain 400 and the text is not leaked', async () => {
      await seedBooking(env, { n: 17, banks: ['Apex Bank'] })
      await phoneOf(17, 'n/a')
      const res = await say(17)
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
      expect(JSON.stringify(await json(res))).not.toContain(nameOf(17).split(' ')[0])
    })

    test('another desk gets 404, an unknown booking 404, no session 401', async () => {
      await seedBooking(env, { n: 18 })
      const other = await say(18, P.farah)
      expect(other.status).toBe(404)
      expect(other.headers.get('location')).toBeNull()
      expect((await get(P.manager, '/api/bookings/B4TEST-9999/whatsapp?kind=say')).status).toBe(404)
      expect((await say(18, null)).status).toBe(401)
    })

    test('the phone is never logged', async () => {
      const seen: string[] = []
      const spies = (['log', 'info', 'warn', 'error'] as const).map((k) =>
        spyOn(console, k).mockImplementation((...a: unknown[]) => void seen.push(a.map(String).join(' ')))
      )
      try {
        await seedBooking(env, { n: 19, banks: ['Apex Bank'] })
        await phoneOf(19, '+60 00-000 6789')
        await say(19)
        await say(19, P.farah)
      } finally {
        for (const s of spies) s.mockRestore()
      }
      expect(seen.join('\n')).not.toMatch(/60000006789|00-000 6789/)
    })
  })
})

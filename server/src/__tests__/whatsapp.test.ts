/**
 * T8: GET /api/bookings/:id/whatsapp (AC8). Real app, real test database, every request through `serveWith`
 * so the security headers are applied as in production. Made-up data only: phones look like `+60 00-000 47NN`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { REFERENCE_DATE, followUpRecipient, summarizeCases, type Snapshot } from '@mortar/core'
import { serveWith } from '../app'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  type Env
} from '../documents/__tests__/harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('GET /api/bookings/:id/whatsapp', () => {
  let env: Env
  let serve: (req: Request) => Promise<Response>
  const cookies = new Map<string, string>()

  beforeAll(async () => {
    env = await makeEnv()
    serve = serveWith(env.app, async () => new Response('not found', { status: 404 }))
  })
  afterAll(async () => {
    if (env) await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
  })

  async function cookieFor(profile: string) {
    let cookie = cookies.get(profile)
    if (!cookie) {
      const r = await serve(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
      )
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profile, cookie)
    }
    return cookie
  }
  async function get(profile: string | null, path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    if (profile) headers.set('cookie', await cookieFor(profile))
    return serve(new Request(`http://test${path}`, { ...init, headers }))
  }
  const wa = (n: number, query = 'kind=papers&lang=en') => `/api/bookings/${idOf(n)}/whatsapp?${query}`

  async function setPhone(n: number, phone: string) {
    await env.sql`update bookings set buyer = buyer || jsonb_build_object('phone', ${phone}::text) where id = ${idOf(n)}`
  }
  type Kind = 'documents_requested' | 'documents_received' | 'buyer_hesitant' | 'loan_approved'
  async function record(
    n: number,
    kind: Kind,
    extra: { app?: string | null; document?: 'bank_statement' | null } = {}
  ) {
    await env.db.insertEvent({
      id: `B4TEST-EV-${n}-${kind}-${Math.random().toString(36).slice(2, 8)}`,
      bookingId: idOf(n),
      applicationId: extra.app ?? null,
      track: 'loan',
      kind,
      occurredAt: '2026-09-06T10:00:00+08:00',
      recordedAt: '2026-09-06T10:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: extra.document ?? null,
      note: null
    })
  }
  /** A booking with one bank that asked for a Bank Statement: the buyer owes papers. */
  async function papersBooking(n: number) {
    const { applications } = await seedBooking(env, { n, banks: ['Apex Bank'] })
    await record(n, 'documents_requested', { app: applications[0]!.id, document: 'bank_statement' })
  }
  /** Who the follow-up for booking n is for, read from the same rules the route uses. */
  async function recipientOf(n: number) {
    const data = await env.db.caseData()
    const id = idOf(n)
    const booking = data.bookings.find((b) => b.id === id)!
    const applications = data.applications.filter((a) => a.bookingId === id)
    const [summary] = summarizeCases(
      { ...data, bookings: [booking], applications, events: data.events.filter((e) => e.bookingId === id), tasks: [] },
      REFERENCE_DATE
    )
    return followUpRecipient({ booking, summary: summary!, applications })?.to ?? null
  }
  const digitsOf = (location: string) => new URL(location).pathname.slice(1)
  const textOf = (location: string) => new URL(location).searchParams.get('text') ?? ''

  describe('who may ask', () => {
    test('no session answers 401, with no Location', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status, 'the owner is redirected').toBe(302)
      const res = await get(null, wa(1))
      expect(res.status).toBe(401)
      expect(res.headers.get('location')).toBeNull()
    })

    test("another desk's booking answers 404, with no Location", async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status, 'the owner is redirected').toBe(302)
      const res = await get(P.farah, wa(1))
      expect(res.status).toBe(404)
      expect(res.headers.get('location')).toBeNull()
    })

    test('an unknown booking answers 404', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status, 'the owner is redirected').toBe(302)
      const res = await get(P.nurul, '/api/bookings/B4TEST-NOPE/whatsapp?kind=papers&lang=en')
      expect(res.status).toBe(404)
    })

    test('only GET: a POST never redirects', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status, 'the owner is redirected').toBe(302)
      const res = await get(P.nurul, wa(1), { method: 'POST', body: '{}' })
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.headers.get('location')).toBeNull()
    })
  })

  describe('the redirect', () => {
    test('papers: 302 to https://wa.me/<digits>?text=, in English and in Malay', async () => {
      await papersBooking(1)
      const en = await get(P.nurul, wa(1, 'kind=papers&lang=en'))
      expect(en.status).toBe(302)
      const enLocation = en.headers.get('location')!
      expect(enLocation).toMatch(/^https:\/\/wa\.me\/\d{9,15}\?text=[^&#\s]+$/)
      expect(digitsOf(enLocation)).toBe('60000004701')
      expect(textOf(enLocation)).toContain('Hi Testbuyer')
      expect(textOf(enLocation)).toContain('Bank Statement')

      const ms = await get(P.nurul, wa(1, 'kind=papers&lang=ms'))
      expect(ms.status).toBe(302)
      expect(textOf(ms.headers.get('location')!)).toContain('Hai Testbuyer')
      expect(textOf(ms.headers.get('location')!)).toContain('penyata bank')
    })

    test('followup to the buyer: 302 with the follow-up text', async () => {
      await seedBooking(env, { n: 2 })
      await record(2, 'buyer_hesitant')
      expect(await recipientOf(2)).toBe('buyer')
      const res = await get(P.nurul, wa(2, 'kind=followup&lang=en'))
      expect(res.status).toBe(302)
      expect(textOf(res.headers.get('location')!)).toContain('your concern')
    })

    test('the message text is built by the server: no request value but kind and lang reaches the URL', async () => {
      await papersBooking(1)
      const res = await get(
        P.nurul,
        wa(1, 'kind=papers&lang=en&text=EVILTEXT&phone=999999999999&to=EVILHOST&url=https://evil.example')
      )
      expect(res.status).toBe(302)
      const location = res.headers.get('location')!
      expect(location).not.toMatch(/EVIL|evil|999999/)
      expect(new URL(location).origin).toBe('https://wa.me')
      expect([...new URL(location).searchParams.keys()]).toEqual(['text'])
    })

    test('the response body carries no phone and no message', async () => {
      await papersBooking(1)
      const res = await get(P.nurul, wa(1))
      const body = await res.text()
      expect(body).not.toMatch(/4701|Testbuyer|Bank Statement/)
    })

    test('records nothing: the booking has the same events before and after', async () => {
      await papersBooking(1)
      const before = (await env.db.eventsForBooking(idOf(1))).length
      await get(P.nurul, wa(1))
      await get(P.nurul, wa(1, 'kind=papers&lang=ms'))
      expect((await env.db.eventsForBooking(idOf(1))).length).toBe(before)
    })
  })

  describe('headers through serveWith', () => {
    test('the redirect keeps cache-control private, no-store and referrer-policy no-referrer', async () => {
      await papersBooking(1)
      const res = await get(P.nurul, wa(1))
      expect(res.status).toBe(302)
      expect(res.headers.get('cache-control')).toBe('private, no-store')
      expect(res.headers.get('referrer-policy')).toBe('no-referrer')
      expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000')
      expect(res.headers.get('x-content-type-options')).toBe('nosniff')
      expect(res.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    })

    test('the refusals carry the default referrer policy, not the redirect one', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status, 'the owner is redirected').toBe(302)
      const res = await get(null, wa(1))
      expect(res.status).toBe(401)
      expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    })

    test('other routes keep the default referrer policy', async () => {
      const res = await get(P.nurul, '/api/health')
      expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    })
  })

  describe('the phone number', () => {
    test.each([
      ['+60 12-345 6789', '60123456789'],
      ['012-345 6789', '60123456789'],
      ['60123456789', '60123456789'],
      ['+60 (12) 345.6789', '60123456789'],
      ['+0060 12-345 6789', '60123456789'], // 00 is the international prefix: never 6006...
      ['0060 12-345 6789', '60123456789'],
      ['0060123456789', '60123456789'], // the 00 rule
      ['0123456789', '60123456789'], // the 0 rule: only one of the two applies
      ['01234567', '601234567'], // a leading zero becomes 60: nine digits, allowed
      ['123456789', '123456789'], // nine digits is the shortest allowed
      ['123456789012345', '123456789012345'] // fifteen is the longest
    ])('%j goes to wa.me/%s', async (phone, digits) => {
      await papersBooking(1)
      await setPhone(1, phone)
      const res = await get(P.nurul, wa(1))
      expect(res.status).toBe(302)
      expect(digitsOf(res.headers.get('location')!)).toBe(digits)
    })

    test.each([
      ['eight digits', '12345678'],
      ['sixteen digits', '1234567890123456'],
      ['no digits', 'not a phone'],
      ['empty', ''],
      ['a zero and fourteen digits becomes sixteen', '012345678901234']
    ])('%s is a 400 and never a redirect', async (_name, phone) => {
      await papersBooking(1)
      await setPhone(1, phone)
      const res = await get(P.nurul, wa(1))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
      const body = await res.text()
      for (const part of [phone, phone.replace(/\D/g, '')].filter((p) => p.length >= 4))
        expect(body).not.toContain(part)
    })

    test('a phone with path or query characters in it is refused: a 400, no redirect, no part of the phone in the answer', async () => {
      await papersBooking(1)
      const phone = '+60 12/../evil?x=1#345 6789'
      await setPhone(1, phone)
      const res = await get(P.nurul, wa(1))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
      const body = await res.text()
      expect(body).not.toContain(phone)
      expect(body).not.toContain(phone.replace(/\D/g, ''))
      expect(body).not.toMatch(/evil|x=1/)
    })
  })

  describe('400 answers', () => {
    test.each([
      ['an unknown kind', 'kind=sms&lang=en'],
      ['a missing kind', 'lang=en'],
      ['an unknown language', 'kind=papers&lang=fr'],
      ['a missing language', 'kind=papers'],
      ['an empty query', ''],
      ['a language in capitals', 'kind=papers&lang=EN']
    ])('%s', async (_name, query) => {
      await papersBooking(1)
      const res = await get(P.nurul, wa(1, query))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })

    test('papers with nothing missing (SPA signed) is a 400', async () => {
      await seedBooking(env, { n: 3, stage: 'spa_signed' })
      const res = await get(P.nurul, wa(3))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })

    test('papers with every paper on file is a 400', async () => {
      await seedBooking(env, { n: 3 })
      for (const document of [
        'payslip',
        'epf_statement',
        'bank_statement',
        'ic_copy',
        'employment_letter',
        'tax_form'
      ]) {
        await env.db.insertEvent({
          id: `B4TEST-EV-3-got-${document}`,
          bookingId: idOf(3),
          applicationId: null,
          track: 'loan',
          kind: 'documents_received',
          occurredAt: '2026-09-04T10:00:00+08:00',
          recordedAt: '2026-09-04T10:00:00+08:00',
          reportedBy: 'Nurul Aina',
          verifiedBy: 'Nurul Aina',
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: document as 'payslip',
          note: null
        })
      }
      const res = await get(P.nurul, wa(3))
      expect(res.status).toBe(400)
    })

    test('followup with no draft (cancelled booking) is a 400', async () => {
      await seedBooking(env, { n: 3, stage: 'cancelled' })
      const res = await get(P.nurul, wa(3, 'kind=followup&lang=en'))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })

    test('followup that belongs to a banker is a 400', async () => {
      // One bank, submitted 5 Sep and never decided: the follow-up is to the banker.
      await seedBooking(env, { n: 4, banks: ['Apex Bank'] })
      expect(await recipientOf(4), 'the rules address the banker').toBe('banker')
      const res = await get(P.nurul, wa(4, 'kind=followup&lang=en'))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })

    test('followup that belongs to the solicitor is a 400', async () => {
      // A bank approved and no SPA date was set: the follow-up is to the solicitor.
      const { applications } = await seedBooking(env, { n: 5, banks: ['Apex Bank'] })
      await record(5, 'loan_approved', { app: applications[0]!.id })
      expect(await recipientOf(5), 'the rules address the solicitor').toBe('solicitor')
      const res = await get(P.nurul, wa(5, 'kind=followup&lang=en'))
      expect(res.status).toBe(400)
      expect(res.headers.get('location')).toBeNull()
    })
  })

  describe('refusals come before parameter checks', () => {
    test('no session with bad parameters is still 401', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status).toBe(302)
      for (const query of ['kind=sms&lang=fr', '', 'lang=en']) {
        expect((await get(null, wa(1, query))).status, query).toBe(401)
      }
    })

    test("another desk's booking with bad parameters is still 404", async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status).toBe(302)
      for (const query of ['kind=sms&lang=fr', '', 'lang=en']) {
        expect((await get(P.farah, wa(1, query))).status, query).toBe(404)
      }
    })
  })

  describe('a browser that opens the link gets a page, not raw JSON', () => {
    const html = { accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' }

    async function expectPlainPage(res: Response, status: number) {
      expect(res.status).toBe(status)
      expect(res.headers.get('content-type') ?? '').toMatch(/text\/html/)
      expect(res.headers.get('location')).toBeNull()
      const body = await res.text()
      const shown = body.replace(/<[^>]*>/g, ' ').trim()
      expect(shown.length).toBeGreaterThan(20)
      // What the person reads is a sentence: no JSON, no error field, wherever it sits in the page.
      expect(shown).not.toMatch(/[{}\[\]"]|\berror\b/i)
      // Not one digit: no part of any phone number, whatever number the booking holds.
      expect(shown).not.toMatch(/\d/)
      // No phone digits (of the seeded or any number), no message text, no raw error shape.
      expect(body).not.toMatch(/\d{6,}/)
      expect(body).not.toMatch(/4701|60 00-000|Testbuyer|Bank Statement|penyata|wa\.me/)
      expect(body).not.toMatch(/^\s*[{\[]/)
      expect(body).not.toMatch(/\bat .*\.ts:\d+/)
    }

    test('a link with a trailing slash still answers an HTML page', async () => {
      await papersBooking(1)
      const path = `/api/bookings/${idOf(1)}/whatsapp/?kind=papers&lang=en`
      expect((await get(P.nurul, path)).status, 'the route answers this path').toBe(302)
      await expectPlainPage(await get(null, path, { headers: html }), 401)
    })

    test('a short phone answers an HTML page in plain words', async () => {
      await papersBooking(1)
      await setPhone(1, '+60 12-345')
      await expectPlainPage(await get(P.nurul, wa(1), { headers: html }), 400)
    })

    test('no session answers an HTML page', async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status).toBe(302)
      await expectPlainPage(await get(null, wa(1), { headers: html }), 401)
    })

    test("another desk's booking answers an HTML page", async () => {
      await papersBooking(1)
      expect((await get(P.nurul, wa(1))).status).toBe(302)
      await expectPlainPage(await get(P.farah, wa(1), { headers: html }), 404)
    })

    test('a bad parameter answers an HTML page', async () => {
      await papersBooking(1)
      await expectPlainPage(await get(P.nurul, wa(1, 'kind=sms&lang=en'), { headers: html }), 400)
    })

    test('the same refusals stay JSON for a client that does not ask for HTML', async () => {
      await papersBooking(1)
      await setPhone(1, '+60 12-345')
      for (const accept of [undefined, 'application/json']) {
        const headers = accept ? { accept } : undefined
        const res = await get(P.nurul, wa(1), { headers })
        expect(res.status).toBe(400)
        expect(res.headers.get('content-type') ?? '').toMatch(/application\/json/)
        const text = await res.text()
        expect(() => JSON.parse(text)).not.toThrow()
      }
    })

    test('a 302 is still a redirect for a browser', async () => {
      await papersBooking(1)
      const res = await get(P.nurul, wa(1), { headers: html })
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toMatch(/^https:\/\/wa\.me\/\d{9,15}\?text=/)
    })
  })

  describe('privacy', () => {
    test('the snapshot still masks the phone and the IC', async () => {
      await papersBooking(1)
      const res = await get(P.nurul, '/api/snapshot')
      expect(res.status).toBe(200)
      const raw = await res.text()
      const booking = (JSON.parse(raw) as Snapshot).bookings.find((b) => b.id === idOf(1))!
      expect(booking.buyer.phone).toBe('+•• ••-••• 4701')
      expect(booking.buyer.ic).toBe('••••••-••-4701')
      expect(raw).not.toContain('60 00-000')
      expect(raw).not.toContain('000000-00-47')
    })

    test('nothing logs the Location, the phone or the message', async () => {
      await papersBooking(1)
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
        spyOn(console, m).mockImplementation(() => {})
      )
      try {
        expect((await get(P.nurul, wa(1))).status).toBe(302)
        await get(P.nurul, wa(1, 'kind=papers&lang=fr'))
        await get(P.farah, wa(1))
        const printed = spies
          .flatMap((s) => s.mock.calls.flat())
          .map(String)
          .join('\n')
        expect(printed).not.toMatch(/wa\.me|4701|not a phone|Testbuyer|Bank Statement/i)
      } finally {
        for (const s of spies) s.mockRestore()
      }
    })
  })
})

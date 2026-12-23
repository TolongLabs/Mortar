/**
 * B4: masking before any text leaves the server (AC-B7). Unit tests of
 * `maskForAi`, then the real request body that reaches the (fake) model.
 * Contract: `maskForAi(text, known)` -> `{ masked, placeholders }`, where `known` is
 * every sensitive string the server holds (buyer names, ICs, phones of ALL bookings).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { askDocumentAi } from '../ai'
import { maskForAi } from '../mask'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  type Env
} from './harness'

setDefaultTimeout(60_000)

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Original values and the spellings a careless mask would miss. */
const SECRETS = {
  ics: ['000000-00-4701', '000000004701', '000000 00 4701', '000000-00-4702'],
  phones: ['+60 00-000 4701', '+6000-000 4701', '000-000 4701', '0000004701', '+60 00 000 4701'],
  names: ['Testbuyer Number1 Syn', 'TESTBUYER NUMBER1 SYN', 'Number1', 'Testbuyer'],
  addresses: ['No. 12, Jalan Synthetic 3/4, Taman Contoh, 50000 Kuala Lumpur', 'Lot 7 Lorong Rekaan 2'],
  amounts: ['RM 495,000.00', 'RM495000', '6,000.00', '550000', 'MYR 12,500', '2,300.50']
}

const DOCUMENT = `
LETTER OF OFFER
Apex Bank Berhad
Name: Testbuyer Number1 Syn
Nama: TESTBUYER NUMBER1 SYN
NRIC No.: 000000-00-4701 (spouse 000000 00 4702, bare 000000004701)
Phone: +60 00-000 4701 / 000-000 4701 / 0000004701
Address: No. 12, Jalan Synthetic 3/4, Taman Contoh, 50000 Kuala Lumpur
Alamat surat: Lot 7 Lorong Rekaan 2

Facility RM 495,000.00 (RM495000), instalment 2,300.50, income 6,000.00, price 550000, deposit MYR 12,500
Dear Number1, we are pleased to offer you a loan for unit T-01-01.
`

describe('maskForAi (AC-B7)', () => {
  const KNOWN = [
    { kind: 'name' as const, value: 'Testbuyer Number1 Syn' },
    { kind: 'name' as const, value: 'Testbuyer' },
    { kind: 'name' as const, value: 'Number1' },
    { kind: 'ic' as const, value: '000000-00-4701' },
    { kind: 'phone' as const, value: '+60 00-000 4701' }
  ]
  const run = (text = DOCUMENT) => maskForAi(text, KNOWN)

  test('no original IC, phone, name, address or amount survives, in any spelling', () => {
    const { masked } = run()
    const flat = squash(masked)
    for (const group of Object.values(SECRETS)) {
      for (const value of group) {
        const s = squash(value)
        // A 4-digit tail alone is not a secret; whole values and long fragments are.
        if (s.length >= 5) expect(flat, `leaked ${value}`).not.toContain(s)
        expect(masked.toLowerCase(), `leaked ${value}`).not.toContain(value.toLowerCase())
      }
    }
  })

  test('first names, surnames and parts of a known name are masked wherever they appear', () => {
    const { masked } = run('Reference to Testbuyer in the body, and number1 again; TESTBUYER NUMBER1 SYN signs below.')
    expect(masked.toLowerCase()).not.toContain('testbuyer')
    expect(masked.toLowerCase()).not.toContain('number1')
  })

  test('placeholders are typed and stable: the same value gets the same token, different values different tokens', () => {
    const { masked } = maskForAi('IC 000000-00-4701 and again 000000004701 and spouse 000000-00-4702')
    const tokens = masked.match(/\[[A-Z_]+_?\d+\]/g) ?? []
    expect(tokens.length).toBe(3)
    expect(tokens[0]).toBe(tokens[1])
    expect(tokens[2]).not.toBe(tokens[0])
    expect(tokens[0]).toMatch(/IC/)
  })

  test('only tokens that are still in the masked text appear in the placeholder map', () => {
    const { masked, placeholders } = run('Just one IC 000000-00-4701 here')
    for (const token of Object.keys(placeholders)) expect(masked).toContain(token)
  })

  test('OCR-damaged IC numbers are masked too (letter O for 0, I or l for 1)', () => {
    const { masked } = maskForAi('IC 00000O-00-47OI and 000000-OO-47Ol and 0000O0 00 4701 done')
    expect(masked).not.toMatch(/47\s?0[1IlO]|47O[1Il]/i)
    expect((masked.match(/\[IC_\d+\]/g) ?? []).length).toBeGreaterThanOrEqual(1)
  })

  test.each([
    ['email', 'Email: ali.synthetic@example.test', 'ali.synthetic@example.test', 'EMAIL'],
    ['bank account', 'Account No: 1234-5678-9012', '123456789012', 'ACCOUNT'],
    ['loan reference', 'Our Ref: LN/2026/0000417', '0000417', 'REF'],
    ['a long digit run that is not a date or unit', 'Member 78901234', '78901234', 'REF']
  ])('%s is replaced by a placeholder', (_n, text, secret, kind) => {
    const { masked } = maskForAi(text)
    expect(masked.replace(/[^a-z0-9]/gi, '').toLowerCase()).not.toContain(
      secret.replace(/[^a-z0-9]/gi, '').toLowerCase()
    )
    expect(masked).toMatch(new RegExp(`\\[(${kind}|ACCOUNT|REF)_\\d+\\]`))
  })

  test('title words and relations: Encik / Puan / Mr / bin / binti names are masked', () => {
    const { masked } = maskForAi('Encik Zulkifli Aminuddin bin Hashim and Puan Rohani binti Zakaria, Mr Lim Kah Mun')
    for (const part of ['Zulkifli', 'Aminuddin', 'Hashim', 'Rohani', 'Zakaria', 'Kah Mun'])
      expect(masked).not.toContain(part)
  })

  test('an unlabelled name in the middle of a sentence is masked (nothing in the text marks it as a name)', () => {
    const { masked } = maskForAi('Please send the signed copy to Syazwani Kamarudin Ibrahim before Friday, thank you.')
    for (const part of ['Syazwani', 'Kamarudin', 'Ibrahim']) expect(masked).not.toContain(part)
    expect(masked).toMatch(/\[NAME_\d+\]/)
    expect(masked).toContain('Please send the signed copy to')
  })

  test('document vocabulary in capitals is not mistaken for a name', () => {
    const { masked } = maskForAi(
      'SALE AND PURCHASE AGREEMENT\nLetter Of Offer\nApex Bank Berhad\nSigned By The Purchaser'
    )
    expect(masked).toContain('SALE AND PURCHASE AGREEMENT')
    expect(masked).toContain('Letter Of Offer')
  })

  test('a date and a unit number are NOT masked (the reader needs them)', () => {
    const { masked } = maskForAi('Date: 15 March 2026. Unit A-12-03. Letter dated 2026-03-15.')
    expect(masked).toContain('15 March 2026')
    expect(masked).toContain('A-12-03')
  })

  test('typed placeholders exist for every class', () => {
    const { masked } = run()
    for (const kind of ['IC', 'PHONE', 'NAME', 'ADDR', 'AMOUNT']) expect(masked).toContain(`[${kind}`)
  })

  test('what the model needs to tell the type stays readable', () => {
    const { masked } = run()
    expect(masked).toContain('LETTER OF OFFER')
    expect(masked).toMatch(/\bBank\b/i)
  })

  test('the placeholder map holds the originals only in memory for the caller, never inside the masked text', () => {
    const { masked, placeholders } = run()
    expect(Object.keys(placeholders).length).toBeGreaterThan(0)
    for (const original of Object.values(placeholders)) expect(masked).not.toContain(original)
  })

  test.each([
    ['empty', ''],
    ['no secrets at all', 'PAYSLIP\nMonth August'],
    ['only whitespace', '   \n  ']
  ])('%s is returned without crashing and unchanged in meaning', (_n, text) => {
    expect(maskForAi(text).masked.trim()).toBe(text.trim())
  })

  test('an IC glued to letters or punctuation is still masked', () => {
    const { masked } = maskForAi('IC:000000-00-4701,name')
    expect(masked).not.toContain('4701')
  })

  test('a very long text is cut before it is sent (fail-safe for names that follow no label)', () => {
    const { masked } = maskForAi('LETTER OF OFFER\n' + 'Some Unknown Person walks in. '.repeat(5000))
    expect(masked.length).toBeLessThanOrEqual(4000)
  })
})

describe('maskForAi single name words (#212)', () => {
  test('two known names with no Latin letter keep their own placeholder', () => {
    const known = ['陈大文', '李小明'].map((value) => ({ kind: 'name' as const, value }))
    const { masked, placeholders } = maskForAi('陈大文, 李小明', known)
    expect(masked).toBe('[NAME_1], [NAME_2]')
    expect(placeholders).toEqual({ '[NAME_1]': '陈大文', '[NAME_2]': '李小明' })
    expect(maskForAi('我是陈大文先生', known).masked).toBe('我是[NAME_1]先生')
  })

  test('masks a one-word mention of a known buyer name in Title Case and ALL CAPS', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Aminah binti Rahman' }]
    const { masked } = maskForAi('Dear Rahman, please confirm. ATTN: RAHMAN.', known)
    expect(masked).not.toMatch(/\brahman\b/i)
    expect(masked).toMatch(/\[NAME_\d+\]/)
    expect(masked).toContain('Dear ')
    expect(masked).toContain('please confirm.')
  })

  test('masks two-letter name words in Title Case and ALL CAPS, and leaves single-letter initials', () => {
    const known = [{ kind: 'name' as const, value: 'Sample K Li' }]
    const { masked } = maskForAi('Dear Li, please see K and LI regarding the unit.', known)
    expect(masked).not.toMatch(/\bLi\b/)
    expect(masked).not.toMatch(/\bLI\b/)
    expect(masked).toContain('please see K and')
  })

  test('masks whole words only and does not cut into longer words', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Tan Li' }]
    const text = 'List of Standard Tank items and LISTING.'
    expect(maskForAi(text, known).masked).toBe(text)
  })

  test('masks a name word that is also a common English word when capitalised, keeping lowercase', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Hope Long' }]
    const { masked } = maskForAi('Dear Hope, we hope for a long reply. ATTN: LONG.', known)
    expect(masked).not.toMatch(/\bHope\b/)
    expect(masked).not.toMatch(/\bLONG\b/)
    expect(masked).toContain('we hope for a long reply.')
  })

  test('never masks name connectors alone in any case', () => {
    const known = [
      { kind: 'name' as const, value: 'Sample bin Rahman' },
      { kind: 'name' as const, value: 'Sample binti Aziz' },
      { kind: 'name' as const, value: 'Sample a/l Muthu' },
      { kind: 'name' as const, value: 'Sample a/p Devi' },
      { kind: 'name' as const, value: 'Sample bte Karim' },
      { kind: 'name' as const, value: 'Sample bt Karim' },
      { kind: 'name' as const, value: 'Sample s/o Kumar' },
      { kind: 'name' as const, value: 'Sample d/o Kumar' }
    ]
    const text = 'Recycle Bin, BINTI, A/L, a/l, A/P, a/p, Bte, BT, S/O, D/O.'
    expect(maskForAi(text, known).masked).toBe(text)
  })

  test('never masks document vocabulary words alone in any case', () => {
    const known = [{ kind: 'name' as const, value: 'Sample May Bank' }]
    const text = 'Date: 15 May 2026. DATED IN MAY. Bank Officer at BANK.'
    expect(maskForAi(text, known).masked).toBe(text)
  })

  test('leaves text unchanged when no known name appears', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Zulkifli' }]
    const text = 'PAYSLIP\nMonth August\nDear Customer, please sign.'
    expect(maskForAi(text, known).masked).toBe(text)
  })

  test('masks whole capitalised name runs containing common words when no known names are given', () => {
    const cases: Array<[string, string[]]> = [
      ['Letter to Zhang Bin', ['Zhang', 'Bin']],
      ['Raj Tank', ['Raj', 'Tank']],
      ['Lee In Soo', ['Lee', 'In', 'Soo']],
      ['Customer Service Officer Ali Hassan', ['Ali', 'Hassan']]
    ]
    for (const [text, parts] of cases) {
      const { masked } = maskForAi(text)
      for (const part of parts) expect(masked).not.toContain(part)
      expect(masked).toMatch(/\[NAME_\d+\]/)
    }
    expect(maskForAi('Lee In Soo').masked).toMatch(/^\[NAME_\d+\]$/)
  })

  test('leaves plain phrases with no name readable', () => {
    for (const text of ['Standard Tank', 'Recycle Bin', 'Bank Officer', 'Dear Customer', 'DATED IN MAY']) {
      expect(maskForAi(text).masked).toBe(text)
    }
  })

  test('masks known-name lone words in mixed case', () => {
    const obrien = maskForAi("Mr O'Brien called. O'Brien said hi", [{ kind: 'name', value: "Pat O'Brien" }])
    expect(obrien.masked).not.toContain("O'Brien")
    expect(obrien.masked).toMatch(/\[NAME_\d+\]/)

    const mcdonald = maskForAi('McDonald waved', [{ kind: 'name', value: 'Ann McDonald' }])
    expect(mcdonald.masked).not.toContain('McDonald')
    expect(mcdonald.masked).toMatch(/\[NAME_\d+\]/)
  })

  test('masks a case-insensitive pair of a known name as one token', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Ali Hassan' }]
    const { masked } = maskForAi('Ali hassan', known)
    expect(masked).not.toMatch(/hassan/i)
    expect(masked).toMatch(/^\[NAME_\d+\]$/)
  })

  test('masks an email containing a known name word as one EMAIL token', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Rahman' }]
    const { masked } = maskForAi('alias.Rahman@example.test', known)
    expect(masked).toBe('[EMAIL_1]')
    expect(masked).not.toMatch(/rahman/i)
  })

  test('masks a COMMON word that is a known name word in a salutation, and leaves other COMMON words', () => {
    const known = [{ kind: 'name' as const, value: 'Sample Raj Tank' }]
    const { masked } = maskForAi('Dear Tank, please confirm.', known)
    expect(masked).not.toContain('Tank')
    expect(masked).toMatch(/\[NAME_\d+\]/)
    expect(maskForAi('Dear Customer, please confirm.', known).masked).toBe('Dear Customer, please confirm.')
  })
})

describe.skipIf(!TEST_DATABASE_URL)('the request that really leaves the server', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.aiCalls.length = 0
    env.ai.answer = { docType: null }
    env.ai.status = 200
    env.ai.throws = false
  })

  const vagueLines = [
    'Kindly find the attached for your attention.',
    `Name: ${nameOf(1)}`,
    `NRIC No.: ${icOf(1)}`,
    'Phone: +60 00-000 4701',
    'Address: No. 12, Jalan Synthetic 3/4, Taman Contoh, 50000 Kuala Lumpur',
    `Also mentioned without a label: ${nameOf(1)} and another buyer with ${icOf(2)}.`,
    'Amount payable RM 495,000.00 and RM 6,000.00 monthly.'
  ]

  test('the outgoing AI payload contains none of the original values (any spelling), the file name or the booking', async () => {
    await seedBooking(env, { n: 1 })
    await seedBooking(env, { n: 2, salesOwner: 'Farah Izzati' }) // another buyer the uploader may not even see
    const fileName = `${nameOf(1).replace(/ /g, '_')}_payslip.docx`
    const res = await env.upload(P.nurul, fileName, makeDocx(vagueLines), MIME.docx)
    expect(res.status).toBe(201)
    expect(env.aiCalls.length).toBe(1)

    const { url, body } = env.aiCalls[0]!
    const wire = `${url}\n${body}`
    const flat = squash(decodeURIComponent(wire))
    const forbidden = [
      nameOf(1),
      'Testbuyer',
      icOf(1),
      icOf(2),
      '+60 00-000 4701',
      '000-000 4701',
      'Jalan Synthetic',
      'Taman Contoh',
      '50000',
      'RM 495,000.00',
      '495,000',
      '6,000.00',
      fileName,
      idOf(1),
      'B4TEST'
    ]
    for (const value of forbidden) {
      expect(wire.toLowerCase(), `leaked ${value}`).not.toContain(value.toLowerCase())
      const s = squash(value)
      if (s.length >= 5) expect(flat, `leaked (squashed) ${value}`).not.toContain(s)
    }
    expect(body).toMatch(/\[IC_?\d+\]/)
    // Not a binary or image upload either.
    expect(body).not.toMatch(/inlineData|"data":\s*"[A-Za-z0-9+/=]{200,}/)
  })

  test('the model gets the document wording it needs to decide the type', async () => {
    await seedBooking(env, { n: 1 })
    await env.upload(
      P.nurul,
      'x.docx',
      makeDocx(['Kindly find attached', 'for your attention regarding the booking', `NRIC ${icOf(1)}`]),
      MIME.docx
    )
    expect(env.aiCalls[0]!.body).toContain('Kindly find attached')
  })

  test('with no API key, the model is never called and the upload still works', async () => {
    // A second app wired without a key.
    const { createApp } = await import('../../app')
    const { fakeJev } = await import('./harness')
    const app = createApp({
      db: env.db,
      jev: fakeJev(),
      jevAvailable: false,
      assistant: { apiKey: null }
    } as Parameters<typeof createApp>[0])
    const session = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: P.nurul }) })
    )
    const cookie = session!.headers.get('set-cookie')!.split(';')[0]!
    const form = new FormData()
    form.append('file', new File([makeDocx(vagueLines)], 'x.docx', { type: MIME.docx }))
    const res = await app.fetch(
      new Request('http://test/api/documents', { method: 'POST', body: form, headers: { cookie } })
    )
    expect(res!.status).toBe(201)
    expect(env.aiCalls).toHaveLength(0)
  })

  test('a lone surname from a visible booking is masked before leaving the server', async () => {
    await seedBooking(env, { n: 1, name: 'Sample Aminah binti Rahman' })
    const res = await env.upload(
      P.nurul,
      'letter.docx',
      makeDocx(['Kindly find attached', 'ATTN: RAHMAN', `NRIC ${icOf(1)}`]),
      MIME.docx
    )
    expect(res.status).toBe(201)
    expect(env.aiCalls).toHaveLength(1)
    expect(env.aiCalls[0]!.body).not.toMatch(/rahman/i)
    expect(env.aiCalls[0]!.body).toMatch(/\[NAME_\d+\]/)
  })
})

const idOf = (n: number) => `B4TEST-${n}`

describe('askDocumentAi (AC-B7)', () => {
  const calls: { url: string; body: string }[] = []
  const answering = (status: number, text: string): typeof fetch =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') })
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status })
    }) as unknown as typeof fetch
  const ask = (
    assistant: Parameters<typeof askDocumentAi>[0]['assistant'],
    text = 'Kindly see attached. IC 000000-00-4701'
  ) => askDocumentAi({ text, known: [{ kind: 'ic', value: '000000-00-4701' }], assistant })

  test('no API key -> null and no network call', async () => {
    calls.length = 0
    expect(await ask({ apiKey: null, fetchImpl: answering(200, '{}') })).toBeNull()
    expect(calls).toHaveLength(0)
  })

  test.each([
    ['a 503', 503, '{}'],
    ['bad JSON', 200, 'not json <<<'],
    ['an empty answer', 200, '']
  ])('%s -> null, never throws', async (_n, status, text) => {
    expect(await ask({ apiKey: 'k', fetchImpl: answering(status, text) })).toBeNull()
  })

  test('a network failure -> null', async () => {
    const boom = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch
    expect(await ask({ apiKey: 'k', fetchImpl: boom })).toBeNull()
  })

  test('a model that never answers is cut off by the timeout', async () => {
    const never = ((_u: unknown, init?: RequestInit) =>
      new Promise((_r, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      )) as unknown as typeof fetch
    const started = Date.now()
    expect(await ask({ apiKey: 'k', timeoutMs: 200, fetchImpl: never })).toBeNull()
    expect(Date.now() - started).toBeLessThan(5000)
  })

  test('the request is text only: no tools, no file or image part, the document is fenced, the IC is masked', async () => {
    calls.length = 0
    await ask({ apiKey: 'k', fetchImpl: answering(200, '{"docType":"payslip"}') })
    expect(calls).toHaveLength(1)
    const sent = JSON.parse(calls[0]!.body) as Record<string, unknown>
    expect(sent.tools).toBeUndefined()
    expect(calls[0]!.body).not.toMatch(/inlineData|fileData/)
    expect(calls[0]!.body).toContain('<doc>')
    expect(calls[0]!.body).not.toContain('000000-00-4701')
  })

  test('every value the model returns is flagged low confidence', async () => {
    const r = await ask({
      apiKey: 'k',
      fetchImpl: answering(200, '{"docType":"payslip","type":"payslip","documentType":"payslip"}')
    })
    if (r === null) return // null is allowed when the answer shape is not understood
    for (const f of [r.docType, r.name, r.unit, r.bank, ...r.ics, ...r.dates, r.appointmentDate]) {
      if (f) expect(f.confidence).toBe('low')
    }
  })

  test('askDocumentAi receives masked text with single-word buyer name masked, not the original', async () => {
    calls.length = 0
    await askDocumentAi({
      text: 'Kindly see attached letter for RAHMAN. IC 000000-00-4701',
      known: [
        { kind: 'name', value: 'Sample Aminah binti Rahman' },
        { kind: 'ic', value: '000000-00-4701' }
      ],
      assistant: { apiKey: 'k', fetchImpl: answering(200, '{"docType":"letter_of_offer"}') }
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.body).not.toMatch(/rahman/i)
    expect(calls[0]!.body).not.toContain('000000-00-4701')
    expect(calls[0]!.body).toMatch(/\[NAME_\d+\]/)
    expect(calls[0]!.body).toMatch(/\[IC_\d+\]/)
  })
})

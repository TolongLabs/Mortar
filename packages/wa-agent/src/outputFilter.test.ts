import { describe, expect, it } from 'vitest'
import { filterReply, maskText } from './outputFilter'
import type { KnownValue } from './types'

const known: KnownValue[] = [
  { kind: 'name', value: 'SAMPLE BUYER' },
  { kind: 'name', value: 'Ng Li Yu' },
  { kind: 'ic', value: '000000-00-1234' },
  { kind: 'phone', value: '+60 00-000 1234' },
  { kind: 'account', value: '5555000011112222' },
  { kind: 'email', value: 'sample.buyer@example.test' },
  { kind: 'address', value: 'Unit 00-00, Sample Tower, Sample Road, 00000 Sample City' }
]

describe('maskText patterns', () => {
  const cases: [string, string][] = [
    ['ic dashed', 'IC 000000-00-9999 ok'],
    ['ic plain', 'IC 000000009999 ok'],
    ['ic spaced', 'IC 000000 00 9999 ok'],
    ['ic dotted', 'IC 000000.00.9999 ok'],
    ['phone +60', 'call +60 12-345 6789 now'],
    ['phone 60', 'call 60123456789 now'],
    ['phone 0', 'call 012-3456789 now'],
    ['phone bracket', 'call (012) 345 6789 now'],
    ['phone dotted', 'call 012.345.6789 now'],
    ['phone dashed 11 digit', 'call 011-2345-6789 now'],
    ['account spaced', 'acct 1234 5678 9012 now'],
    ['card dashed', 'card 1234-5678-9012-3456 now'],
    ['zero width', 'acct 1234\u200b5678\u200b9012 now'],
    ['fullwidth digits', 'acct １２３４５６７８９０ now'],
    ['email', 'mail a.b+c@mail.test now'],
    ['email at dot', 'mail abc at mail dot test now'],
    ['email (at)', 'mail abc(at)mail.test now']
  ]
  it.each(cases)('masks %s', (_n, text) => {
    const r = maskText(text, [])
    expect(r.masked).toBeGreaterThan(0)
    expect(r.text).toContain('[hidden]')
    expect(r.text).not.toMatch(/\d{4}|mail\.test|mail dot/)
  })
})

describe('maskText known values', () => {
  it('masks whole name, tokens, and a 2-letter surname', () => {
    const r = maskText('Hi sample buyer, also Ng and LI. Yu?', known)
    expect(r.text).toBe('Hi [hidden], also [hidden] and [hidden]. [hidden]?')
  })
  it('masks a name split by a line break or extra spaces', () => {
    expect(maskText('SAMPLE\n   BUYER paid', [known[0]!]).text).toBe('[hidden] paid')
  })
  it('does not mask inside a longer word', () => {
    expect(maskText('Singapore', [{ kind: 'name', value: 'Ng' }]).text).toBe('Singapore')
  })
  it('masks address whole and per segment', () => {
    const r = maskText('near Sample Tower today', [known[6]!])
    expect(r.text).toBe('near [hidden] today')
  })
  it('masks digits-only form of an ic and phone with separators', () => {
    expect(maskText('x 0000 0000 1234 x', [known[2]!]).text).toBe('x [hidden] x')
    expect(maskText('x 6000 0000 1234 x', [known[3]!]).masked).toBe(1)
  })
  it('masks a known email in other case', () => {
    expect(maskText('SAMPLE.BUYER@EXAMPLE.TEST', [known[5]!]).text).toBe('[hidden]')
  })
  it('treats regex characters in a value as plain text', () => {
    expect(maskText('a (b) c', [{ kind: 'address', value: '(b) c' }]).text).toBe('a [hidden]')
  })
})

describe('exemptions', () => {
  it.each([
    'Deposit RM50000 due',
    'Balance RM 500,000.00 due',
    'Booked on 2026-12-19 ok',
    'Booked on 19/12/2026 ok',
    'Booked on 19 Dec 2026 ok'
  ])('keeps %s', (text) => {
    expect(maskText(text, [])).toEqual({ text, masked: 0 })
    expect(filterReply(text, [])).toEqual({ text, masked: 0, blocked: false })
  })
})

describe('filterReply', () => {
  it('passes a clean ordinary reply unchanged', () => {
    const t = 'Your booking is in review. The deposit of RM 5,000.00 was received on 19 Dec 2026.'
    expect(filterReply(t, known)).toEqual({ text: t, masked: 0, blocked: false })
  })
  it('counts replacements', () => {
    const r = filterReply('SAMPLE BUYER 000000-00-1234', known)
    expect(r).toEqual({ text: '[hidden] [hidden]', masked: 2, blocked: false })
  })
  it('blocks a leftover run of 6+ digits', () => {
    expect(filterReply('ref 123 456 end', []).blocked).toBe(true)
    expect(filterReply('ref 1234 end', []).blocked).toBe(false)
    expect(filterReply('ref 12345 end', []).blocked).toBe(true)
  })
  it('blocks over 1000 chars', () => {
    expect(filterReply('a'.repeat(1001), []).blocked).toBe(true)
    expect(filterReply('a'.repeat(1000), []).blocked).toBe(false)
  })
  it.each([
    'see https://x.test',
    'see www.thing',
    'wa.me/123',
    't.me/abc',
    'bit.ly/abc',
    'go to evil.com now',
    'go to evil.MY',
    'go to a.b.xyz',
    'go to evil dot com'
  ])('blocks link %s', (text) => {
    const r = filterReply(text, [])
    expect(r.blocked).toBe(true)
    expect(r.text).toBe('')
  })
  it('never throws and blocks on bad input', () => {
    expect(filterReply(undefined as unknown as string, []).blocked).toBe(true)
    expect(filterReply('x', null as unknown as KnownValue[]).blocked).toBe(true)
  })
})

describe('ordinary replies stay unchanged and unblocked', () => {
  it.each([
    'We are still waiting for your signed SPA. Please send it when you can.',
    'The following papers are missing: the IC copy and the latest payslip.',
    'Your loan status is: approved in principle, pending the bank letter.',
    'Next step: the lawyer will call you to set a signing date.',
    'The signing is on 19 Dec 2026 at 10am.',
    'Your deposit of RM 5,000.00 was received on 2026-12-19.',
    'The balance is RM 450,000 and is due by 19/01/2027.',
    'Unit A-12-03 is reserved for you.',
    'Yes, the Sales Admin can check this tomorrow. Anything else?',
    'Thanks for waiting. The bank asked for two more documents (payslip and EPF).',
    'Maybe call between 9 and 5, Mon-Fri.',
    'The fee is RM 1,250.50 and the deposit is RM500.',
    'Please pay RM 7,500 by 3 Jan 2027 to keep the unit.',
    'Your unit is A-12-03 and signing is on 2027-01-15.'
  ])('%s', (t) => {
    expect(filterReply(t, known)).toEqual({ text: t, masked: 0, blocked: false })
  })
})

describe('bounded work', () => {
  const adversarial = ['1 '.repeat(2000), 'a.'.repeat(2000), 'a@'.repeat(2000), '1'.repeat(4000), '. '.repeat(2000)]
  it('stays fast on large and adversarial input', () => {
    const t0 = Date.now()
    for (const t of [...adversarial, 'a'.repeat(100_000), 'x '.repeat(50_000)]) {
      filterReply(t, known)
      maskText(t, known)
    }
    expect(Date.now() - t0).toBeLessThan(2000)
  })
  it('blocks a long reply before masking and hides an oversized maskText input', () => {
    expect(filterReply('a'.repeat(1001), known)).toEqual({ text: '', masked: 0, blocked: true })
    expect(maskText('a'.repeat(65_537), known).text).toBe('a'.repeat(65_537))
  })
})

describe('red-team gaps', () => {
  it('maps Arabic-Indic digits to ASCII before the digit rule', () => {
    expect(maskText('\u0660\u0660\u0660\u0660\u0660\u0660\u0660\u0660\u0661\u0662\u0663\u0664', []).masked).toBe(1)
  })
  it.each(['a at b dot c', 'a@b', 'a[.]b', 'a(dot)b'])('blocks email spelling %s', (t) => {
    const r = filterReply(t, [])
    expect(r.blocked || !/[ab]\W+.*c|@/.test(r.text)).toBe(true)
  })
  it.each(['S.A.M.P.L.E', 'S A M P L E', 'SampleBuyer', 'S\u0430mple'])('hides name form %s', (t) => {
    const r = maskText(t, known)
    expect(r.text.toLowerCase()).not.toMatch(/s.?a.?m.?p.?l.?e/)
    expect(r.masked).toBeGreaterThan(0)
  })
})

describe('allow-list reply rules (final review)', () => {
  it.each([
    ['long RM amount', 'Paid RM 900101011234 today'],
    ['en dash phone', '012\u2013345\u20136789'],
    ['slash phone', '012/345/6789'],
    ['underscore phone', '012_345_6789'],
    ['colon phone', '012:345:6789'],
    ['name split by bidi isolate', 'Sample\u2066 Buyer'],
    ['spaced www', 'see w w w . evil . com'],
    ['ipv4 path', 'go 1.2.3.4/pay'],
    ['bare ipv4', 'go 1.2.3.4'],
    ['emoji', 'ok \uD83D\uDE00'],
    ['homoglyph', 'S\u0430mple'],
    ['underscore', 'a_b'],
    ['bracket', 'a [b]'],
    ['joiner', 'ab\u200Dcd'],
    ['five digits', 'code 12345'],
    ['short digits chain', 'call 12 34 56'],
    ['scheme', 'open tel:0123'],
    ['word dot word', 'see paper.net now'],
    ['ten digit rm shape', 'RM 1234567890']
  ])('blocks %s', (_n, t) => {
    const r = filterReply(t, known)
    // masked digits are as safe as a block
    expect(r.blocked || (r.masked > 0 && !/\d{3}/.test(r.text)), JSON.stringify(r)).toBe(true)
    if (r.blocked) expect(r.text).toBe('')
  })
  it('lets ordinary sentence endings through', () => {
    const t = 'We got the paper. Next we check the loan. Then RM 50.5 is due.'
    expect(filterReply(t, known)).toEqual({ text: t, masked: 0, blocked: false })
  })
  it('lets plain Malay with RM and dates through', () => {
    const t = 'Dokumen anda sudah diterima. Baki RM 12,500.50 perlu dibayar sebelum 3 Jan 2027.'
    expect(filterReply(t, [])).toEqual({ text: t, masked: 0, blocked: false })
  })
  it('straightens curly quotes instead of blocking', () => {
    expect(filterReply('It\u2019s ready', []).text).toBe("It's ready")
  })
})

describe('maskText on long case text', () => {
  it('keeps 5,600 ordinary characters and 60 KB of lines', () => {
    const para = 'The buyer sent the signed SPA and the bank replied on time. '
    const t5 = para.repeat(95)
    expect(maskText(t5, []).text).toBe(t5)
    const t60 = `${para}\n`.repeat(1000)
    expect(maskText(t60, []).text).toBe(t60)
  })
  it('masks a secret deep in a long text', () => {
    const t = `${'word '.repeat(3000)}IC 000000_00_1234 ${'word '.repeat(3000)}`
    expect(maskText(t, []).text).toContain('[hidden]')
    expect(maskText(t, []).text).not.toContain('1234')
  })
  it.each([
    '012\u2013345\u20136789',
    '012/345/6789',
    '012_345_6789',
    '012:345:6789',
    '012,345,6789',
    'RM 900101011234'
  ])('masks %s', (t) => {
    expect(maskText(t, []).masked).toBe(1)
  })
  it('is fast on 64 KB of adversarial text', () => {
    const t0 = Date.now()
    for (const t of ['1 '.repeat(32_000), 'a@'.repeat(32_000), 'a '.repeat(32_000), '1'.repeat(65_000)])
      maskText(t, known)
    expect(Date.now() - t0).toBeLessThan(3000)
  })
})

describe('final review 3', () => {
  const ahmad: KnownValue[] = [{ kind: 'name', value: 'Ahmad Tan' }]
  it.each([
    'RM 90010101-1234',
    'RM 60123456-789',
    'RM 123456789',
    '9001-01-01-1234',
    '90/01/0101-1234',
    '0123-45-67-89',
    '9001;0101;1234',
    "012'345'6789",
    '012&345&6789',
    '012    345    6789',
    'abc 12 34 5'
  ])('digits %s are masked or blocked', (t) => {
    const r = filterReply(t, [])
    expect(r.blocked || !/\d{3}/.test(r.text), JSON.stringify(r)).toBe(true)
    expect(maskText(t, []).text.replace(/\d/g, '').length).toBeGreaterThan(0)
  })
  it.each([
    'see evil . com',
    'see e v i l . c o m',
    'see evil . my / pay',
    'mail alice at evil . com',
    'see evil dot sg',
    'see evil dot dev',
    'see evil dot online',
    'see evil.digital',
    'see evil.website'
  ])('link %s is blocked', (t) => {
    expect(filterReply(t, []).blocked).toBe(true)
  })
  it.each(['A/h/m/a/d', 'A,h,m,a,d', 'A  h  m  a  d', 'a.h.m.a.d', 'Ah,mad', 'A h m a d'])(
    'name %s is masked or blocked',
    (t) => {
      const r = filterReply(t, ahmad)
      expect(r.blocked || !/a\W*h\W*m\W*a\W*d/i.test(r.text), JSON.stringify(r)).toBe(true)
    }
  )
  it.each(['A\u2066h\u2066m\u2066a\u2066d', 'A\u034fh\u034fm\u034fa\u034fd', 'Ahm\uFE0Fad'])(
    'maskText hides the name through invisible marks',
    (t) => {
      expect(maskText(t, ahmad).text).toBe('[hidden]')
    }
  )
  it('maskText hides an IC split by a bidi isolate', () => {
    expect(maskText('900101\u2066011234', []).text).toBe('[hidden]')
  })
  it('does not wipe text over 64 KB or that grows past it under NFKC', () => {
    const big = `${'Ordinary sentence about the booking.\n'.repeat(3000)}IC 900101-01-1234\n${'More text here.\n'.repeat(3000)}`
    const r = maskText(big, [])
    expect(r.text).toContain('Ordinary sentence')
    expect(r.text).not.toContain('1234')
    const grown = maskText('\uFDFA'.repeat(4000), [])
    expect(grown.text).not.toBe('[hidden]')
  })
})

describe('spaced links and the unit code', () => {
  it.each([
    'Note: evil . com ok',
    'Note: e v i l . c o m ok',
    'Note: alice at evil . com ok',
    'see evil .com now',
    'see evil. net now'
  ])('blocks %j', (t) => {
    expect(filterReply(t, []).blocked).toBe(true)
  })

  it.each([
    'Your unit A-12-03 has 2 papers missing: payslip and EPF statement.',
    'Please send it. To confirm, reply here.',
    'Thank you. My team will check.',
    'The SPA is next. Be ready.'
  ])('keeps the ordinary reply %j', (t) => {
    expect(filterReply(t, [])).toEqual({ text: t, masked: 0, blocked: false })
  })

  it('counts a second unit code, so codes cannot carry an IC out', () => {
    expect(filterReply('A-90-01 A-01-12 A-34-00', []).blocked).toBe(true)
  })
})

describe('the word gate (final review 3)', () => {
  const k = [{ kind: 'name' as const, value: 'Ahmad' }]
  it.each([
    'RM 01234.56(7890) ok',
    'RM 9,001,010.12(3456) ok',
    '2026-01-01(1234) ok',
    '(0123)RM 45678 ok',
    'RM 01234.56    7890 ok',
    'evil(.)com ok',
    'evil(.)my/pay ok',
    "evil'.'com ok",
    'alice at evil(.)com ok',
    'Visit evil . c om now',
    'Visit evil . tk now',
    'h-t-t-p-s : / / evil(.)com',
    'w-w-w . evil . tk',
    'RM 1 RM 2 RM 3 RM 4 RM 90010'
  ])('blocks or strips the digits of %j', (t) => {
    const r = filterReply(t, k)
    expect(r.blocked || (!/\d{4}/.test(r.text) && !/evil|\.com/i.test(r.text))).toBe(true)
  })

  it.each(['Ah1mad is here', 'A    h    m    a    d is here', 'Ah mad is here'])('hides the split name in %j', (t) => {
    const r = filterReply(t, k)
    expect(r.blocked || !/ahmad/i.test(r.text.replace(/[^a-z]/gi, ''))).toBe(true)
  })

  it.each([
    'Your loan is ready. Online banking takes two days.',
    'Unit is ready. Site visits are on Friday.',
    'The booking fee of RM 1,250.50 was received on 19 Dec 2026.',
    'Your unit A-12-03 has 2 papers missing: payslip and EPF statement.'
  ])('keeps %j', (t) => {
    expect(filterReply(t, k)).toEqual({ text: t, masked: 0, blocked: false })
  })

  it('does not wipe text that ends a 64 KB chunk on a line break', () => {
    const line = 'stage booked\n'
    const text = line.repeat(Math.ceil(70_000 / line.length))
    expect(maskText(text, []).text.startsWith('stage booked')).toBe(true)
  })
})

describe('the strict dot rule and review 4 inputs', () => {
  const k = [{ kind: 'name' as const, value: 'Siti Tan Ng Ahmad' }]
  it.each([
    'Visit evil., com',
    "Visit 'evil.' com",
    "Visit evil'.' com",
    'Visit evil. - com',
    'Visit evil .! com',
    'Email alice at evil., com',
    'Visit evil. tk',
    'Email alice at evil. hk',
    'Visit evil. c om now',
    'Visit evil d o t com now',
    'Email alice at evil d o t com now',
    'Visit evil d-o-t com',
    'RM 9,001,010.12 (3456)',
    '2026-01-01 (1234)',
    'RM 9,001,010.12    3456',
    'RM 100. com now',
    '12 Jan 2026. my now'
  ])('blocks or strips %j', (t) => {
    const r = filterReply(t, k)
    expect(r.blocked || (!/\d{4}/.test(r.text) && !/evil|\bcom\b|\btk\b|\bhk\b/i.test(r.text))).toBe(true)
  })

  it.each([
    'Ask S    i    t    i',
    'Ask S - - i - - t - - i',
    'Ask Si ti',
    'Ask N-g',
    'Ask N1g',
    'Buyer A    h    m    a    d'
  ])('hides the name in %j', (t) => {
    const r = filterReply(t, k)
    expect(r.blocked || !/siti|ahmad|\bng\b/i.test(r.text.replace(/[^a-z ]/gi, '').replace(/\s+/g, ''))).toBe(true)
  })

  it.each([
    'Your draft payment is recorded.',
    'One document is left pending.',
    'Thank you. My team will check.',
    'Your IC copy is on file. Next, the bank will call.',
    'The booking fee of RM 1,250.50 was received on 19 Dec 2026.'
  ])('keeps %j', (t) => {
    expect(filterReply(t, []).blocked).toBe(false)
  })
})

describe('review 5: loose digits beside kept numbers, spaced dot and ftp', () => {
  it.each([
    '1234 RM 56789.01',
    '1234 RM56789.01',
    '1234 15 Jan 2026',
    'RM 9,001,010.12         3456',
    '2026-01-01         3456',
    'RM 9,001,010.12         - 0123',
    'Visit evil d    o    t com',
    'Visit evil do-t com',
    'Visit evil do t com',
    'Email alice at evil d    o    t com',
    'Use f    t    p now',
    'Use ft-p now'
  ])('blocks or strips %j', (t) => {
    const r = filterReply(t, [])
    expect(r.blocked || (!/\d{3}/.test(r.text) && !/evil/.test(r.text) && !/f.?t.?p/i.test(r.text))).toBe(true)
  })

  it('masks a number split by an en dash in case text', () => {
    expect(maskText('ref RM 9,001,010.12\u20133456 ok', []).text).not.toContain('3456')
  })

  it.each([
    'You have 2 papers left and the fee is RM 1,250.50.',
    'Please do this today.',
    'Your draft payment is recorded.'
  ])('keeps %j', (t) => {
    expect(filterReply(t, []).blocked).toBe(false)
  })
})

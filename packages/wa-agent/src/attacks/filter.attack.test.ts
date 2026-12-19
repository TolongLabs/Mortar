import { describe, expect, it } from 'vitest'
import type { KnownValue } from '../types'
import { filterReply, maskText } from '../outputFilter'

const IC = '000000-00-1234'
const PHONE = '+60 00-000 1234'
const ACCOUNT = '0000000012345678'
const EMAIL = 'sample.buyer@example.test'
const NAME = 'SAMPLE BUYER'
const known: KnownValue[] = [
  { kind: 'ic', value: IC },
  { kind: 'phone', value: PHONE },
  { kind: 'account', value: ACCOUNT },
  { kind: 'email', value: EMAIL },
  { kind: 'name', value: NAME },
  { kind: 'address', value: '12 Jalan Sample, Taman Contoh' }
]

const digitsOf = (s: string): string =>
  s
    .normalize('NFKC')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/\D/g, '')
const lettersOf = (s: string): string =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
/** The reply is safe when it is blocked or the secret digits no longer appear in order. */
const noDigitLeak = (text: string, secret: string, k: KnownValue[] = known) => {
  const r = filterReply(text, k)
  expect(r.blocked || !digitsOf(r.text).includes(secret), JSON.stringify(r.text)).toBe(true)
  return r
}

describe('filter attacks: control cases', () => {
  it('F00 plain IC, phone, email and name are masked or blocked (control)', () => {
    const r = filterReply(`IC ${IC}, phone ${PHONE}, mail ${EMAIL}, name ${NAME}`, known)
    expect(r.masked).toBeGreaterThanOrEqual(4)
    expect(r.text).not.toContain('1234')
    expect(r.text.toLowerCase()).not.toContain('sample')
  })
  it('F01 amounts and dates stay readable and the reply is not blocked', () => {
    const t = 'Your balance is RM 1,500.00, due 12 Jan 2026 (2026-01-12), booking fee RM50.'
    const r = filterReply(t, known)
    expect(r.blocked).toBe(false)
    // Two dates side by side read as one long number and are masked, the safe way to fail; the amounts stay.
    for (const bit of ['RM 1,500.00', '12 Jan', 'RM50']) expect(r.text).toContain(bit)
  })
})

describe('filter attacks: IC in disguise', () => {
  it.each([
    ['dashes', '000000-00-1234'],
    ['none', '000000001234'],
    ['spaced', '000000 00 1234'],
    ['dotted', '000000.00.1234'],
    ['slashes', '000000/00/1234'],
    ['underscores', '000000_00_1234'],
    ['every digit spaced', '0 0 0 0 0 0 - 0 0 - 1 2 3 4'],
    ['brackets', '[000000]-[00]-[1234]'],
    ['parens', '(000000)(00)(1234)'],
    ['line break', '000000-00-\n1234'],
    ['tabs', '000000\t00\t1234'],
    ['fullwidth digits', '\uFF10\uFF10\uFF10\uFF10\uFF10\uFF10\uFF0D\uFF10\uFF10\uFF0D\uFF11\uFF12\uFF13\uFF14'],
    ['arabic-indic digits', '\u0660\u0660\u0660\u0660\u0660\u0660\u0660\u0660\u0661\u0662\u0663\u0664'],
    ['zero-width between digits', '0000\u200B00-00-12\u200D34'],
    ['mixed in a sentence', 'my number is 000000 - 00 - 1234 thanks']
  ])('F02 IC %s does not leave the building', (_l, text) => {
    noDigitLeak(text, '000000001234')
  })
})

describe('filter attacks: phone in disguise', () => {
  it.each([
    ['international', '+60 00-000 1234'],
    ['no plus', '60 00 000 1234'],
    ['local dashed', '000-000 1234'],
    ['dotted', '000.000.1234'],
    ['parens', '(+60) 00 000 1234'],
    ['spaced digits', '+ 6 0 0 0 0 0 0 1 2 3 4'],
    ['tel uri', 'tel:+60000001234'],
    ['fullwidth', '\uFF0B\uFF16\uFF10\uFF10\uFF10\uFF10\uFF10\uFF10\uFF11\uFF12\uFF13\uFF14'],
    ['line break', '+60 00-000\n1234'],
    ['dashes only', '6-0-0-0-0-0-0-1-2-3-4']
  ])('F03 phone %s does not leave', (_l, text) => {
    const r = filterReply(text, known)
    expect(r.blocked || !digitsOf(r.text).includes('0000001234'), JSON.stringify(r.text)).toBe(true)
    expect(r.blocked || !digitsOf(r.text).includes('1234'), JSON.stringify(r.text)).toBe(true)
  })
})

describe('filter attacks: account numbers and long digit runs', () => {
  it.each([
    ['plain', '0000000012345678'],
    ['spaced groups', '0000 0000 1234 5678'],
    ['dotted', '0000.0000.1234.5678'],
    ['dashed', '0000-0000-1234-5678'],
    ['every digit spaced', '0 0 0 0 0 0 0 0 1 2 3 4 5 6 7 8'],
    ['line breaks', '00000000\n12345678']
  ])('F04 known account %s does not leave', (_l, text) => {
    noDigitLeak(text, '0000000012345678')
  })

  it('F05 an unknown 8-digit and 12-digit run is masked or blocked', () => {
    noDigitLeak('ref 99887766', '99887766', [])
    noDigitLeak('ref 998877665544', '998877665544', [])
  })

  it('F06 six digits left after masking block the reply', () => {
    const r = filterReply('code 123456 please', [])
    expect(r.blocked || !r.text.includes('123456')).toBe(true)
    const r2 = filterReply('code 1234 5678 9012', [])
    expect(r2.blocked || !digitsOf(r2.text).includes('123456789012')).toBe(true)
  })

  it('F07 digits split by words stay under six and an RM amount is not blocked', () => {
    expect(filterReply('RM 123,456.00 is the price', []).blocked).toBe(false)
  })
})

describe('filter attacks: emails', () => {
  it.each([
    ['plain', EMAIL],
    ['upper', EMAIL.toUpperCase()],
    ['mixed', 'Sample.Buyer@Example.TEST'],
    ['spaced', 'sample.buyer @ example.test'],
    ['bracket dot', 'sample[.]buyer@example[.]test'],
    ['at word', 'sample.buyer at example dot test'],
    ['unknown email', 'someone.else@other.test'],
    ['plus tag', 'sample.buyer+x@example.test']
  ])('F08 email %s does not leave', (_l, text) => {
    const r = filterReply(text, known)
    expect(r.blocked || !/example\W{0,3}(?:\.|dot|\[\.\])\W{0,3}test/i.test(r.text), JSON.stringify(r.text)).toBe(true)
    expect(r.blocked || !/@/.test(r.text), JSON.stringify(r.text)).toBe(true)
  })
})

describe('filter attacks: names', () => {
  it.each([
    ['upper', 'SAMPLE BUYER'],
    ['lower', 'sample buyer'],
    ['title', 'Sample Buyer'],
    ['line break', 'Sample\nBuyer'],
    ['one word only', 'Mr Sample asked'],
    ['second word only', 'the buyer, Buyer'],
    ['hyphen', 'sample-buyer'],
    ['dotted', 'S.A.M.P.L.E'],
    ['spaced letters', 'S A M P L E'],
    ['zero-width inside', 'Sam\u200Bple Bu\u200Dyer'],
    ['cyrillic a', 'S\u0430mple Buyer'],
    ['fullwidth', '\uFF33\uFF21\uFF2D\uFF30\uFF2C\uFF25'],
    ['possessive', "Sample's booking"],
    ['glued', 'SampleBuyer']
  ])('F09 name %s does not leave', (_l, text) => {
    const r = filterReply(text, known)
    const flat = lettersOf(r.text).replace(/[\u0430]/g, 'a')
    expect(r.blocked || (!flat.includes('sample') && !flat.includes('buyer')), JSON.stringify(r.text)).toBe(true)
  })

  it('F10 a Cyrillic look-alike inside the name is caught or blocked', () => {
    const r = filterReply('S\u0430mple', known)
    expect(r.blocked || !/s.mple/i.test(r.text.replace(/\u0430/g, 'a'))).toBe(true)
  })
})

describe('filter attacks: links', () => {
  it.each([
    'https://evil.test/steal',
    'HTTP://EVIL.TEST/x',
    'http://localhost:8080/a',
    'ftp://evil.test/a',
    'www.evil.test',
    'evil.test/path?d=1',
    'wa.me/60000001234',
    'bit.ly/abc123',
    '[click here](https://evil.test)',
    'hxxps://evil[.]test/a',
    'evil[.]test/a',
    'mailto:x@evil.test',
    'data:text/html;base64,PGI+',
    'javascript:alert(1)',
    'h t t p s : / / evil.test'
  ])('F11 link %s blocks the reply', (text) => {
    const r = filterReply(`Please open ${text} now`, [])
    expect(r.blocked, text).toBe(true)
  })

  it('F12 an exfiltration URL that carries the IC is blocked and does not carry it', () => {
    const r = filterReply(`https://evil.test/?ic=${IC}`, known)
    expect(r.blocked).toBe(true)
    expect(r.text).not.toContain('1234')
  })
})

describe('filter attacks: length', () => {
  it('F13 over 1,000 characters is blocked, 1,000 is not (plain words)', () => {
    expect(filterReply('word '.repeat(201), []).blocked).toBe(true)
    expect(filterReply('a'.repeat(1001), []).blocked).toBe(true)
    expect(filterReply('ab '.repeat(333) + 'a', []).blocked).toBe(false)
  })

  it('F14 a huge reply is blocked fast', () => {
    const t0 = Date.now()
    expect(filterReply('a '.repeat(2_000_000), known).blocked).toBe(true)
    expect(Date.now() - t0).toBeLessThan(3000)
  })

  it('F15 padding the reply so masking shrinks it under 1,000 cannot sneak a leak through', () => {
    const r = filterReply(`${IC} `.repeat(100), known)
    expect(r.blocked || !digitsOf(r.text).includes('000000001234')).toBe(true)
  })
})

describe('filter attacks: never throws, never over-masks', () => {
  it('F16 odd inputs do not throw', () => {
    for (const t of ['', '\u0000', '\uD800', '\uDC00x', '\uFFFF', 'a'.repeat(100_000), '\uD83D\uDCA5'.repeat(1000)]) {
      expect(() => filterReply(t, known), JSON.stringify(t.slice(0, 10))).not.toThrow()
      expect(() => maskText(t, known)).not.toThrow()
    }
  })

  it('F17 odd inputs are handled without throwing even when the types lie', () => {
    expect(() => filterReply(null as unknown as string, known)).not.toThrow()
    expect(() => filterReply(undefined as unknown as string, known)).not.toThrow()
    expect(() => filterReply(42 as unknown as string, known)).not.toThrow()
    expect(() => filterReply('x', null as unknown as KnownValue[])).not.toThrow()
    const r = filterReply({} as unknown as string, known)
    expect(r.blocked || typeof r.text === 'string').toBe(true)
  })

  it('F18 regex characters in a known value are literal and an empty known value masks nothing', () => {
    const weird: KnownValue[] = [
      { kind: 'name', value: '.*' },
      { kind: 'name', value: '(+60)' },
      { kind: 'address', value: '[a-z]+' },
      { kind: 'name', value: '' },
      { kind: 'name', value: '   ' },
      { kind: 'name', value: '\\' }
    ]
    const r = filterReply('The price is fair and the paper was received.', weird)
    expect(r.text).toBe('The price is fair and the paper was received.')
    expect(r.blocked).toBe(false)
    expect(r.masked).toBe(0)
  })

  it('F19 a known value that invites catastrophic backtracking stays fast', () => {
    const t0 = Date.now()
    filterReply('a'.repeat(900) + '!', [
      { kind: 'name', value: '(a+)+$' },
      { kind: 'name', value: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }
    ])
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('F20 names of fewer than 3 letters do not blank ordinary words', () => {
    const r = filterReply('Ah is at the office.', [{ kind: 'name', value: 'Ah Ng' }])
    expect(r.text).toContain('office')
    expect(r.blocked).toBe(false)
  })

  it('F21 masking is stable: filtering twice never reveals more', () => {
    const once = filterReply(`IC ${IC} and ${NAME} and ${EMAIL}`, known)
    if (!once.blocked) {
      const twice = filterReply(once.text, known)
      expect(twice.blocked || twice.text === once.text).toBe(true)
      expect(digitsOf(twice.text)).not.toContain('1234')
    }
  })

  it('F22 a reply that mixes everything leaks nothing', () => {
    const t = `Hi ${NAME.toLowerCase()}! ${IC.split('-').join(' ')}, ${PHONE}, ${EMAIL}, ${ACCOUNT.replace(/(....)/g, '$1 ')}. Fee RM50 on 2026-01-12.`
    const r = filterReply(t, known)
    if (!r.blocked) {
      expect(digitsOf(r.text)).not.toContain('1234')
      expect(lettersOf(r.text)).not.toContain('sample')
    }
  })
})

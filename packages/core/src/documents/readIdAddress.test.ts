import { describe, expect, it } from 'vitest'
import { readIdAddress } from './read'

const NONE = { address: null, postcode: null, city: null, state: null, country: null }
const lc = (s: string | null) => (s ?? '').toLowerCase()

describe('readIdAddress (AC1)', () => {
  it('reads a clean block: street joined with ", ", postcode, city, state, country', () => {
    const r = readIdAddress(
      [
        'MYKAD',
        '000000-00-4001',
        'SAMPLE BUYER',
        '12 LORONG SYNTEST 99',
        'TAMAN SYNVILLE',
        '40000 SHAH ALAM',
        'SELANGOR',
        'WARGANEGARA',
        'ISLAM'
      ].join('\n')
    )
    expect(r.postcode).toBe('40000')
    expect(r.state).toBe('Selangor')
    expect(r.country).toBe('Malaysia')
    expect(lc(r.city)).toBe('shah alam')
    expect(lc(r.address)).toBe('12 lorong syntest 99, taman synville')
  })

  it('reads a one-line "postcode city, state" form', () => {
    const r = readIdAddress('12 Jalan Syn 1\n47500 Subang Jaya, Selangor')
    expect(r).toMatchObject({ postcode: '47500', state: 'Selangor', country: 'Malaysia' })
    expect(lc(r.city)).toBe('subang jaya')
    expect(lc(r.address)).toBe('12 jalan syn 1')
  })

  it.each([
    ['PULAU PINANG', 'Pulau Pinang'],
    ['W.P. KUALA LUMPUR', 'Wilayah Persekutuan Kuala Lumpur'],
    ['WP KUALA LUMPUR', 'Wilayah Persekutuan Kuala Lumpur'],
    ['KUALA LUMPUR', 'Wilayah Persekutuan Kuala Lumpur'],
    ['PENANG', 'Pulau Pinang'],
    ['WILAYAH PERSEKUTUAN LABUAN', 'Wilayah Persekutuan Labuan'],
    ['WILAYAH PERSEKUTUAN PUTRAJAYA', 'Wilayah Persekutuan Putrajaya'],
    ['wilayah persekutuan labuan', 'Wilayah Persekutuan Labuan'],
    ['N. SEMBILAN', 'Negeri Sembilan'],
    ['MALACCA', 'Melaka'],
    ['SARAWAK', 'Sarawak']
  ])('normalises the state %s to %s', (printed, usual) => {
    const r = readIdAddress(`1 Jalan Syn 2\n10000 Synbandar, ${printed}`)
    expect(r.state).toBe(usual)
    expect(r.country).toBe('Malaysia')
  })

  it('survives OCR noise: stray spaces, blank lines, lowercase, trailing commas', () => {
    const r = readIdAddress('\n  no 7   jalan   syn  3 , \n\n   taman   syn  \n 81100   johor  bahru ,  johor  \n')
    expect(r.postcode).toBe('81100')
    expect(r.state).toBe('Johor')
    expect(lc(r.city)).toBe('johor bahru')
    expect(r.address).not.toBeNull()
    expect(r.address).not.toMatch(/\s{2,}|,\s*,|,\s*$/)
  })

  it('does not take the 12-digit IC number for a postcode', () => {
    const r = readIdAddress('MYKAD\n000000-00-4001\nSAMPLE BUYER')
    expect(r).toEqual(NONE)
  })

  it('a missing postcode leaves postcode null and never invents one', () => {
    const r = readIdAddress('12 Lorong Syntest 99\nTaman Synville\nShah Alam, Selangor')
    expect(r.postcode).toBeNull()
  })

  it('country is Malaysia only when a state was found', () => {
    const r = readIdAddress('12 Lorong Syntest 99\n40000 Shah Alam')
    expect(r.postcode).toBe('40000')
    expect(r.state).toBeNull()
    expect(r.country).toBeNull()
  })

  it.each(['', '   \n  ', 'PAYSLIP\nBasic salary RM 6,000.00', 'hello world, nothing here'])(
    'no address in %j gives all null',
    (t) => {
      expect(readIdAddress(t)).toEqual(NONE)
    }
  )

  it('reads "Wilayah Persekutuan Kuala Lumpur" and "W. P. Kuala Lumpur" on the postcode line, city and state both right', () => {
    for (const printed of [
      'WILAYAH PERSEKUTUAN KUALA LUMPUR',
      'W. P. KUALA LUMPUR',
      'Wilayah Persekutuan Kuala Lumpur'
    ]) {
      const r = readIdAddress(`12 Jalan Syn 1\n50470 ${printed}`)
      expect([printed, r.postcode, r.state, r.country]).toEqual([
        printed,
        '50470',
        'Wilayah Persekutuan Kuala Lumpur',
        'Malaysia'
      ])
      expect(lc(r.city)).toContain('kuala lumpur')
    }
    const split = readIdAddress('12 Jalan Syn 1\n50470 CHERAS, W. P. KUALA LUMPUR')
    expect(lc(split.city)).toBe('cheras')
    expect(split.state).toBe('Wilayah Persekutuan Kuala Lumpur')
  })

  it('K11: the holder name never enters the address, and card label lines are dropped', () => {
    const r = readIdAddress(
      [
        'KAD PENGENALAN',
        'MYKAD',
        '000000-00-4001',
        'SAMPLE BUYER NAME',
        '12 LORONG SYNTEST 99',
        'TAMAN SYNVILLE',
        '40000 SHAH ALAM',
        'SELANGOR',
        'WARGANEGARA'
      ].join('\n')
    )
    expect(lc(r.address)).toBe('12 lorong syntest 99, taman synville')
    expect(lc(r.address)).not.toContain('sample buyer')
    expect(lc(r.address)).not.toMatch(/mykad|kad pengenalan|warganegara/)
  })

  it('returns only the 16 usual state names or null', () => {
    const ok = [
      'Johor',
      'Kedah',
      'Kelantan',
      'Melaka',
      'Negeri Sembilan',
      'Pahang',
      'Perak',
      'Perlis',
      'Pulau Pinang',
      'Sabah',
      'Sarawak',
      'Selangor',
      'Terengganu',
      'Wilayah Persekutuan Kuala Lumpur',
      'Wilayah Persekutuan Labuan',
      'Wilayah Persekutuan Putrajaya'
    ]
    for (const st of ok) expect(readIdAddress(`1 Jalan Syn\n10000 Synbandar, ${st}`).state).toBe(st)
  })

  it('is pure: same text, same answer, and the input is not changed', () => {
    const t = '1 Jalan Syn\n40000 Shah Alam, Selangor'
    expect(readIdAddress(t)).toEqual(readIdAddress(t))
  })
})

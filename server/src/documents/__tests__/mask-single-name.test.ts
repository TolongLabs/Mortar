/**
 * #212: one word of a known buyer's name (a lone surname in a scanned letter) is masked before text goes to
 * the AI backup, in Title Case and in ALL CAPS, whole word, two letters or more. Connectors and document
 * vocabulary are never masked alone. Synthetic names only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { maskForAi, type KnownValue } from '../mask'
import { MIME, makeDocx } from './files'
import { PROFILES as P, TEST_DATABASE_URL, cleanup, makeEnv, reset, seedBooking, type Env } from './harness'

setDefaultTimeout(60_000)

const name = (value: string): KnownValue[] => [{ kind: 'name', value }]
const tokens = (masked: string) => masked.match(/\[NAME_\d+\]/g) ?? []

describe('a single word of a known name is masked (#212)', () => {
  const FULL = 'Zakwan Pranoto Lim'

  test.each([
    ['a lone surname in Title Case', 'We refer to Pranoto regarding the unit.', 'Pranoto'],
    ['a lone first name in Title Case', 'Please call Zakwan before noon.', 'Zakwan'],
    ['a lone surname in ALL CAPS', 'We refer to PRANOTO regarding the unit.', 'PRANOTO'],
    ['a lone first name in ALL CAPS', 'Please call ZAKWAN before noon.', 'ZAKWAN'],
    ['the word at the very start of the text', 'Pranoto signed on Monday.', 'Pranoto'],
    ['the word at the very end of the text', 'Signed on Monday by Pranoto', 'Pranoto'],
    ['the word before punctuation', 'Signed by Pranoto, then filed.', 'Pranoto']
  ])('%s', (_label, text, word) => {
    const { masked } = maskForAi(text, name(FULL))
    expect(masked).not.toContain(word)
    expect(tokens(masked).length).toBeGreaterThan(0)
  })

  test('the same word twice is the same token, and every other word of the sentence is kept', () => {
    const { masked } = maskForAi('We refer to Pranoto here, and to PRANOTO there, about the unit.', name(FULL))
    expect(masked).not.toMatch(/pranoto/i)
    expect(new Set(tokens(masked)).size).toBe(1)
    expect(tokens(masked)).toHaveLength(2)
    expect(masked).toContain('about the unit.')
  })

  test('the full name and a lone word in one text are both masked', () => {
    const { masked } = maskForAi('Name: Zakwan Pranoto Lim\nSincerely, Pranoto', name(FULL))
    expect(masked).not.toMatch(/zakwan|pranoto/i)
  })

  test('the placeholder map never shows the original in the masked text', () => {
    const { masked, placeholders } = maskForAi('We refer to Pranoto here.', name(FULL))
    for (const real of Object.values(placeholders)) expect(masked).not.toContain(real)
  })

  test('a two-letter name word in capitals is masked, and ordinary two-letter tokens next to it are not', () => {
    const { masked } = maskForAi('paid by NG; ref NO. 5; sent TO them; RM', name('Ng Wei Hao'))
    expect(masked).not.toContain('NG')
    expect(masked).toContain('NO. 5')
    expect(masked).toContain('sent TO them')
    expect(masked).toMatch(/RM$/)
  })

  test('a one-letter name word is never masked alone', () => {
    const { masked } = maskForAi('the plan K applies to the unit.', name('Wong K Lee'))
    expect(masked).toBe('the plan K applies to the unit.')
  })

  test('a name word that is document vocabulary is not masked alone, in either case, but the full name still is', () => {
    const alone = maskForAi('the Sri and the SRI.', name('Sri Hartono Wijaya')).masked
    expect(alone).toContain('Sri')
    expect(alone).toContain('SRI')
    const full = maskForAi('Signed: Sri Hartono Wijaya', name('Sri Hartono Wijaya')).masked
    expect(full).not.toMatch(/hartono|wijaya/i)
  })

  test('a connector is never masked alone, in any case, but the name words around it are', () => {
    const { masked } = maskForAi('Binti, the connector, and BIN, and Hartono here.', name('Aminah binti Hartono'))
    expect(masked).toContain('Binti')
    expect(masked).toContain('BIN')
    expect(masked).not.toContain('Hartono')
  })

  test('a name word that is also an English word: the capitalised form is masked, the lower-case word is not', () => {
    const { masked } = maskForAi('A grace period applies. Grace was given.', name('Grace Wong'))
    expect(masked).toContain('grace period')
    expect(masked).not.toContain('Grace was')
    expect(tokens(masked).length).toBeGreaterThan(0)
  })

  test('a name word inside a longer word is not masked', () => {
    const text = 'Limited liability, Hartonos, the PRIMARY one, ELIMINATE it, the Limit.'
    const { masked } = maskForAi(text, name('Lim Hartono'))
    expect(masked).toBe(text)
  })

  test('text with no known name is unchanged', () => {
    const text = 'Fee schedule note about Limited liability and stamp duty.'
    expect(maskForAi(text, name('Zakwan Pranoto')).masked).toBe(text)
    expect(maskForAi(text).masked).toBe(text)
  })

  test('every known buyer is covered, not only the first', () => {
    const known: KnownValue[] = [
      { kind: 'name', value: 'Zakwan Pranoto' },
      { kind: 'name', value: 'Mei Ling Sutrisno' }
    ]
    const { masked } = maskForAi('Refer Sutrisno and PRANOTO today.', known)
    expect(masked).not.toMatch(/sutrisno|pranoto/i)
    expect(new Set(tokens(masked)).size).toBe(2)
  })
})

describe('edge cases found in the final review (#212)', () => {
  test.each([
    ['in square brackets, Title Case', 'See [Wexley] attached.'],
    ['in square brackets, ALL CAPS', 'See [WEXLEY] attached.'],
    ['in both bracket forms and bare', 'See [Wexley], [WEXLEY] and Wexley.']
  ])('a lone known name word %s is masked', (_label, text) => {
    const { masked } = maskForAi(text, name('Alis Wexley'))
    expect(masked).not.toMatch(/wexley/i)
    expect(tokens(masked).length).toBeGreaterThan(0)
  })

  test('an existing placeholder is never rewritten, even when a known name word equals its label', () => {
    const text = 'Address: No. 1, Jalan Contoh, 50000 Kuala Lumpur\nRefer to Wexley.'
    const { masked, placeholders } = maskForAi(text, name('Addr Wexley'))
    expect(masked).toContain('[ADDR_1]')
    expect(placeholders['[ADDR_1]']).toContain('Jalan Contoh')
    expect(masked).not.toMatch(/wexley/i)
  })

  test.each(['Al-Qorvan', "O'Zellan", 'McVorrin', "D'Quell"])(
    'a known name word with inner capitals or separators (%s) is masked alone, as written and in ALL CAPS',
    (word) => {
      const known = name(`${word} Kelmar`)
      for (const written of [word, word.toUpperCase()]) {
        const { masked } = maskForAi(`We refer to ${written} regarding the unit.`, known)
        expect(masked, written).not.toContain(written)
        expect(masked.toLowerCase(), written).not.toContain(word.toLowerCase())
        expect(tokens(masked).length, written).toBeGreaterThan(0)
        expect(masked).toContain('regarding the unit.')
      }
    }
  )

  test('the two-letter minimum counts letters: a one-letter word with punctuation is not masked', () => {
    const text = 'the plan K. applies, and (K) too, and K, again.'
    expect(maskForAi(text, name('Wong K. Lee')).masked).toBe(text)
  })

  test('a connector wrapped in punctuation is still skipped', () => {
    const text = 'the (binti) and (BINTI) and "bin" and [BIN] here.'
    const known = name('Aminah (binti) "bin" [BIN] Zeller')
    const { masked } = maskForAi(text, known)
    for (const piece of ['(binti)', '(BINTI)', '"bin"', '[BIN]']) expect(masked).toContain(piece)
  })
})

describe.skipIf(!TEST_DATABASE_URL)('the masked text, not the original, is what the AI receives (#212)', () => {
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

  test('a lone surname and a lone first name in an uploaded letter never reach the model', async () => {
    await seedBooking(env, { n: 1, name: 'Zakwan Pranoto Lim' })
    await seedBooking(env, { n: 2, salesOwner: 'Farah Izzati', name: 'Mei Ling Sutrisno' }) // a buyer the uploader may not see
    const lines = [
      'Kindly find the attached for your attention.',
      'We refer to Pranoto regarding the unit.',
      'ZAKWAN has not replied.',
      'Sutrisno is mentioned too.'
    ]
    const res = await env.upload(P.nurul, 'letter.docx', makeDocx(lines), MIME.docx)
    expect(res.status).toBe(201)
    expect(env.aiCalls.length).toBe(1)
    const { body } = env.aiCalls[0]!
    expect(body).toContain('Kindly find the attached')
    for (const word of ['pranoto', 'zakwan']) expect(body.toLowerCase(), `leaked ${word}`).not.toContain(word)
  })
})

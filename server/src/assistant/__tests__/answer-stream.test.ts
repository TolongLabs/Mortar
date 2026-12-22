import { describe, expect, test } from 'bun:test'
import { createAnswerGate } from '../answer-stream'

const REAL: Record<string, string> = {
  '[NAME_1]': 'Raymond Tan',
  '[NAME_2]': '林伟豪',
  '[REF_1]': '2200',
  '[REF_2]': '1',
  // Names that can join into a token once they are back.
  '[NAME_3]': 'NA',
  '[NAME_4]': 'ME',
  '[NAME_5]': 'Ali'
}
const restore = (written: string) =>
  REAL[
    `[${written
      .toUpperCase()
      .replace(/[[\]\\]/g, '')
      .replace(' ', '_')}]`
  ] ?? null
const MAY_NAME = new Set(['BK-9001'])

/** What a person has seen after each piece, the flush last. */
function shown(pieces: string[]): string[] {
  const gate = createAnswerGate(restore, MAY_NAME)
  let text = ''
  return [...pieces.map((p) => (text += gate.push(p))), (text += gate.flush())]
}
const whole = (text: string) => shown([text])[1]!

/** A token, a part of one, or a booking the turn may not name. */
const FORBIDDEN =
  /\[(?![^\]]*unavailable)[A-Za-z]*(?:\\|_|\d|$)|(?:IC|NAME|PHONE|REF)\\?_|BK[-\u2010-\u2013](?!9001(?!\d))\d{3}/i

const TEXTS: [string, string][] = [
  ['BK-9001[NAME_1] owes a payslip.', 'BK-9001Raymond Tan owes a payslip.'],
  ['[NAME_1]BK-9002 and BK-9001.', 'Raymond Tan[unavailable booking] and BK-9001.'],
  ['bk-9002 then bk-9001, BK-12345.', '[unavailable booking] then bk-9001, [unavailable booking].'],
  ['请联系[NAME_2]关于BK-9001的文件,不是BK-9002。', '请联系林伟豪关于BK-9001的文件,不是[unavailable booking]。'],
  ['[PHONE_1] [IC_1] [EMAIL_3] [ACCOUNT_2]', 'hidden hidden hidden hidden'],
  ['[NAME_99], [name_1], NAME_1, NAME_7 and [BUYER_4].', 'someone, Raymond Tan, Raymond Tan, someone and hidden.'],
  ['BK-9001[REF_1] and BK-[REF_1].', '[unavailable booking] and [unavailable booking].'],
  // The model's own id is judged as it wrote it, so a restored value cannot finish it into one it may name.
  ['BK-900[REF_2]', '[unavailable booking]1'],
  ['See [the note] [1] [甲] [ NAME', 'See [the note] [1] [甲] [ NAME'],
  ['Ask for it [NAME_', 'Ask for it '],
  ['Ask for it [NAM', 'Ask for it '],
  ['Ask for it [', 'Ask for it '],
  ['Ask [NAME_1', 'Ask '],
  ['Ask NAME_', 'Ask '],
  ['Ask NAME\\', 'Ask '],
  ['Booking BK-9002', 'Booking [unavailable booking]'],
  ['[name_1. [Name_1] NAME\\_1 [NAME\\_1] [NAME 1] name_1', `Raymond Tan. ${Array(5).fill('Raymond Tan').join(' ')}`],
  ['[phone_1, [IC 1] and Ref_2200 [buyer\\_4]', 'hidden, hidden and hidden hidden'],
  ['ref 12, [the ref 12 pages] and [ref 12 pages]', 'ref 12, [the ref 12 pages] and [ref 12 pages]'],
  ['Ask [name 1', 'Ask '],
  ['Ask [NAME\\', 'Ask '],
  // Restored names join into a token.
  ['[NAME_3][NAME_4]_1 and [NAME_5][NAME_3][NAME_4]_1.', 'someone and Alisomeone.'],
  ['[[NAME_3][NAME_4]_1] and [NAME_3]ME_1.', 'someone and someone.'],
  ['Ask [NAME_3][NAME_4]_', 'Ask '],
  // Ordinary brackets at the end are text, not an unfinished token.
  ['See [see', 'See [see'],
  ['See [BUYER', 'See [BUYER'],
  ['BK\u20119002, bk\u20139001 and BK\u20109001.', '[unavailable booking], bk\u20139001 and BK\u20109001.']
]

describe('answer gate', () => {
  test.each(TEXTS)('reads %p', (masked, expected) => {
    expect(whole(masked)).toBe(expected)
  })

  test.each(TEXTS)('shows nothing forbidden wherever %p is split', (masked, expected) => {
    const splits = [[...masked]]
    for (let i = 0; i <= masked.length; i++)
      for (let j = i; j <= masked.length; j++) splits.push([masked.slice(0, i), masked.slice(i, j), masked.slice(j)])
    for (const pieces of splits) {
      const seen = shown(pieces)
      for (const prefix of seen) {
        // "[the", "[1]" and "[ NAME" are plain brackets the text is meant to keep.
        expect(
          prefix.replace(/\[(?:the note|the ref 12 pages|ref 12 pages|1|甲| NAME|see$|BUYER$)\]?/g, '')
        ).not.toMatch(FORBIDDEN)
        expect(expected.startsWith(prefix)).toBe(true)
      }
      expect(seen[seen.length - 1]).toBe(expected)
    }
  })

  test.each(['public_2026.pdf, filename_1 and public_', '[abcdefghijklmnopqrst_1] is longer than any token'])(
    'leaves the word %p as written, however it is split',
    (text) => {
      for (let i = 0; i <= text.length; i++)
        for (let j = i; j <= text.length; j++)
          expect(shown([text.slice(0, i), text.slice(i, j), text.slice(j)])[3]).toBe(text)
    }
  )

  test('holds back no more of a bracket than a token is long', () => {
    const long = `[${'a'.repeat(20_000)}`
    const gate = createAnswerGate(restore, MAY_NAME)
    const early = gate.push(long)
    expect(early.length).toBeGreaterThan(19_000)
    expect(early + gate.flush()).toBe(long)
  })

  test('holds back only what could still become a token or an ID', () => {
    for (const text of ['没有空格的中文回答', 'A[1]and[甲],', 'no-spaces,at,all;'])
      expect(createAnswerGate(restore, MAY_NAME).push(text)).toBe(text)
  })
})

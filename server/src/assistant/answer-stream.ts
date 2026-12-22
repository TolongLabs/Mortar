/**
 * The one gate for every word Mortar AI shows. It takes the model's masked text
 * in pieces cut anywhere and returns what is safe to show: names restored, a
 * token a person may not see read as "someone" or "hidden", and a booking this
 * turn may not name left unnamed. It holds back only an ending that could still
 * become a token or a booking id, so `flush` must follow the last piece.
 */
import { inAWord, MAX_KIND, replaceTokens, TOKEN_KINDS } from './mask-turn'

/** A hyphen, or one a model may write instead: non-breaking, figure or en dash. */
const HYPHEN = String.raw`[-\u2010-\u2013]`
/** Any letter case, and no word boundaries: a restored name may touch an id. */
const BOOKING_ID = new RegExp(`BK${HYPHEN}\\d{3,}`, 'gi')
const OPEN_ID = `[Bb](?:[Kk](?:${HYPHEN}\\d*)?)?`
const KIND = TOKEN_KINDS.join('|')
/** `N`, `NAM`, `NAME`. */
const PREFIXES = TOKEN_KINDS.flatMap((kind) => Array.from(kind, (_, i) => kind.slice(0, i + 1))).join('|')
/** `[`, `[NAM`, `[NAME\\`, `[NAME_1`, and `[NAME 1` for the kinds Mortar issues. No longer than a kind can be. */
const OPEN_BRACKET = String.raw`\[(?:(?:${KIND}) \d*|[A-Z]{1,${MAX_KIND}}(?:\\?_\d*|\\)?)?`
/** A bare token: `N`, `NAM`, `NAME\\`, `NAME_`, `NAME_1`. */
const OPEN_BARE = String.raw`(?:${KIND})(?:\\?_\d*|\\)|${PREFIXES}`
const OPEN = new RegExp(`(?:${OPEN_ID}|${OPEN_BRACKET}|${OPEN_BARE})$`, 'i')
/** What a flush drops: a token cut off. Any other ending is ordinary text, a bracketed word included. */
const UNFINISHED = new RegExp(
  String.raw`(?:\[(?:(?:${KIND}) \d*|(?:${PREFIXES})\\?|[A-Z]{1,${MAX_KIND}}\\?_\d*)?|(?:${KIND})(?:\\?_|\\))$`,
  'i'
)

/** The plain id a written booking id stands for. */
export const plainId = (written: string) => `BK-${written.slice(3)}`.toUpperCase()
export const writtenIds = (text: string): string[] => text.match(BOOKING_ID) ?? []

/**
 * Judges the ids and tokens in what it releases, and holds back an ending that could still become one, until more
 * text or the flush settles it.
 */
function stage(judge: (text: string) => string, token: (written: string) => string) {
  let held = ''
  /** The last character released, as judged: it tells a bare token from the end of a word. */
  let before = ''
  const release = (text: string) => {
    const judged = judge(text)
    const out = replaceTokens(judged, token, before)
    before = judged.slice(-1) || before
    return out
  }
  return {
    push(piece: string): string {
      held += piece
      const at = OPEN.exec(held)?.index ?? held.length
      const ready = held.slice(0, at)
      held = held.slice(at)
      return release(ready)
    },
    flush(): string {
      const rest = held.replace(UNFINISHED, (cut, at: number) => (inAWord(cut, held[at - 1] ?? before) ? cut : ''))
      held = ''
      return release(rest)
    }
  }
}

/** `mayName` is read at each release, so a set still being filled is fine. */
export function createAnswerGate(restore: (token: string) => string | null, mayName: ReadonlySet<string>) {
  const judge = (text: string) =>
    text.replace(BOOKING_ID, (id) => (mayName.has(plainId(id)) ? id : '[unavailable booking]'))
  const word = (token: string) => (/name/i.test(token) ? 'someone' : 'hidden')
  const masked = stage(judge, (token) => restore(token) ?? word(token))
  // Judged again with the names back: a restored value can complete an id, or join another into a token.
  const restored = stage(judge, word)
  return {
    push: (piece: string) => restored.push(masked.push(piece)),
    flush: () => restored.push(masked.flush()) + restored.flush()
  }
}

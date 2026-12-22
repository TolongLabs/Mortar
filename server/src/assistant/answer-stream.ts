/**
 * The one gate for every word Mortar AI shows. It takes the model's masked text
 * in pieces cut anywhere and returns what is safe to show: names restored, a
 * token a person may not see read as "someone" or "hidden", and a booking this
 * turn may not name left unnamed. It holds back only an ending that could still
 * become a token or a booking id, so `flush` must follow the last piece.
 */
import { TOKEN_KINDS, WRITTEN_TOKEN } from './mask-turn'

/** A hyphen, or one a model may write instead: non-breaking, figure or en dash. */
const HYPHEN = String.raw`[-\u2010-\u2013]`
/** Any letter case, and no word boundaries: a restored name may touch an id. */
const BOOKING_ID = new RegExp(`BK${HYPHEN}\\d{3,}`, 'gi')
const OPEN_ID = `[Bb](?:[Kk](?:${HYPHEN}\\d*)?)?`
const KIND = TOKEN_KINDS.join('|')
/** `[`, `[NAM`, `[NAME\`, `[NAME_1`, and `[NAME 1` for the kinds Mortar issues. */
const OPEN_BRACKET = String.raw`\[(?:(?:${KIND}) \d*|[A-Z]+(?:\\?_\d*|\\)?)?`
/** A bare token: `N`, `NAM`, `NAME\`, `NAME_`, `NAME_1`. */
const OPEN_BARE = [
  String.raw`(?:${KIND})(?:\\?_\d*|\\)`,
  ...TOKEN_KINDS.flatMap((kind) => Array.from(kind, (_, i) => kind.slice(0, i + 1)))
].join('|')

/** The plain id a written booking id stands for. */
export const plainId = (written: string) => `BK-${written.slice(3)}`.toUpperCase()
export const writtenIds = (text: string): string[] => text.match(BOOKING_ID) ?? []

/** Holds back the ending `open` matches, until more text or the flush settles it. */
function stage(open: RegExp, rewrite: (text: string) => string, unfinished?: RegExp) {
  let held = ''
  return {
    push(piece: string): string {
      held += piece
      const at = open.exec(held)?.index ?? held.length
      const ready = held.slice(0, at)
      held = held.slice(at)
      return rewrite(ready)
    },
    flush(): string {
      const rest = unfinished ? held.replace(unfinished, '') : held
      held = ''
      return rewrite(rest)
    }
  }
}

/** `mayName` is read at each release, so a set still being filled is fine. */
export function createAnswerGate(restore: (token: string) => string | null, mayName: ReadonlySet<string>) {
  const judge = (text: string) =>
    text.replace(BOOKING_ID, (id) => (mayName.has(plainId(id)) ? id : '[unavailable booking]'))
  const masked = stage(
    new RegExp(`(?:${OPEN_ID}|${OPEN_BRACKET}|${OPEN_BARE})$`, 'i'),
    (text) =>
      judge(text).replace(WRITTEN_TOKEN, (token) => restore(token) ?? (/name/i.test(token) ? 'someone' : 'hidden')),
    new RegExp(String.raw`(?:${OPEN_BRACKET}|(?:${KIND})(?:\\?_|\\))$`, 'i')
  )
  // Judged again with the names back: a restored value can complete or lengthen an id.
  const restored = stage(new RegExp(`${OPEN_ID}$`), judge)
  return {
    push: (piece: string) => restored.push(masked.push(piece)),
    flush: () => restored.push(masked.flush()) + restored.flush()
  }
}

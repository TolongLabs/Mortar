/**
 * The shapes an answer may take: paragraphs, headings, quotes, bulleted, numbered and check lists nested one level,
 * and pipe tables. Anything else stays text. Every piece keeps its offset in the source, so a block keeps its identity
 * while more words arrive.
 */

export type Span = { at: number; text: string }

/** `done` is null for an item with no box. */
export type Item = { at: number; done: boolean | null; lines: Span[]; sub: List[] }
export type List = { kind: 'ul' | 'ol'; at: number; start: number; items: Item[] }

export type Block =
  | { kind: 'p'; at: number; lines: Span[] }
  | { kind: 'quote'; at: number; lines: Span[] }
  | { kind: 'h'; at: number; text: Span }
  | List
  | { kind: 'table'; at: number; head: Span[]; rows: { at: number; end: number; cells: Span[] }[] }

type Line = Span
/** A block still being read: a list also remembers how far in it starts. */
type Open = Exclude<Block, List> | (List & { indent: number })

const BULLET = /^(\s*[-*•][ \t]+)(.*)$/
const NUMBER = /^(\s*(\d{1,3})[.)][ \t]+)(.*)$/
const BOX = /^\[([ xX])\](?:[ \t]+|$)/
const HEADING = /^( {0,3}#{1,4}[ \t]+)(\S.*)$/
const QUOTE = /^( {0,3}>(?:[ \t]|$))(.*)$/
const RULE = /^\s*-{3,}\s*$/
const PIPE = /^\s*\|/
/** A line that so far holds only the start of a marker. */
const HALF_MARKER = /^\s*(?:[-*•#]{1,6}|>|-{3,}|\d{1,3}[.)]?|[-*•][ \t]+\[[ xX]?\]?)\s*$/

/** A row of more pipes than this is not a table a person can read, and stays text. */
const MAX_COLUMNS = 12

const isSeparator = (text: string) => /^[\s|:-]+$/.test(text) && text.includes('-') && text.includes('|')

/** The cells of one pipe line. Text past the header's last column stays in that column, never dropped. */
function cells(line: Line, width?: number): Span[] {
  const found: Span[] = []
  const lead = line.text.indexOf('|') + 1
  let at = line.at + lead
  for (const part of line.text
    .slice(lead)
    .replace(/\|\s*$/, '')
    .split('|')) {
    found.push({ at: at + part.length - part.trimStart().length, text: part.trim() })
    at += part.length + 1
  }
  if (!width) return found
  while (found.length < width) found.push({ at, text: '' })
  if (found.length > width) {
    const rest = found.splice(width - 1)
    found.push({
      at: rest[0]!.at,
      text: rest
        .map((c) => c.text)
        .filter(Boolean)
        .join(' ')
    })
  }
  return found
}

const indent = (text: string) => text.length - text.trimStart().length

/** A list line joins the list it is indented under, one level down at most, or the list of its own kind. */
function addItem(blocks: Open[], line: Line, bullet: RegExpExecArray | null, number: RegExpExecArray | null) {
  const kind = bullet ? 'ul' : 'ol'
  let lead = (bullet ?? number)![1]!.length
  const box = bullet ? BOX.exec(line.text.slice(lead)) : null
  lead += box?.[0].length ?? 0
  const item: Item = {
    at: line.at,
    done: box ? box[1] !== ' ' : null,
    lines: [{ at: line.at + lead, text: line.text.slice(lead) }],
    sub: []
  }
  const start = number ? Number(number[2]) : 1
  const last = blocks[blocks.length - 1]
  const list = last?.kind === 'ul' || last?.kind === 'ol' ? last : null
  if (list && indent(line.text) >= list.indent + 2) {
    const sub = list.items[list.items.length - 1]!.sub
    const under = sub[sub.length - 1]
    if (under?.kind === kind) under.items.push(item)
    else sub.push({ kind, at: line.at, start, items: [item] })
  } else if (list?.kind === kind) list.items.push(item)
  else blocks.push({ kind, at: line.at, start, items: [item], indent: indent(line.text) })
}

/** `partial` is an answer still arriving, or stopped there: its last line may be cut anywhere. */
export function parseAnswer(source: string, partial = false): Block[] {
  const lines: Line[] = []
  let at = 0
  for (const text of source.split('\n')) {
    lines.push({ at, text: text.replace(/\r$/, '') })
    at += text.length + 1
  }
  const tail = lines[lines.length - 1]!
  // A table row shows once its line is complete, and a lone marker not until words follow it.
  if (partial && (!tail.text.trim() || PIPE.test(tail.text) || HALF_MARKER.test(tail.text))) lines.pop()

  const blocks: Open[] = []
  let blank = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!
    if (!line.text.trim() || RULE.test(line.text)) {
      blank = true
      continue
    }
    const last = blocks[blocks.length - 1]
    if (PIPE.test(line.text)) {
      let end = i + 1
      while (end < lines.length && PIPE.test(lines[end]!.text)) end += 1
      const head = cells(line)
      if (end > i + 1 && isSeparator(lines[i + 1]!.text) && head.length <= MAX_COLUMNS) {
        blocks.push({
          kind: 'table',
          at: line.at,
          head,
          rows: lines
            .slice(i + 2, end)
            .map((row) => ({ at: row.at, end: row.at + row.text.length, cells: cells(row, head.length) }))
        })
        i = end - 1
        blank = false
        continue
      }
      // A header whose separator has not arrived yet waits, rather than flashing as text.
      if (partial && end === lines.length && end === i + 1) break
    }
    const heading = HEADING.exec(line.text)
    const quote = QUOTE.exec(line.text)
    const bullet = BULLET.exec(line.text)
    const number = bullet ? null : NUMBER.exec(line.text)
    if (heading) {
      blocks.push({ kind: 'h', at: line.at, text: { at: line.at + heading[1]!.length, text: heading[2]! } })
    } else if (quote) {
      const words = { at: line.at + quote[1]!.length, text: quote[2]! }
      if (!blank && last?.kind === 'quote') last.lines.push(words)
      else if (words.text) blocks.push({ kind: 'quote', at: line.at, lines: [words] })
    } else if (bullet || number) {
      addItem(blocks, line, bullet, number)
    } else if (!blank && (last?.kind === 'ul' || last?.kind === 'ol') && /^\s+/.test(line.text)) {
      const lead = indent(line.text)
      let item = last.items[last.items.length - 1]!
      const under = item.sub[item.sub.length - 1]
      if (under) item = under.items[under.items.length - 1]!
      item.lines.push({ at: line.at + lead, text: line.text.slice(lead) })
    } else if (!blank && last?.kind === 'p') {
      last.lines.push({ at: line.at, text: line.text })
    } else {
      blocks.push({ kind: 'p', at: line.at, lines: [{ at: line.at, text: line.text }] })
    }
    blank = false
  }
  return blocks
}

export type Run = Span & { bold: boolean }

/**
 * Splits a span at its `**` pairs. A pair inside a word stays as typed: dropping it could join a booking id the server
 * refused to name. `open` is the end of an answer still arriving, where half a marker never shows.
 */
export function boldRuns({ at, text }: Span, open = false): Run[] {
  const shown = open ? text.replace(/(?<!\*)\*$/, '') : text
  const runs: Run[] = []
  const add = (from: number, to: number, bold: boolean) => {
    if (to > from) runs.push({ at: at + from, text: shown.slice(from, to), bold })
  }
  let done = 0
  for (const match of shown.matchAll(/(?<![\p{L}\p{N}\p{Pd}])\*\*(?=\S)(.*?[^\s*])\*\*(?![\p{L}\p{N}\p{Pd}])/gu)) {
    add(done, match.index, false)
    add(match.index + 2, match.index + 2 + match[1]!.length, true)
    done = match.index + match[0].length
  }
  const rest = open ? /(?<![\p{L}\p{N}\p{Pd}])\*\*(?=[^\s*]|$)/u.exec(shown.slice(done)) : null
  if (!rest) add(done, shown.length, false)
  else {
    add(done, done + rest.index, false)
    add(done + rest.index + 2, shown.replace(/\*+$/, '').length, true)
  }
  return runs
}

/** The words of a span as runs, with half a marker held back only where the source is still arriving. */
export const runsOf = (span: Span, source: string, partial: boolean) =>
  boldRuns(span, partial && span.at + span.text.length === source.length)

/** What a box says to someone who cannot see it. */
export const boxWord = (done: boolean) => (done ? 'Done' : 'To do')

/** The answer as a person reads it, for Copy and for the one announcement. */
export function readableAnswer(source: string, partial = false): string {
  const inline = (span: Span) =>
    runsOf(span, source, partial)
      .map((run) => run.text)
      .join('')
  const list = ({ kind, start, items }: List, pad: string): string =>
    items
      .map((item, i) => {
        const mark = kind === 'ul' ? '-' : `${start + i}.`
        const box = item.done === null ? '' : `${boxWord(item.done)}: `
        const line = `${pad}${mark} ${box}${item.lines.map(inline).join(' ')}`
        return [line, ...item.sub.map((sub) => list(sub, `${pad}  `))].join('\n')
      })
      .join('\n')
  return parseAnswer(source, partial)
    .map((block) => {
      if (block.kind === 'h') return inline(block.text)
      if (block.kind === 'p' || block.kind === 'quote') return block.lines.map(inline).join('\n')
      if (block.kind === 'table')
        return [block.head, ...block.rows.map((row) => row.cells)].map((row) => row.map(inline).join(', ')).join('\n')
      return list(block, '')
    })
    .join('\n\n')
    .trim()
}

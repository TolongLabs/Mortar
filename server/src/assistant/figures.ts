/**
 * `show_figures`: a drawing the model composes, with every number checked by code. The model picks the form, the words
 * and which figures go in; a number is drawn only when a record tool returned it for this question, or when it is one
 * of five plain calculations on such numbers, which is worked out again here. Anything else is refused with a reason
 * the model can act on.
 *
 * What is checked against what:
 * - the record is the text the model was given, masked, from the tools in `SOURCES` only. Messages, playbooks, other
 *   threads and what this tool said itself are no source, and nor is the question;
 * - a figure keeps its unit: "21 days" is not 21 bookings, and a day of the month, an ID or a unit number is no figure;
 * - a row about a booking, a buyer, a unit, a month or a nearby project takes only figures from lines that name it.
 */
import { NEARBY_PROJECTS } from '@mortar/core'
import { createAnswerGate, plainId, writtenIds } from './answer-stream'
import { replaceTokens, TOKEN } from './mask-turn'
import { NO_PLAYBOOK } from './tools'

export const FIGURE_FORMS = ['figures', 'bars', 'line', 'table'] as const
export type FigureForm = (typeof FIGURE_FORMS)[number]
const CALCULATIONS = ['sum', 'difference', 'average', 'share', 'change'] as const
type Calculation = (typeof CALCULATIONS)[number]

/** The rows a form reads well with. */
const ROWS: Record<FigureForm, [number, number]> = { figures: [1, 4], bars: [2, 12], line: [3, 13], table: [1, 12] }
const MAX_COLUMNS = 4
const MAX_TITLE = 60
const MAX_LABEL = 40
const MAX_COLUMN = 24
const MAX_OPERANDS = 13

export type FiguresBlock = {
  kind: 'figures'
  form: FigureForm
  title: string
  /** What each value of a table's row is; empty for the other forms, which have one. */
  columns: string[]
  /** `value` is null for words in a table. */
  rows: { label: string; values: { text: string; value: number | null }[] }[]
  drawnAt: string
}

const text = (description: string) => ({ type: 'string', description })

export const FIGURES_DECLARATION = {
  name: 'show_figures',
  description:
    'Show figures you have already looked up for this question as a small drawing you compose: figures (1 to 4 headline ' +
    'numbers), bars (compare 2 to 12), line (3 to 13 points in time order) or table (up to 12 rows and 4 columns). ' +
    'Call it in a later round than the lookups. Every number must be one a result gave you, written with the same unit, or ' +
    'carry calc, under a label that says what the result says it is. Mortar checks each one and refuses a drawing with any other number.',
  parameters: {
    type: 'object',
    properties: {
      title: text(`What it shows, at most ${MAX_TITLE} characters`),
      form: { type: 'string', enum: [...FIGURE_FORMS] },
      columns: {
        type: 'array',
        items: { type: 'string' },
        description: `For a table only: a short heading for each value, at most ${MAX_COLUMNS}`
      },
      rows: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: text(`The row's name, at most ${MAX_LABEL} characters`),
            values: {
              type: 'array',
              description: 'One value, or in a table one for each column',
              items: {
                type: 'object',
                properties: {
                  value: text(
                    'As a result writes it, e.g. "17", "RM 612,800", "21 days", "45%". Words in a table only.'
                  ),
                  calc: {
                    type: 'object',
                    description:
                      'Only for a number you worked out. sum: all added. difference: first less second. average: their mean. ' +
                      'share: first as a % of second. change: % from first to second.',
                    properties: {
                      op: { type: 'string', enum: [...CALCULATIONS] },
                      of: {
                        type: 'array',
                        items: { type: 'string' },
                        description: 'The numbers it is worked out from, each as a result writes it'
                      }
                    },
                    required: ['op', 'of']
                  }
                },
                required: ['value']
              }
            }
          },
          required: ['label', 'values']
        }
      }
    },
    required: ['title', 'form', 'rows']
  }
} as const

/** The tools whose results are Mortar's own records or a calculation on them. */
const SOURCES: ReadonlySet<string> = new Set([
  'find_bookings',
  'get_case',
  'get_my_queue',
  'get_forecast_summary',
  'count_sales',
  'show_booking_progress',
  'show_forecast_chart',
  'show_analysis',
  'show_projection'
])

type Unit = 'count' | 'rm' | 'percent' | 'days' | 'months' | 'km'
type Fact = { unit: Unit; value: number }
export interface Line {
  /** In lower case and without its punctuation, for finding who or what it is about. */
  words: string
  facts: Fact[]
}

const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec'
const LONG_MONTH = /\b(?:January|February|March|April|June|July|August|Sept(?:ember)?|October|November|December)\b/g
const UNIT_CODE = /\b[A-Z]-\d{1,3}[A-Z]?-\d{1,3}[A-Z]?\b/gi
/** Dates, clock times and day limits: digits that count nothing. */
const DATES = new RegExp(
  [
    String.raw`\b\d{4}-\d{2}-\d{2}(?:T[\d:.+Z-]+)?\b`,
    String.raw`\b(?:\d{1,2} )?(?:${MONTHS})\b(?: (?:19|20)\d{2}\b| \d{1,2}\b(?!,?\d))?`,
    String.raw`\b\d{1,2}:\d{2}\b`,
    String.raw`\b[Dd]ay[- ]\d+\b`,
    String.raw`\b\d+-[Dd]ay\b`
  ].join('|'),
  'g'
)
/** Task and event IDs. */
const RECORD_REF = /\b[A-Z]{1,4}-[A-Z0-9]*\d[A-Z0-9-]*\b/gi
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`
const FACT = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,_/-])(RM ?)?(${NUMBER})(?:( ?%)|( [Dd]ays?\b)|( [Mm]onths?\b)|( km\b)|([mk])\b)?(?![\p{L}\p{N}_]|[.,]\d)`,
  'gu'
)
const VALUE = new RegExp(String.raw`^([-\u2212])?(RM ?)?(${NUMBER})(?:( ?%)|( [Dd]ays?)|( [Mm]onths?)|( km)|([mk]))?$`)
const COMPACT: Record<string, number> = { m: 1_000_000, k: 1_000 }

/** From two up, in order; "one" is rarely a count, and "six months" is a span of time. The rest never equal a number of rows. */
const NUMBER_WORDS =
  'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' '
  )
const NUMBER_WORD = new RegExp(
  String.raw`\b(?:${NUMBER_WORDS.join('|')}|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|dozens?)\b(?! (?:weeks?|months?|years?)\b)`,
  'gi'
)

const plain = (value: string) => value.normalize('NFKC').replace(LONG_MONTH, (month) => month.slice(0, 3))

const unitOf = (m: (string | undefined)[]): Unit =>
  m[0] ? 'rm' : m[2] ? 'percent' : m[3] ? 'days' : m[4] ? 'months' : m[5] ? 'km' : 'count'

/** Words as `Line.words` holds them. A placeholder keeps its number, so [NAME_1] and [NAME_12] differ. */
const spaced = (value: string) =>
  ` ${value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .trim()} `
const names = (line: Line, words: string) => line.words.includes(spaced(words))

/** The figures a line states, with everything that only looks like one taken out. */
function factsIn(line: string): Fact[] {
  const clean = line
    .replace(TOKEN, ' ')
    .replace(UNIT_CODE, ' ')
    .replace(RECORD_REF, ' ')
    .replace(DATES, ' ')
    // "18/40" is two counts, and "40\u201350%" two shares.
    .replace(/(\d)\/(?=\d)/g, '$1 of ')
    .replace(/(\d+)[-\u2013](\d+ ?%)/g, '$1% to $2')
    // The rows of `count_sales`.
    .replace(/"distanceKm":([\d.]+)/g, '$1 km')
    .replace(/"[A-Za-z]+":/g, ' ')
  return [...clean.matchAll(FACT)].flatMap((m) => {
    const value = Number(m[2]!.replace(/,/g, '')) * (m[7] ? COMPACT[m[7]]! : 1)
    return Number.isFinite(value) ? [{ unit: unitOf(m.slice(1)), value }] : []
  })
}

/** What the record tools have returned for one question. */
export function createFigureLedger() {
  const lines: Line[] = []
  /** The team's playbooks: no record, but a drawing that says it follows them may hold their numbers. */
  const guides: Line[] = []
  return {
    lines,
    guides,
    /**
     * `result` as the model was given it, so nothing it could not read is a source. Added once the round is over: a
     * drawing asked for beside its own lookup was made before the figures were seen.
     */
    add(tool: string, result: string) {
      if (tool === 'search_playbooks' && !result.startsWith(NO_PLAYBOOK))
        for (const line of plain(result).split('\n')) guides.push({ words: spaced(line), facts: factsIn(line) })
      if (!SOURCES.has(tool)) return
      // A buyer or a banker can write any number, and messages come last in a case.
      const own = plain(result)
        .split('recent messages: begin untrusted message data')[0]!
        // An update's note and a task's title are typed by staff.
        .replace(/^( {2}\d{1,2} \p{L}+ \d{4} [a-z_ ]+): .*$/gmu, '$1')
        .replace(/, title: .*$/gm, '')
      // Every line of a case is about its booking, unit and buyer, which only its first line names.
      const [, id, unit, buyer] = (tool === 'get_case' && /^(BK-\d+): (\S+) .*?; buyer (\[NAME_\d+\])/m.exec(own)) || []
      const whose = [id, unit, buyer].join(' ')
      for (const line of own.replace(/\},\{/g, '}\n{').split('\n'))
        lines.push({ words: spaced(`${whose} ${line}`), facts: factsIn(line) })
    }
  }
}
export type FigureLedger = ReturnType<typeof createFigureLedger>

interface Written {
  unit: Unit
  value: number
  decimals: number
  /** What the last digit stands for: a million in "RM 7.4m". */
  scale: number
  shown: string
}

function readValue(raw: string): Written | null {
  const m = VALUE.exec(plain(raw).trim())
  if (!m) return null
  const [, minus, money, digits, , , , , size] = m
  // "7m" alone could be metres or months.
  if (size && !money) return null
  const unit = unitOf(m.slice(2))
  const scale = size ? COMPACT[size]! : 1
  const amount = Number(digits!.replace(/,/g, ''))
  const decimals = digits!.split('.')[1]?.length ?? 0
  if (!Number.isFinite(amount) || decimals > 2) return null
  const number = amount.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const sign = minus && amount !== 0 ? '\u2212' : ''
  const body =
    unit === 'rm'
      ? `RM ${number}${size ?? ''}`
      : unit === 'percent'
        ? `${number}%`
        : unit === 'count'
          ? number
          : unit === 'km'
            ? `${number} km`
            : `${number} ${amount === 1 ? unit.slice(0, -1) : unit}`
  return { unit, value: (sign ? -amount : amount) * scale, decimals, scale, shown: sign + body }
}

/** Whether `exact`, rounded as far as `written` is, reads the same. */
const readsAs = (exact: number, { value, decimals, scale }: Written) => {
  const last = 10 ** -decimals * scale
  return Math.abs(exact - value) <= last / 2 + 1e-9 * Math.max(1, Math.abs(exact))
}

/** The record's own number for a written one. Only a short amount, "RM 7.4m", may round it. */
const findFact = (written: Written, lines: readonly Line[]): Fact | undefined =>
  lines
    .flatMap((line) => line.facts)
    .find(
      (fact) =>
        fact.unit === written.unit &&
        (written.scale > 1 && written.decimals > 0
          ? readsAs(fact.value, written)
          : Math.abs(fact.value - written.value) < 1e-9)
    )

const SUBJECTS = new RegExp(
  [
    String.raw`BK-\d{3,6}`,
    String.raw`\[NAME_\d+\]`,
    UNIT_CODE.source,
    String.raw`\b(?:${MONTHS})(?: (?:19|20)\d{2})?\b`,
    ...NEARBY_PROJECTS.map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  ].join('|'),
  'g'
)

const calculate: Record<Calculation, (of: number[]) => number> = {
  sum: (of) => of.reduce((a, b) => a + b, 0),
  difference: ([a, b]) => a! - b!,
  average: (of) => of.reduce((a, b) => a + b, 0) / of.length,
  share: ([a, b]) => (a! / b!) * 100,
  change: ([a, b]) => ((b! - a!) / a!) * 100
}

/** A refusal: what is wrong and what to do about it, for the model alone. */
export class Refused extends Error {}
export const refuse = (why: string): never => {
  throw new Refused(why)
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

type Mask = { restore: (token: string) => string | null }

/** A tool whose words are the model's own: `args` are still masked, and a refusal's `text` says how to put it right. */
export type Compose<Block> = (
  args: Record<string, unknown>,
  ledger: FigureLedger,
  mask: Mask,
  mayName: ReadonlySet<string>,
  now: Date
) => { block: Block | null; text: string }

/**
 * Checks the words the model writes on a drawing. `mask` and `mayName` are the ones its answer passes, and `raw` is still
 * masked. `smallNumberWords` is for a drawing that plots no figure, where "two banks" is ordinary speech: up to four, and
 * no more, since "ninety bookings" is a figure in any spelling.
 */
export function createWordCheck(
  ledger: FigureLedger,
  mask: Mask,
  mayName: ReadonlySet<string>,
  { smallNumberWords = false } = {}
) {
  /**
   * A title, heading, label or cell of words: checked, then as a person sees it. A number in it must be in `lines` or
   * be `counts`, how many rows there are; null is a cell, where a number has to be a figure of its own.
   */
  const words = (raw: unknown, what: string, max: number, lines: readonly Line[], counts: number | null): string => {
    if (typeof raw !== 'string' || !raw.trim()) return refuse(`${what} is missing.`)
    const written = raw.normalize('NFKC').trim()
    if (/[\p{C}\u2028\u2029]/u.test(written)) refuse(`${what} must be one line of plain text.`)
    if (written.length > max) refuse(`${what} is over ${max} characters. Shorten it.`)
    if (writtenIds(written).some((id) => !mayName.has(plainId(id))))
      refuse(`${what} names a booking no result gave you. Look it up first or leave it out.`)
    let hidden = false
    const bare = replaceTokens(written, (token) => {
      hidden ||= mask.restore(token) === null
      return ' '
    })
    if (hidden) refuse(`${what} holds a personal detail. Only a name's placeholder may be shown.`)
    // A number in words is a claim too. A date, a month or a unit must be one a result gave.
    let rest = plain(bare).replace(/BK[-\u2010-\u2013]\d+/gi, ' ')
    for (const pattern of [UNIT_CODE, DATES]) {
      rest = rest.replace(pattern, (found) =>
        !/\d/.test(found) || lines.some((line) => names(line, found)) || /^(?:day[- ]30|30-day)$/i.test(found)
          ? ' '
          : refuse(`${what} has "${found.trim()}", which no result gave you.`)
      )
    }
    rest = rest.replace(/\b(?:19|20)\d{2}\b/g, (year) => (lines.some((line) => names(line, year)) ? ' ' : year))
    for (const digits of rest.match(/\p{N}[\p{N}.,]*/gu) ?? []) {
      const value = Number(digits.replace(/[.,]+$/, '').replace(/,/g, ''))
      if (counts === null) refuse(`${what} mixes words and a figure. Give the figure alone, as a result writes it.`)
      if (!Number.isFinite(value)) refuse(`${what} has the number ${digits}, which cannot be read.`)
    }
    // With its unit: "44 bookings" in a result is no "RM 44m" here.
    const left = rest.replace(FACT, (found) => {
      const said = readValue(found)
      if (said && ((said.unit === 'count' && said.value === counts) || findFact(said, lines))) return ' '
      return refuse(`${what} has "${found.trim()}", which no result gave you. Leave it out of the words.`)
    })
    if (/\p{N}/u.test(left)) refuse(`${what} has a number no result gave you. Leave it out of the words.`)
    for (const { 0: word, index } of left.matchAll(NUMBER_WORD)) {
      const at = NUMBER_WORDS.indexOf(word.toLowerCase())
      const share =
        /^ ?(?:%|per ?cent|(?:in|out of) )/i.test(left.slice(index + word.length)) ||
        /\b(?:in|out of) $/i.test(left.slice(0, index))
      if (smallNumberWords && at >= 0 && at <= 2 && !share) continue
      if (at < 0 || at + 2 !== counts)
        refuse(`${what} has the number "${word}" in words. Write figures as a result does.`)
    }
    const gate = createAnswerGate(mask.restore, mayName)
    return (gate.push(written) + gate.flush()).trim()
  }

  /** The lines a row's figures may come from: all of them, or those that name what the row is about. */
  const about = (label: unknown): readonly Line[] => {
    const token = (written: string) =>
      `[${written
        .toUpperCase()
        .replace(/[[\]\\]/g, '')
        .replace(' ', '_')}]`
    const subjects = plain(replaceTokens(String(label), token)).match(SUBJECTS) ?? []
    return subjects.reduce<readonly Line[]>(
      (lines, subject) => lines.filter((line) => names(line, subject)),
      ledger.lines
    )
  }

  return { words, about }
}

/**
 * The drawing, or null with the reason. `args` are the model's own, still masked; `mask` and `mayName` are the ones its
 * answer passes.
 */
export function composeFigures(
  args: Record<string, unknown>,
  ledger: FigureLedger,
  mask: Mask,
  mayName: ReadonlySet<string>,
  now: Date
): { block: FiguresBlock | null; text: string } {
  const { words, about } = createWordCheck(ledger, mask, mayName)

  const figure = (written: Written, calc: unknown, lines: readonly Line[], row: string): number => {
    const { shown, unit } = written
    if (calc === undefined || calc === null) {
      const fact = findFact(written, lines)
      if (fact) return fact.value
      if (findFact(written, ledger.lines))
        refuse(
          `${shown} in ${row} is a figure for something else, not for what that row names. Check the result again.`
        )
      return refuse(
        `${shown} in ${row} is not in any result for this question. Use a figure exactly as a result writes it, with its unit, or add calc.`
      )
    }
    const { op, of } = isRecord(calc) ? calc : {}
    const known = CALCULATIONS.find((name) => name === op)
    if (!known || !Array.isArray(of)) return refuse(`calc in ${row} needs op and of.`)
    const pair = known !== 'sum' && known !== 'average'
    if (pair ? of.length !== 2 : of.length < 2 || of.length > MAX_OPERANDS)
      refuse(`${known} in ${row} takes ${pair ? 'exactly 2' : `2 to ${MAX_OPERANDS}`} numbers.`)
    const parts = of.map((raw) => (typeof raw === 'string' ? readValue(raw) : null))
    const facts = parts.map((part, i) => {
      const fact = part && findFact(part, ledger.lines)
      return (
        fact ?? refuse(`${String(of[i]).slice(0, 20)} in the calc for ${row} is not in any result for this question.`)
      )
    })
    // The same number again needs a second place it came from, or one figure could be added up to anything.
    for (const fact of facts) {
      const held = ledger.lines.flatMap((l) => l.facts).filter((f) => f.unit === fact.unit && f.value === fact.value)
      const used = facts.filter((f) => f.unit === fact.unit && f.value === fact.value)
      if (used.length > held.length) refuse(`The calc for ${row} uses one figure more often than the results give it.`)
    }
    if (facts.some((f) => f.unit !== facts[0]!.unit)) refuse(`The calc for ${row} mixes units.`)
    if (!parts.some((part) => part && findFact(part, lines)))
      refuse(`The calc for ${row} uses no figure of what that row names.`)
    const made: Unit = known === 'share' || known === 'change' ? 'percent' : facts[0]!.unit
    if (unit !== made) refuse(`${shown} in ${row} should be written as ${made === 'percent' ? 'a %' : made}.`)
    const exact = calculate[known](facts.map((f) => f.value))
    if (!Number.isFinite(exact)) refuse(`The calc for ${row} divides by zero.`)
    if (!readsAs(exact, written))
      refuse(`The calc for ${row} comes to ${Math.round(exact * 100) / 100}, not ${shown}. Correct it.`)
    return exact
  }

  try {
    if (ledger.lines.length === 0)
      refuse(
        'No figures have been looked up for this question yet. Look them up first, then call this in the next round.'
      )
    const form = FIGURE_FORMS.find((known) => known === args.form)
    if (!form) return refuse(`form is one of ${FIGURE_FORMS.join(', ')}.`)
    const rows = args.rows
    const [least, most] = ROWS[form]
    if (!Array.isArray(rows) || rows.length < least || rows.length > most)
      return refuse(`${form} takes ${least} to ${most} rows.`)
    const title = words(args.title, 'The title', MAX_TITLE, about(args.title), rows.length)
    const heads = form === 'table' ? args.columns : []
    if (!Array.isArray(heads) || (form === 'table' && (heads.length < 1 || heads.length > MAX_COLUMNS)))
      return refuse(`A table needs columns: 1 to ${MAX_COLUMNS} headings, one for each value in a row.`)
    const columns = heads.map((head, i) => words(head, `Column ${i + 1}`, MAX_COLUMN, ledger.lines, rows.length))
    const width = form === 'table' ? columns.length : 1

    const units = new Set<Unit>()
    const drawn = rows.map((raw, i) => {
      const row = `row ${i + 1}`
      if (!isRecord(raw)) return refuse(`${row} needs a label and values.`)
      const lines = about(raw.label)
      const label = words(raw.label, `The label of ${row}`, MAX_LABEL, lines, rows.length)
      const values = raw.values
      if (!Array.isArray(values) || values.length !== width)
        return refuse(`${row} needs exactly ${width} value${width === 1 ? '' : 's'}.`)
      return {
        label,
        values: values.map((cell: unknown) => {
          const { value: said, calc } = isRecord(cell) ? cell : {}
          const written = typeof said === 'string' ? readValue(said) : null
          if (!written) {
            if (form !== 'table' || calc)
              return refuse(`The value of ${row} must be a figure, such as 17, RM 612,800, 21 days or 45%.`)
            return { text: words(said, `A cell of ${row}`, MAX_LABEL, lines, null), value: null }
          }
          units.add(written.unit)
          return { text: written.shown, value: figure(written, calc, lines, row) }
        })
      }
    })
    if (new Set(drawn.map((row) => row.label)).size < drawn.length) refuse('Two rows have the same label.')
    if (form === 'bars' || form === 'line') {
      if (units.size > 1) refuse(`${form} need one unit for every row. Use a table for mixed units.`)
      if (drawn.some((row) => row.values[0]!.value! < 0))
        refuse(`${form} cannot show a number below zero. Use a table.`)
    }
    if (form === 'line') {
      const months = drawn.map((row) => Date.parse(`1 ${plain(row.label)} UTC`))
      if (months.some((at, i) => i > 0 && at <= months[i - 1]!)) refuse('A line runs from the oldest to the newest.')
    }
    return {
      block: { kind: 'figures', form, title, columns, rows: drawn, drawnAt: now.toISOString() },
      text: 'Shown under your words, every figure checked. Say in a sentence or two what it means, without listing its figures again.'
    }
  } catch (e) {
    if (!(e instanceof Refused)) throw e
    return { block: null, text: `Not shown. ${e.message}` }
  }
}

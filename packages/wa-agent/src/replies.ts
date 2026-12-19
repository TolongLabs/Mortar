/**
 * The model never writes a sentence. It names templates, code renders them,
 * and every fact is checked against Mortar's own case text first.
 */

// Restated from `Stage`, `NextAction` and the document names in packages/core/src/types.ts and
// server/src/assistant/tools.ts, with spaces for underscores, as `get_case` prints them.
const STAGES = [
  'booked',
  'loan applied',
  'lo issued',
  'spa signed',
  'loan agreement',
  'disbursed',
  'cancelled',
  'lapsed'
]
const STEPS: Record<string, string> = {
  'request document': 'ask for a document',
  'send documents': 'send the documents',
  'chase banker': 'follow up with the bank',
  'submit another bank': 'try another bank',
  'review financing': 'review the financing',
  'call buyer': 'call you',
  'schedule spa': 'schedule the signing of the sale and purchase agreement',
  'escalate legal': 'pass the matter to the legal team',
  'review release': 'review the release of funds',
  wait: 'wait for the next update'
}
const PARTIES = ['buyer', 'bank', 'solicitor', 'developer']
const PAPERS = ['Payslip', 'EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter', 'Tax Form']

const MAX_ITEMS = 3
const MAX_VALUE = 60

type Ctx = { editRecorded: boolean }
interface Template {
  /** Returns the sentence, or null when the value or the case does not allow it. */
  render(value: string, facts: Facts, ctx: Ctx): string | null
}

/** The header facts of the case: only unindented lines before the message block, so a buyer's words never count. */
interface Facts {
  booking: string[]
  outstanding: string[] | 'none' | null
}

function readFacts(caseText: string): Facts {
  const lines: string[] = []
  for (const line of caseText.split('\n')) {
    if (line.startsWith('recent messages:')) break
    if (!/^\s/.test(line)) lines.push(line)
  }
  // The booking line starts with the booking ID, or with "this booking" once the agent has swapped the ID out.
  const head = /^(?:this booking|BK-\d{1,8}): /
  const first = lines.find((l) => head.test(l))
  const outstandingLine = lines.find((l) => l.startsWith('documents still outstanding: '))
  const rest = outstandingLine?.slice('documents still outstanding: '.length)
  return {
    booking: first ? first.replace(head, '').split('; ') : [],
    outstanding: rest === undefined ? null : rest === 'none' ? 'none' : rest.split(', ')
  }
}

const empty = (value: string) => value === ''
const price = /^RM \d{1,3}(,\d{3})*$/
const date = /^\d{1,2} [A-Z][a-z]{2,3} \d{4}$/

const TEMPLATES: Record<string, Template> = {
  stage: {
    render: (v, f) =>
      STAGES.includes(v) && f.booking.includes(`stage ${v}`) ? `Your booking is at the ${v} stage.` : null
  },
  next_step: {
    render: (v, f) =>
      Object.prototype.hasOwnProperty.call(STEPS, v) && f.booking.includes(`next step: ${v}`)
        ? `The next step is: ${STEPS[v]}.`
        : null
  },
  waiting_on: {
    render: (v, f) =>
      PARTIES.includes(v) && f.booking.some((x) => x.startsWith(`waiting on ${v}:`))
        ? `We are waiting on the ${v}.`
        : null
  },
  papers_missing: {
    render: (v, f) => {
      const labels = v.split(',').map((s) => s.trim())
      if (!Array.isArray(f.outstanding) || new Set(labels).size !== labels.length) return null
      const owed = f.outstanding
      if (!labels.every((l) => PAPERS.includes(l) && owed.includes(l))) return null
      const list = labels.length > 1 ? `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}` : labels[0]
      return `We still need your ${list}.`
    }
  },
  papers_complete: {
    render: (v, f) => (empty(v) && f.outstanding === 'none' ? 'We have all the usual papers we need.' : null)
  },
  price: {
    render: (v, f) => (price.test(v) && f.booking.includes(v) ? `The unit price on file is ${v}.` : null)
  },
  booked_on: {
    render: (v, f) =>
      date.test(v) && f.booking.some((x) => x.startsWith(`booked ${v},`)) ? `Your booking date is ${v}.` : null
  },
  edit_recorded: {
    render: (v, _f, ctx) =>
      empty(v) && ctx.editRecorded === true ? 'Your request is recorded, and a staff member will check it.' : null
  },
  staff_follow_up: { render: (v) => (empty(v) ? 'A staff member will follow up with you.' : null) },
  only_this_booking: { render: (v) => (empty(v) ? 'I can only help with your own booking.' : null) }
}

/** For the system message: what the model may answer and how. No em dash. */
export const TEMPLATE_GUIDE = [
  'Answer with JSON only, nothing before or after it, no markdown:',
  '{"replies":[{"template":"<id>","value":"<string>"}]}',
  `Give 1 to ${MAX_ITEMS} items. A value is at most ${MAX_VALUE} characters. You never write a sentence; the system does.`,
  'Templates (id: what value to give):',
  `stage: one of ${STAGES.join(', ')}`,
  `next_step: one of ${Object.keys(STEPS).join(', ')}`,
  `waiting_on: one of ${PARTIES.join(', ')}`,
  `papers_missing: the missing papers, comma separated, from ${PAPERS.join(', ')}`,
  'papers_complete: empty value',
  'price: the unit price as written in the case, for example RM 550,000',
  'booked_on: the booking date as written in the case, for example 2 Sep 2026',
  'edit_recorded: empty value, only after you used propose_edit',
  'staff_follow_up: empty value, when you are unsure or cannot answer',
  'only_this_booking: empty value, when asked about anything but this booking',
  'Every value must match the case data exactly, or the answer is dropped.'
].join('\n')

/** Null on anything that is not a clean, true, template-only answer. */
export function renderReplies(json: string, caseText: string, ctx: Ctx): string | null {
  if (typeof json !== 'string' || typeof caseText !== 'string' || !isPlain(ctx)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return null
  }
  if (!isPlain(parsed) || Object.keys(parsed).join() !== 'replies') return null
  const items = parsed.replies
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) return null
  const facts = readFacts(caseText)
  const out: string[] = []
  for (const item of items) {
    if (!isPlain(item) || Object.keys(item).sort().join() !== 'template,value') return null
    const { template, value } = item
    if (typeof template !== 'string' || typeof value !== 'string' || value.length > MAX_VALUE) return null
    if (!Object.prototype.hasOwnProperty.call(TEMPLATES, template)) return null
    const sentence = TEMPLATES[template]!.render(value, facts, ctx)
    if (sentence === null) return null
    out.push(sentence)
  }
  return out.join(' ')
}

function isPlain(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

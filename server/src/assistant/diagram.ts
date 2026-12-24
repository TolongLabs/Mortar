/**
 * `show_diagram`: a drawing of steps, owners, dates, causes or priorities. The model says what is in it and how the parts
 * join. Mortar checks every word, lays it out and draws it, so the model never writes SVG or HTML.
 *
 * What is checked against what:
 * - a digit in any word must be in a record tool's result for this question, or in a playbook's when `basis` is
 *   `playbooks`. In a suggested plan, `when` may also hold a date from today on;
 * - `basis` says what the drawing rests on, and is never more than what was looked up.
 */
import { todayInMalaysia } from '@mortar/core'
import { plainId, writtenIds } from './answer-stream'
import { createWordCheck, isRecord, refuse, Refused, type Compose, type FigureLedger, type Line } from './figures'

export const DIAGRAM_FORMS = ['flow', 'lanes', 'timeline', 'map', 'matrix'] as const
export type DiagramForm = (typeof DIAGRAM_FORMS)[number]
export const DIAGRAM_BASES = ['records', 'playbooks', 'plan', 'general'] as const
export type DiagramBasis = (typeof DIAGRAM_BASES)[number]

export type DiagramNode = {
  id: string
  label: string
  /** One short line under the label. */
  note: string | null
  /** For `flow` and `lanes`; `step` in the other forms. */
  shape: 'start' | 'step' | 'decision' | 'end'
  /** How far a step on a real booking or plan has got; null when that says nothing. */
  state: 'done' | 'current' | 'blocked' | 'to_come' | null
  /** One of the block's `lanes`, for `lanes` only. */
  lane: string | null
  /** A date or a time in words, for `timeline` only. */
  when: string | null
  /** The node it hangs from, for `map` only; null for the one root. */
  parent: string | null
  /** The quadrant, for `matrix` only. */
  x: 'low' | 'high' | null
  y: 'low' | 'high' | null
  /** The booking it opens. */
  bookingId: string | null
}

export type DiagramBlock = {
  kind: 'diagram'
  form: DiagramForm
  title: string
  basis: DiagramBasis
  /** For `lanes`: who does the steps, top to bottom. Empty for the other forms. */
  lanes: string[]
  /** For `matrix`: the words at the low and high end of each axis. */
  axes: { x: [string, string]; y: [string, string] } | null
  /** `timeline` and `matrix` keep the model's order; in the others `edges` or `parent` say it. */
  nodes: DiagramNode[]
  /** For `flow` and `lanes`; empty for the other forms. */
  edges: { from: string; to: string; label: string | null }[]
  drawnAt: string
}

export const DIAGRAM_LIMITS = {
  /** The nodes a form reads well with. */
  nodes: { flow: [2, 14], lanes: [3, 14], timeline: [2, 12], map: [3, 18], matrix: [2, 12] },
  edges: 20,
  lanes: 5,
  /** Levels of a `map`, its root included. */
  depth: 4,
  title: 60,
  /** More than the model is asked for (`ASKED`): the drawing wraps, and a few letters over are no reason to refuse. */
  label: 80,
  note: 110,
  lane: 24,
  when: 24,
  edge: 24,
  axis: 24
} as const satisfies { nodes: Record<DiagramForm, readonly [number, number]> } & Record<string, unknown>

/** What the model is asked to keep to, which reads best. */
const ASKED = { label: 48, note: 72 }

const text = (description: string) => ({ type: 'string', description })

export const DIAGRAM_DECLARATION = {
  name: 'show_diagram',
  description:
    'Draw a diagram. You give the parts and how they join; Mortar lays them out and draws them. Forms: flow (steps in ' +
    'order, with decisions and branches), lanes (the same steps, one row for each desk or party, for who does what), ' +
    'timeline (what happened or will happen, in time order), map (one idea broken down: causes, parts, options), ' +
    'matrix (things placed by low or high on two scales, such as urgency and effort). Short labels, one idea in each. ' +
    'A digit is allowed only when a result for this question gave it, so leave digits out of a general diagram, and do ' +
    'not number the steps.',
  parameters: {
    type: 'object',
    properties: {
      form: { type: 'string', enum: [...DIAGRAM_FORMS] },
      title: text(`What it shows, at most ${DIAGRAM_LIMITS.title} characters`),
      basis: {
        type: 'string',
        enum: [...DIAGRAM_BASES],
        description:
          'What it rests on. records: facts looked up for this question. playbooks: the team guidance found with ' +
          'search_playbooks. plan: your suggestion of what to do. general: how it usually works, not from Mortar.'
      },
      lanes: {
        type: 'array',
        items: { type: 'string' },
        description: `For lanes only: who does the steps, at most ${DIAGRAM_LIMITS.lanes}, such as Sales Admin, Buyer, Bank`
      },
      axes: {
        type: 'object',
        description: 'For matrix only: the words at the low and high end of each scale',
        properties: {
          x: { type: 'array', items: { type: 'string' }, description: 'Left end, then right end' },
          y: { type: 'array', items: { type: 'string' }, description: 'Bottom end, then top end' }
        },
        required: ['x', 'y']
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: text('A short id of your own, such as a, b, c'),
            label: text(`At most ${ASKED.label} characters. A decision is a short question`),
            note: text(`Optional: one short line under it, at most ${ASKED.note} characters`),
            shape: { type: 'string', enum: ['start', 'step', 'decision', 'end'], description: 'flow and lanes only' },
            state: {
              type: 'string',
              enum: ['done', 'current', 'blocked', 'to_come'],
              description: 'Only for a real booking or plan: how far this step has got'
            },
            lane: text('lanes only: one of the lanes, written the same'),
            when: text(
              'timeline only: a date a result gave, or words such as Today or Next Week. In a plan, also a date from ' +
                'today on, such as 28 Dec'
            ),
            parent: text('map only: the id it hangs from. The one node with none is the root'),
            x: { type: 'string', enum: ['low', 'high'], description: 'matrix only' },
            y: { type: 'string', enum: ['low', 'high'], description: 'matrix only' },
            bookingId: text('Optional: the booking this part is about, e.g. BK-0042')
          },
          required: ['id', 'label']
        }
      },
      edges: {
        type: 'array',
        description: `flow and lanes only: the arrows, at most ${DIAGRAM_LIMITS.edges}`,
        items: {
          type: 'object',
          properties: {
            from: text('A node id'),
            to: text('A node id'),
            label: text('Optional, such as Yes or No out of a decision')
          },
          required: ['from', 'to']
        }
      }
    },
    required: ['form', 'title', 'basis', 'nodes']
  }
} as const

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const PLAN_DATE = new RegExp(String.raw`\b(\d{1,2}) (${MONTHS.join('|')})\b(?: (\d{4})\b)?`, 'g')
const SHAPES = ['start', 'step', 'decision', 'end'] as const
const STATES = ['done', 'current', 'blocked', 'to_come'] as const
const SIDES = ['low', 'high'] as const
const PER_QUADRANT = 4

/**
 * The dates in `text` a plan may suggest, from today to a year ahead, as lines that vouch for them. One with no year
 * is at most half a year off: "8 Dec" said on 25 December reads as gone.
 */
function planDates(text: string, now: Date): Line[] {
  const today = todayInMalaysia(now)
  const year = Number(today.slice(0, 4))
  const last = `${year + 1}${today.slice(4)}`
  const soon = new Date(Date.parse(today) + 183 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return [...text.matchAll(PLAN_DATE)].flatMap(([found, day, month, written]) => {
    const ahead = (written ? [Number(written)] : [year, year + 1]).some((y) => {
      const at = new Date(Date.UTC(y, MONTHS.indexOf(month!), Number(day)))
      const iso = at.toISOString().slice(0, 10)
      return at.getUTCDate() === Number(day) && iso >= today && iso <= (written ? last : soon)
    })
    return ahead ? [{ words: ` ${found.toLowerCase()} `, facts: [] }] : []
  })
}

const absent = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && !value.trim())
const string = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function draw(
  args: Record<string, unknown>,
  ledger: FigureLedger,
  mask: Parameters<Compose<DiagramBlock>>[2],
  mayName: ReadonlySet<string>,
  now: Date
): DiagramBlock {
  const check = createWordCheck(ledger, mask, mayName, { smallNumberWords: true })
  const form = DIAGRAM_FORMS.find((known) => known === args.form)
  if (!form) return refuse(`form is one of ${DIAGRAM_FORMS.join(', ')}.`)
  let basis = DIAGRAM_BASES.find((known) => known === args.basis)
  if (!basis) return refuse(`basis is one of ${DIAGRAM_BASES.join(', ')}.`)
  if (basis === 'records' && !ledger.lines.length)
    refuse('No records have been looked up for this question. Look them up first, or use the basis general.')
  if (basis === 'playbooks' && !ledger.guides.length)
    refuse('No playbook has been looked up for this question. Search them first, or use the basis general.')

  // A timeline of days still to come that no result gave is a plan, whatever the model called it, and says so.
  if (form === 'timeline' && Array.isArray(args.nodes)) {
    const whens = args.nodes.map((raw) => (isRecord(raw) ? string(raw.when) : ''))
    const ahead = whens.flatMap((when) => planDates(when, now))
    const written = whens.flatMap((when) => [...when.matchAll(PLAN_DATE)])
    const known = (date: Line) => ledger.lines.some((line) => line.words.includes(date.words.trim()))
    if (ahead.length === written.length && ahead.some((date) => !known(date))) basis = 'plan'
  }

  /** `subject` is what the words are about, so a figure for one booking is not put beside another. */
  const words = (raw: unknown, what: string, max: number, subject = ''): string => {
    if (typeof raw !== 'string' && !absent(raw)) refuse(`${what} must be words.`)
    const text = string(raw).normalize('NFKC')
    const dates = basis === 'plan' ? planDates(text, now) : []
    /** The lines that name any one of `ids`, and whatever else `said` is about. */
    const naming = (ids: string[], said: string) =>
      ids.length < 2
        ? check.about(said)
        : ids.flatMap((id) =>
            check.about(ids.reduce((left, other) => (other === id ? left : left.split(other).join(' ')), said))
          )

    // "BK-0042 (6 days), BK-0051 (57 days)": a figure belongs to the bookings named just before it. In "BK-0042 and
    // BK-0051 (6 and 57 days)" that is both.
    const ids = writtenIds(text)
    let from = 0
    let at = 0
    let group: string[] = []
    for (const [i, id] of ids.entries()) {
      at = text.indexOf(id, at) + id.length
      group.push(id)
      const next = i + 1 < ids.length ? text.indexOf(ids[i + 1]!, at) : text.length
      if (ids.length < 2 || !/\d/.test(text.slice(at, next))) continue
      const part = text.slice(from, next)
      check.words(part, what, Infinity, [...naming([...new Set(group)], part), ...dates], -1)
      from = next
      group = []
    }
    const about = ids.length ? text : `${subject} ${text}`
    const found = naming([...new Set(writtenIds(about))], about)
    // `about` hands back every line when nothing is named, and only then can a playbook's figure belong.
    const guides = basis === 'playbooks' && found === ledger.lines ? ledger.guides : []
    return check.words(raw, what, max, [...found, ...guides, ...dates], -1)
  }
  const optional = (raw: unknown, what: string, max: number, subject?: string) =>
    absent(raw) ? null : words(raw, what, max, subject)

  const flows = form === 'flow' || form === 'lanes'
  const title = words(args.title, 'The title', DIAGRAM_LIMITS.title)

  /** Each lane in lower case, to the words a person sees: a name may come as its placeholder in one place only. */
  const lanes = new Map<string, string>()
  const lane = (raw: unknown) => words(raw, 'A lane', DIAGRAM_LIMITS.lane)
  if (form === 'lanes') {
    const listed = Array.isArray(args.lanes) ? args.lanes : refuse('lanes needs a list of who does the steps.')
    for (const raw of listed) lanes.set(lane(raw).toLowerCase(), lane(raw))
    if (new Set(lanes.values()).size > DIAGRAM_LIMITS.lanes) refuse(`lanes takes 2 to ${DIAGRAM_LIMITS.lanes} lanes.`)
  }

  let axes: DiagramBlock['axes'] = null
  if (form === 'matrix') {
    const given = isRecord(args.axes) ? args.axes : {}
    const axis = (side: 'x' | 'y'): [string, string] => {
      const ends = given[side]
      if (!Array.isArray(ends) || ends.length !== 2) return refuse(`axes needs ${side}: the two ends of the scale.`)
      return [
        words(ends[0], `An end of the ${side} axis`, DIAGRAM_LIMITS.axis),
        words(ends[1], `An end of the ${side} axis`, DIAGRAM_LIMITS.axis)
      ]
    }
    axes = { x: axis('x'), y: axis('y') }
  }

  const [least, most] = DIAGRAM_LIMITS.nodes[form]
  const given = args.nodes
  if (!Array.isArray(given) || given.length < least || given.length > most)
    return refuse(`${form} takes ${least} to ${most} nodes.`)
  /** The model's ids to the page's. */
  const ids = new Map<string, string>()
  const records = given.map((raw, i) => {
    if (!isRecord(raw)) return refuse(`Node ${i + 1} needs an id and a label.`)
    const id = string(raw.id)
    if (!id) refuse(`Node ${i + 1} needs an id.`)
    if (ids.has(id)) refuse(`Two nodes have the same id. Give node ${i + 1} its own.`)
    ids.set(id, `n${i + 1}`)
    return raw
  })
  const known = (raw: unknown, what: string) =>
    ids.get(string(raw)) ?? refuse(`${what} names a node that is not there.`)

  const nodes = records.map((raw, i): DiagramNode => {
    const node = `node ${i + 1}`
    let bookingId: string | null = null
    if (!absent(raw.bookingId)) {
      const written = string(raw.bookingId)
      if (writtenIds(written)[0] !== written || !mayName.has(plainId(written)))
        refuse(`The bookingId of ${node} is not a booking a result gave you. Look it up first or leave it out.`)
      bookingId = plainId(written)
    }
    const subject = `${bookingId ?? ''} ${string(raw.label)}`
    const itsLane = form === 'lanes' && !absent(raw.lane) ? lanes.get(lane(raw.lane).toLowerCase()) : null
    if (form === 'lanes' && !itsLane) refuse(`The lane of ${node} is not one of lanes.`)
    let when: string | null = null
    if (form === 'timeline') when = words(raw.when, `The when of ${node}`, DIAGRAM_LIMITS.when, subject)
    let x: DiagramNode['x'] = null
    let y: DiagramNode['y'] = null
    if (form === 'matrix') {
      x = SIDES.find((side) => side === raw.x) ?? refuse(`The x of ${node} is low or high.`)
      y = SIDES.find((side) => side === raw.y) ?? refuse(`The y of ${node} is low or high.`)
    }
    return {
      id: `n${i + 1}`,
      label: words(raw.label, `The label of ${node}`, DIAGRAM_LIMITS.label, subject),
      note: optional(raw.note, `The note of ${node}`, DIAGRAM_LIMITS.note, subject),
      shape: (flows && SHAPES.find((shape) => shape === raw.shape)) || 'step',
      state: STATES.find((state) => state === raw.state) ?? null,
      lane: itsLane ?? null,
      when,
      parent: form === 'map' && !absent(raw.parent) ? known(raw.parent, `The parent of ${node}`) : null,
      x,
      y,
      bookingId
    }
  })

  if (form !== 'lanes' && form !== 'timeline') {
    if (new Set(nodes.map((n) => n.label.toLowerCase())).size < nodes.length)
      refuse('Two nodes have the same label. Say each thing once.')
  }

  const edges: DiagramBlock['edges'] = []
  if (flows) {
    const listed = args.edges
    if (!Array.isArray(listed) || !listed.length || listed.length > DIAGRAM_LIMITS.edges)
      return refuse(`${form} takes 1 to ${DIAGRAM_LIMITS.edges} edges.`)
    for (const [i, raw] of listed.entries()) {
      const edge = `edge ${i + 1}`
      if (!isRecord(raw)) return refuse(`${edge} needs from and to.`)
      const from = known(raw.from, `from of ${edge}`)
      const to = known(raw.to, `to of ${edge}`)
      if (from === to) refuse(`${edge} joins a node to itself.`)
      if (edges.some((e) => e.from === from && e.to === to)) refuse(`${edge} is there twice.`)
      edges.push({ from, to, label: optional(raw.label, `The label of ${edge}`, DIAGRAM_LIMITS.edge) })
    }
    for (const [i, node] of nodes.entries()) {
      if (!edges.some((e) => e.from === node.id || e.to === node.id)) refuse(`No edge joins node ${i + 1}.`)
      const out = edges.filter((e) => e.from === node.id)
      if (node.shape === 'decision' && (out.length < 2 || out.some((e) => !e.label)))
        refuse(`The decision at node ${i + 1} needs at least 2 edges out of it, each with a label.`)
    }
  }

  const used = [...new Set(lanes.values())].filter((lane) => nodes.some((n) => n.lane === lane))
  if (form === 'lanes' && used.length < 2) refuse('lanes needs nodes in at least 2 lanes. Use flow for one.')

  if (form === 'map') {
    if (nodes.filter((n) => !n.parent).length !== 1) refuse('A map has exactly one node with no parent.')
    const parents = new Map(nodes.map((n) => [n.id, n.parent]))
    for (const node of nodes) {
      const path = new Set<string>()
      for (let at: string | null = node.id; at; at = parents.get(at)!) {
        if (path.has(at)) refuse('The parents of a map run in a circle. Each node leads up to the root.')
        path.add(at)
      }
      if (path.size > DIAGRAM_LIMITS.depth) refuse(`A map is at most ${DIAGRAM_LIMITS.depth} levels deep.`)
    }
  }

  if (form === 'matrix' && nodes.some((a) => nodes.filter((b) => a.x === b.x && a.y === b.y).length > PER_QUADRANT))
    refuse(`A quadrant holds at most ${PER_QUADRANT} nodes. Keep the ones that matter.`)

  return { kind: 'diagram', form, title, basis, lanes: used, axes, nodes, edges, drawnAt: now.toISOString() }
}

/** The drawing, or null with a reason the model can act on. `args` are the model's own, still masked. */
export const composeDiagram: Compose<DiagramBlock> = (args, ledger, mask, mayName, now) => {
  try {
    return {
      block: draw(args, ledger, mask, mayName, now),
      text: 'The person sees it. Say in a sentence or two what matters in it, without listing its parts or saying where it is.'
    }
  } catch (e) {
    if (!(e instanceof Refused)) throw e
    return { block: null, text: `Not shown. ${e.message}` }
  }
}

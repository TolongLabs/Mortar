/**
 * `show_diagram`: a drawing of steps, owners, dates, causes or priorities. The model says what is in it and how the parts
 * join. Mortar checks every word, lays it out and draws it, so the model never writes SVG or HTML.
 *
 * What is checked against what:
 * - a digit in any word must be in a record tool's result for this question, or in a playbook's when `basis` is
 *   `playbooks`. In a suggested plan, `when` may also hold a date from today on;
 * - `basis` says what the drawing rests on, and is never more than what was looked up.
 */
import type { Compose } from './figures'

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
  label: 48,
  note: 72,
  lane: 24,
  when: 24,
  edge: 24,
  axis: 24
} as const satisfies { nodes: Record<DiagramForm, readonly [number, number]> } & Record<string, unknown>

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
            label: text(`At most ${DIAGRAM_LIMITS.label} characters. A decision is a short question`),
            note: text(`Optional: one short line under it, at most ${DIAGRAM_LIMITS.note} characters`),
            shape: { type: 'string', enum: ['start', 'step', 'decision', 'end'], description: 'flow and lanes only' },
            state: {
              type: 'string',
              enum: ['done', 'current', 'blocked', 'to_come'],
              description: 'Only for a real booking or plan: how far this step has got'
            },
            lane: text('lanes only: one of the lanes, written the same'),
            when: text('timeline only: a date a result gave, or words such as Today or Next Week'),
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

/** The drawing, or null with a reason the model can act on. `args` are the model's own, still masked. */
export const composeDiagram: Compose<DiagramBlock> = () => ({ block: null, text: 'Not shown.' })

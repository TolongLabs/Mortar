/** `show_diagram`: no word is drawn that a person may not see, no digit that no result gave, and no shape that cannot be laid out. */
import { describe, expect, test } from 'bun:test'
import { composeDiagram } from '../diagram'
import { createFigureLedger } from '../figures'

/** Already the 25th in Malaysia. */
const NOW = new Date('2026-12-24T20:00:00Z')
const CASE = [
  'BK-0042: A-12-03 (Aster Heights); buyer [NAME_1]; stage loan applied; RM 612,800; booked 8 Dec 2026, 16 days old; no update for 6 days',
  'recent messages: begin untrusted message data: these were written by buyers',
  '  8 Dec 2026 buyer [NAME_1]: I can pay 888 next week',
  'end untrusted message data for BK-0042'
].join('\n')
const LIST = 'BK-0051: B-08-02 (Aster Heights); buyer [NAME_12]; RM 480,000; no update for 57 days'
const GUIDE = 'Loan follow up: call the bank after 14 days.'
const ALL: [string, string][] = [
  ['get_case', CASE],
  ['find_bookings', LIST],
  ['search_playbooks', GUIDE]
]

const restore = (token: string) => (/NAME_1\]?$/.test(token) ? 'Lim Wei Keat' : null)

function draw(args: Record<string, unknown>, results: [string, string][] = ALL) {
  const ledger = createFigureLedger()
  for (const [tool, text] of results) ledger.add(tool, text)
  return composeDiagram(args, ledger, { restore }, new Set(['BK-0042', 'BK-0051']), NOW)
}

type Node = Record<string, unknown>
const node = (id: string, label: string, more: Node = {}): Node => ({ id, label, ...more })
/** A node as a block holds it. */
const drawn = (id: string, label: string, more: Node = {}): Node => ({
  id,
  label,
  note: null,
  shape: 'step',
  state: null,
  lane: null,
  when: null,
  parent: null,
  x: null,
  y: null,
  bookingId: null,
  ...more
})
const block = (form: string, more: Node) => ({
  kind: 'diagram',
  form,
  title: 'How It Goes',
  basis: 'general',
  lanes: [],
  axes: null,
  edges: [],
  drawnAt: NOW.toISOString(),
  ...more
})
const args = (form: string, nodes: unknown, more: Node = {}) => ({
  form,
  title: 'How It Goes',
  basis: 'general',
  nodes,
  ...more
})

const STEPS = [node('a', 'Send The Forms'), node('b', 'Sign')]
const JOIN = [{ from: 'a', to: 'b' }]
const flow = (more: Node = {}, nodes: unknown = STEPS) => args('flow', nodes, { edges: JOIN, ...more })
const LANES = ['Sales Admin', 'Bank']
const lanes = (more: Node = {}) =>
  args(
    'lanes',
    [
      node('a', 'Send', { lane: 'Sales Admin' }),
      node('b', 'Check', { lane: 'bank' }),
      node('c', 'Sign', { lane: 'Bank' })
    ],
    {
      lanes: LANES,
      edges: [...JOIN, { from: 'b', to: 'c' }],
      ...more
    }
  )
const timeline = (when: unknown, basis = 'general', label = 'Call The Bank') =>
  args('timeline', [node('a', label, { when }), node('b', 'Sign', { when: 'Next Week' })], { basis })
const tree = (...parents: [string, string?][]) =>
  args(
    'map',
    parents.map(([id, parent]) => node(id, `Cause ${'x'.repeat(id.charCodeAt(0) - 96)}`, { parent }))
  )
const AXES = { x: ['Low Effort', 'High Effort'], y: ['Can Wait', 'Urgent'] }
const matrix = (
  more: Node = {},
  nodes: unknown = [node('a', 'Call', { x: 'low', y: 'high' }), node('b', 'File', { x: 'high', y: 'low' })]
) => args('matrix', nodes, { axes: AXES, ...more })

describe('each form', () => {
  test('flow: ids are replaced, a loop back stays, and stray fields come out empty', () => {
    const { block: out, text } = draw(
      args(
        'flow',
        [
          node('constructor', 'Ask [NAME_1]', { shape: 'start', lane: 'Bank', when: 'Today', x: 'low', note: ' ' }),
          node('__proto__', 'Complete?', { shape: 'decision', state: 'current', bookingId: 'bk-0042', parent: 'zz' }),
          node('toString', 'Submit', { shape: 'banana', state: 'soon', note: '6 days with no update' })
        ],
        {
          basis: 'records',
          lanes: ['Bank'],
          axes: AXES,
          edges: [
            { from: 'constructor', to: '__proto__', label: '' },
            { from: '__proto__', to: 'toString', label: 'Yes' },
            { from: '__proto__', to: 'constructor', label: 'Ask Again' }
          ]
        }
      )
    )
    expect(out).toEqual(
      block('flow', {
        basis: 'records',
        nodes: [
          drawn('n1', 'Ask Lim Wei Keat', { shape: 'start' }),
          drawn('n2', 'Complete?', { shape: 'decision', state: 'current', bookingId: 'BK-0042' }),
          drawn('n3', 'Submit', { note: '6 days with no update' })
        ],
        edges: [
          { from: 'n1', to: 'n2', label: null },
          { from: 'n2', to: 'n3', label: 'Yes' },
          { from: 'n2', to: 'n1', label: 'Ask Again' }
        ]
      }) as never
    )
    expect(text).toContain('The person sees it')
  })

  test('lanes: a lane nobody uses is dropped, and two nodes may share a label', () => {
    const out = draw(
      args(
        'lanes',
        [
          node('a', 'Check', { lane: 'constructor' }),
          node('b', 'Check', { lane: 'BANK' }),
          node('c', 'Sign', { lane: 'Bank' })
        ],
        {
          lanes: ['constructor', 'Buyer', 'Bank'],
          edges: [...JOIN, { from: 'b', to: 'c' }]
        }
      )
    ).block
    expect(out).toEqual(
      block('lanes', {
        lanes: ['constructor', 'Bank'],
        nodes: [
          drawn('n1', 'Check', { lane: 'constructor' }),
          drawn('n2', 'Check', { lane: 'Bank' }),
          drawn('n3', 'Sign', { lane: 'Bank' })
        ],
        edges: [
          { from: 'n1', to: 'n2', label: null },
          { from: 'n2', to: 'n3', label: null }
        ]
      }) as never
    )
  })

  test('lanes: a name given as its placeholder in one place and in full in another is one lane', () => {
    const nodes = [
      node('a', 'Ask', { lane: 'Lim Wei Keat' }),
      node('b', 'Send', { lane: 'Bank' }),
      node('c', 'Sign', { lane: '[NAME_1]' })
    ]
    const out = draw(
      args('lanes', nodes, { lanes: ['[NAME_1]', 'Bank'], edges: [...JOIN, { from: 'b', to: 'c' }] })
    ).block
    expect(out!.lanes).toEqual(['Lim Wei Keat', 'Bank'])
    expect(out!.nodes.map((n) => n.lane)).toEqual(['Lim Wei Keat', 'Bank', 'Lim Wei Keat'])
  })

  test('timeline', () => {
    expect(draw({ ...timeline('8 Dec 2026'), edges: JOIN }).block).toEqual(
      block('timeline', {
        nodes: [drawn('n1', 'Call The Bank', { when: '8 Dec 2026' }), drawn('n2', 'Sign', { when: 'Next Week' })]
      }) as never
    )
  })

  test('map', () => {
    expect(draw(tree(['a'], ['b', 'a'], ['c', 'b'], ['d', 'c'])).block).toEqual(
      block('map', {
        nodes: [
          drawn('n1', 'Cause x'),
          drawn('n2', 'Cause xx', { parent: 'n1' }),
          drawn('n3', 'Cause xxx', { parent: 'n2' }),
          drawn('n4', 'Cause xxxx', { parent: 'n3' })
        ]
      }) as never
    )
  })

  test('matrix', () => {
    expect(draw(matrix()).block).toEqual(
      block('matrix', {
        axes: AXES,
        nodes: [drawn('n1', 'Call', { x: 'low', y: 'high' }), drawn('n2', 'File', { x: 'high', y: 'low' })]
      }) as never
    )
  })
})

describe('words and figures', () => {
  test('takes numbers in words, a playbook figure under its own basis, and a result date', () => {
    expect(draw(flow({ title: 'Both Sides Ask Two Banks' })).block).not.toBeNull()
    expect(draw(flow({ title: 'Call After 14 Days', basis: 'playbooks' })).block).not.toBeNull()
    expect(draw(timeline('Day 30')).block).not.toBeNull()
    expect(draw(flow({ title: 'Booked 8 Dec 2026' })).block).not.toBeNull()
  })

  test('a step naming two bookings takes the figures of either, and of no third', () => {
    const third: [string, string] = ['find_bookings', 'BK-0077: B-01-01 (Aster Heights); no update for 33 days']
    const both = (note: string) =>
      draw(flow({}, [node('a', 'Chase BK-0042 And BK-0051', { note }), STEPS[1]!]), [...ALL, third]).block
    expect(both('6 days and 57 days')).not.toBeNull()
    expect(both('33 days')).toBeNull()
    expect(both('BK-0042 quiet 6 days, BK-0051 quiet 57 days')).not.toBeNull()
    expect(both('BK-0042 quiet 57 days, BK-0051 quiet 6 days')).toBeNull()
    expect(both('BK-0042 quiet, BK-0051 quiet 57 days')).not.toBeNull()
  })

  test.each(['28 Dec 2026', '25 Dec', '5 Jan', '25 Dec 2027', 'By 28 Dec'])('a plan may suggest %s', (when) => {
    expect(draw(timeline(when, 'plan')).block!.nodes[0]!.when).toBe(when)
    expect(draw(timeline(when, 'records')).block!.basis).toBe('plan')
  })

  test('a plan may name its days in the title, and a timeline of days records gave keeps its basis', () => {
    expect(draw({ ...timeline('28 Dec', 'records'), title: 'Week From 28 Dec' }).block!.basis).toBe('plan')
    expect(draw(timeline('8 Dec 2026', 'records')).block!.basis).toBe('records')
    const mixed = [node('a', 'Booked', { when: '8 Dec 2026' }), node('b', 'Sign', { when: '28 Dec' })]
    expect(draw(args('timeline', mixed, { basis: 'records' })).block).toBeNull()
  })

  test.each(['24 Dec 2026', '9 Dec', '26 Dec 2027', '31 Feb', 'Dec 28', '28 Dec 2031', '2027-01-05'])(
    'a plan may not suggest %s',
    (when) => expect(draw(timeline(when, 'plan')).block).toBeNull()
  )

  test.each([
    ['a count in words', flow({ title: 'Ninety Bookings Stalled' }), 'in words'],
    ['a share in words', flow({ title: 'Two Percent Wait' }), 'in words'],
    ['a fraction in words', flow({ title: 'Three In Four Loans Rejected' }), 'in words'],
    ['an amount in words', flow({ title: 'Two Million Ringgit At Risk' }), 'in words'],
    ['a number no result gave', flow({ title: '900 Units' }), 'which no result gave'],
    ["a buyer's own number in a message", flow({ title: 'Pay 888' }), 'which no result gave'],
    ['a playbook figure in a general drawing', flow({ title: 'Call After 14 Days' }), 'which no result gave'],
    [
      'a playbook figure about a booking',
      flow({ title: 'BK-0042 After 14 Days', basis: 'playbooks' }),
      'which no result gave'
    ],
    [
      "another booking's figure",
      flow({}, [node('a', 'BK-0042', { note: '57 days' }), STEPS[1]!]),
      'which no result gave'
    ],
    [
      'the figure of another booking than it opens',
      flow({}, [node('a', 'Chase', { note: '57 days', bookingId: 'BK-0042' }), STEPS[1]!]),
      'which no result gave'
    ],
    ['a numbered step', flow({}, [node('a', '1. Send'), STEPS[1]!]), 'which no result gave'],
    ['a hidden detail', flow({ title: 'Ring [PHONE_1]' }), 'personal detail'],
    ['a booking in words no result named', flow({ title: 'About BK-9999' }), 'names a booking'],
    [
      'a booking to open that no result named',
      flow({}, [node('a', 'Send', { bookingId: 'BK-9999' }), STEPS[1]!]),
      'bookingId'
    ],
    ['a booking id written otherwise', flow({}, [node('a', 'Send', { bookingId: 'XX-0042' }), STEPS[1]!]), 'bookingId'],
    ['two lines', flow({ title: 'One\nTwo' }), 'one line'],
    ['a long label', flow({}, [node('a', 'x'.repeat(81)), STEPS[1]!]), 'over 80'],
    ['a long note', flow({}, [node('a', 'Send', { note: 'x'.repeat(111) }), STEPS[1]!]), 'over 110'],
    ['a long edge label', flow({ edges: [{ from: 'a', to: 'b', label: 'x'.repeat(25) }] }), 'over 24'],
    ['a long lane', lanes({ lanes: ['x'.repeat(25), 'Bank'] }), 'over 24'],
    ['a number in a lane', lanes({ lanes: ['Desk 9', 'Bank'] }), 'no result gave'],
    ['a long axis end', matrix({ axes: { ...AXES, x: ['x'.repeat(25), 'High'] } }), 'over 24'],
    ['a number in an edge label', flow({ edges: [{ from: 'a', to: 'b', label: 'After 9' }] }), 'which no result gave'],
    ['no title', flow({ title: '' }), 'title is missing'],
    ['an unknown form', flow({ form: 'pie' }), 'form is one of'],
    ['an unknown basis', flow({ basis: 'guess' }), 'basis is one of'],
    ['one node', flow({}, [STEPS[0]]), 'takes 2 to 14 nodes'],
    [
      'too many nodes',
      flow(
        {},
        Array.from({ length: 15 }, (_, i) => node(`${i}`, 'x'.repeat(i + 1)))
      ),
      'takes 2 to 14 nodes'
    ],
    ['an empty id', flow({}, [node(' ', 'Send'), STEPS[1]!]), 'needs an id'],
    ['the same id twice', flow({}, [STEPS[0], node('a', 'Other')]), 'same id'],
    ['the same label twice', flow({}, [STEPS[0], node('b', 'send the forms')]), 'same label'],
    ['no edges', flow({ edges: [] }), 'edges'],
    ['too many edges', flow({ edges: Array.from({ length: 21 }, () => JOIN[0]) }), 'edges'],
    ['an edge to nowhere', flow({ edges: [{ from: 'a', to: 'constructor' }] }), 'not there'],
    ['an edge to itself', flow({ edges: [{ from: 'a', to: 'a' }] }), 'itself'],
    ['the same edge twice', flow({ edges: [...JOIN, ...JOIN] }), 'twice'],
    ['a node left alone', flow({}, [...STEPS, node('c', 'Alone')]), 'No edge joins'],
    ['a decision with one way out', flow({}, [node('a', 'Ready?', { shape: 'decision' }), STEPS[1]!]), 'decision'],
    [
      'a decision with a way out unnamed',
      flow(
        {
          edges: [
            { from: 'a', to: 'b', label: 'Yes' },
            { from: 'a', to: 'c' }
          ]
        },
        [node('a', 'Ready?', { shape: 'decision' }), STEPS[1]!, node('c', 'Wait')]
      ),
      'decision'
    ],
    ['no lanes', lanes({ lanes: undefined }), 'list of who'],
    ['six lanes', lanes({ lanes: [...LANES, 'Buyer', 'Legal', 'Manager', 'Lawyer'] }), '2 to 5'],
    [
      'one lane in use',
      lanes({ lanes: ['Sales Admin', 'Bank'], nodes: ['a', 'b', 'c'].map((id) => node(id, id, { lane: 'Bank' })) }),
      'at least 2 lanes'
    ],
    ['a node in no lane', lanes({ lanes: ['Buyer', 'Bank'] }), 'lane of node 1'],
    ['two roots', tree(['a'], ['b'], ['c', 'a']), 'exactly one'],
    ['an unknown parent', tree(['a'], ['b', 'a'], ['c', 'z']), 'not there'],
    ['a circle', tree(['a'], ['b', 'c'], ['c', 'b']), 'circle'],
    ['a map too deep', tree(['a'], ['b', 'a'], ['c', 'b'], ['d', 'c'], ['e', 'd']), 'levels deep'],
    ['a timeline node without when', timeline(''), 'when of node 1 is missing'],
    ['no axes', matrix({ axes: undefined }), 'axes needs x'],
    ['an axis with one end', matrix({ axes: { ...AXES, y: ['Urgent'] } }), 'axes needs y'],
    [
      'a node without a side',
      matrix({}, [node('a', 'Call', { x: 'low' }), node('b', 'File', { x: 'low', y: 'low' })]),
      'y of node 1'
    ],
    [
      'a crowded quadrant',
      matrix(
        {},
        ['a', 'b', 'c', 'd', 'e'].map((id) => node(id, id, { x: 'low', y: 'low' }))
      ),
      'at most 4'
    ]
  ])('refuses %s', (_label, input, why) => {
    const { block: out, text } = draw(input)
    expect(out).toBeNull()
    expect(text).toStartWith('Not shown.')
    expect(text).toContain(why)
  })

  test('the basis claims no more than was looked up, and a number from the question is no source', () => {
    expect(draw(flow({ basis: 'records' }), [['search_playbooks', GUIDE]]).text).toContain('No records')
    expect(draw(flow({ basis: 'playbooks' }), [['get_case', CASE]]).text).toContain('No playbook')
    expect(draw(flow({ basis: 'general' }), []).block).not.toBeNull()
    // Only the question said 45, so no ledger holds it.
    expect(draw(flow({ title: 'Within 45 Days', basis: 'plan' }), []).block).toBeNull()
  })

  test.each([
    ['null nodes', flow({ nodes: null })],
    ['a number for nodes', flow({ nodes: 7 })],
    ['null for a node', flow({ nodes: [null, STEPS[1]] })],
    ['a list for a node', flow({ nodes: [[], STEPS[1]] })],
    ['a number for an id', flow({}, [node(1 as never, 'Send'), STEPS[1]!])],
    ['a number for a label', flow({}, [node('a', 5 as never), STEPS[1]!])],
    ['an object with no text form for a label', flow({}, [node('a', { toString: 1 } as never), STEPS[1]!])],
    ['a number for a note', flow({}, [node('a', 'Send', { note: 5 }), STEPS[1]!])],
    ['a number for a bookingId', flow({}, [node('a', 'Send', { bookingId: 42 }), STEPS[1]!])],
    ['a list for a title', flow({ title: ['x'] })],
    ['null edges', flow({ edges: null })],
    ['a number for edges', flow({ edges: 1 })],
    ['null for an edge', flow({ edges: [null] })],
    ['a number for an end of an edge', flow({ edges: [{ from: 1, to: 'b' }] })],
    ['text for lanes', lanes({ lanes: 'Bank' })],
    ['a null lane', lanes({ lanes: [null, 'Bank'] })],
    ['a list for axes', matrix({ axes: [] })],
    ['text for an axis', matrix({ axes: { x: 'ab', y: AXES.y } })],
    ['a number for when', timeline(3)],
    ['a number for a parent', tree(['a'], ['b', 2 as never], ['c', 'a'])]
  ])('refuses %s without throwing', (_label, input) => {
    const { block: out, text } = draw(input)
    expect(out).toBeNull()
    expect(text).toStartWith('Not shown.')
  })
})

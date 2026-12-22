/** Stop and the proposal path, and what a proposal may hold. */
import { describe, expect, test } from 'bun:test'
import type { Snapshot, StaffProfile } from '@mortar/core'
import type { ActionRecord, Database } from '../../../db/index'
import { createActions } from '../actions'
import { createAssistant } from '../index'

const PROFILE: StaffProfile = { id: 'manager', name: 'Robert Khoo', persona: 'manager' }
const BOOKING = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: { name: 'Raymond Tan Wei Hong', ic: '000000-00-9001', phone: '+60 00-000 9001' },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}
const task = (title: string) => ({
  functionCall: {
    name: 'propose_add_task',
    args: { bookingId: 'BK-9001', title, action: 'call_buyer', ownerRole: 'sales_admin', dueOn: '2026-09-21' }
  }
})

type Step = 'expire' | 'model reply' | 'snapshot' | 'insert' | 'next model call' | 'never'

/** Runs one posted question whose first model turn is `parts`, stopping at `stopAt`. */
async function run(parts: unknown[], stopAt: Step, question = 'Add the tasks on BK-9001') {
  const stop = new AbortController()
  const rows = new Map<string, string>([['other-chat', 'pending']])
  let snapshots = 0
  let rounds = 0
  const db = {
    async snapshot() {
      // The first is the question's own; the second is the proposal's.
      if (++snapshots === 2 && stopAt === 'snapshot') stop.abort()
      return {
        meta: { referenceDate: '2026-09-18' },
        bookings: [BOOKING],
        applications: [],
        events: [],
        tasks: [],
        messages: [],
        extractions: [],
        signals: [],
        nextActions: [],
        playbooks: []
      } as unknown as Snapshot
    },
    actions: {
      async expire() {
        if (stopAt === 'expire') stop.abort()
      },
      async insert({ id }: ActionRecord) {
        rows.set(id, 'pending')
        if (stopAt === 'insert') stop.abort()
      },
      async decide(id: string, _actor: string, decision: string) {
        rows.set(id, decision)
      },
      async finish() {}
    }
  } as unknown as Database
  const assistant = createAssistant({
    db,
    apiKey: 'test',
    actions: createActions(
      db,
      () => new Date('2026-09-18T04:00:00Z'),
      async () => new Response()
    ),
    fetchImpl: (async () => {
      if (++rounds > 1 && stopAt === 'next model call') {
        stop.abort()
        throw new DOMException('aborted', 'AbortError')
      }
      // A reply that was already on its way when Stop landed.
      if (stopAt === 'model reply') stop.abort()
      return Response.json({ candidates: [{ content: { parts: rounds > 1 ? [{ text: 'Done.' }] : parts } }] })
    }) as unknown as typeof fetch
  })
  const response = await assistant({
    req: new Request('http://test/api/assistant', {
      method: 'POST',
      signal: stop.signal,
      body: JSON.stringify({ question, conversation: 'chat' })
    }),
    profile: PROFILE
  })
  const body = (await response.json()) as { actions?: { summary: string }[] }
  const inserted = [...rows].filter(([id]) => id !== 'other-chat').map(([, status]) => status)
  return {
    inserted,
    other: rows.get('other-chat'),
    summaries: body.actions?.map((a) => a.summary) ?? [],
    status: response.status,
    rounds,
    snapshots
  }
}

describe('Stop leaves nothing pending', () => {
  test.each([
    ['while the proposal is being checked', 'snapshot', [task('One')], []],
    ['during the insert', 'insert', [task('One')], ['cancelled']],
    ['just after a proposal', 'next model call', [task('One')], ['cancelled']],
    ['between two proposals', 'insert', [task('One'), task('Two')], ['cancelled']],
    ['after two proposals', 'next model call', [task('One'), task('Two')], ['cancelled', 'cancelled']]
  ] as const)('stopped %s', async (_when, stopAt, parts, expected) => {
    const { inserted, other } = await run([...parts], stopAt)
    expect(inserted).toEqual([...expected])
    expect(other).toBe('pending')
  })

  test.each([
    ['before the first model call', 'expire', [task('One')], 0, 0],
    ['as a reply arrives', 'model reply', [{ text: 'Done.' }], 1, 1],
    ['as a reply with a proposal arrives', 'model reply', [task('One')], 1, 1],
    ['during the insert', 'insert', [task('One')], 1, 2],
    ['during a read tool', 'snapshot', [{ functionCall: { name: 'find_bookings', args: {} } }, task('One')], 1, 2]
  ] as const)('stopped %s, goes no further', async (_when, stopAt, parts, rounds, snapshots) => {
    const stopped = await run([...parts], stopAt)
    expect(stopped).toMatchObject({ status: 503, rounds, snapshots, summaries: [] })
  })

  test('without Stop the proposal waits for the person', async () => {
    expect((await run([task('One')], 'never')).inserted).toEqual(['pending'])
  })
})

describe('what a proposal may hold', () => {
  test.each(['[NAME_99]', 'NAME_99', '[BUYER_1]', '[PHONE_1]', '[IC_1]', '[phone_1]', '[EMAIL_1]'])(
    'a title with %s is refused before it is stored',
    async (token) => {
      const question = 'Add a task on BK-9001 for +60 00-000 9001, IC 000000-00-9001, buyer@example.test'
      const { inserted, summaries } = await run([task(`Call ${token}`)], 'never', question)
      expect(inserted).toEqual([])
      expect(summaries).toEqual([])
    }
  )

  test('a name comes back, and a booking the person may not see does not', async () => {
    const question = 'Add a task on BK-9001 to call Raymond Tan Wei Hong'
    const { summaries } = await run([task('Call [NAME_1] about BK-9001 and bk-9002')], 'never', question)
    expect(summaries).toEqual([
      'Add task "Call Raymond Tan Wei Hong about BK-9001 and [unavailable booking]" for Nurul Aina on BK-9001, due 21 Sep 2026'
    ])
  })
})

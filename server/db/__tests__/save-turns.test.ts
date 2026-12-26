/**
 * The server writes each streamed Mortar AI turn into its saved thread (#758). Real database and real routes, with a
 * scripted model. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, JevService } from '@mortar/core'
import { DEFAULT_PROJECT_SETTINGS, DEMO_PROFILES, FORECAST_CARD_QUESTIONS } from '@mortar/core'
import { createApp } from '../../src/app'
import type { AnalysisBlock } from '../../src/assistant/blocks'
import { createAssistant, type AssistantStreamEvent } from '../../src/assistant/index'
import { createDatabase, type Database } from '../index'
import { applySchema } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'SAVETEST Project'
const OWNER = 'sales-nurul-aina'
/** 00:30 on 16 December in Malaysia. */
const CLOCK = new Date('2026-12-15T16:30:00Z')

interface Turn {
  id: string
  question?: string
  answer?: string
  status?: string
  citations?: string[]
  actions?: { bookingId: string; status: string }[]
  blocks?: ({ kind: string; bookingId?: string } & Record<string, unknown>)[]
  withheld?: boolean
}
type Call = [name: string, args: Record<string, unknown>]
type Reply = (signal: AbortSignal) => Response | Promise<Response>

const event = (e: Record<string, unknown>) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`
const START = { type: 'message_start', message: { content: [] } }
const textEvents = (text: string) => [
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }
]
const ending = (stop: string) => [{ type: 'message_delta', delta: { stop_reason: stop } }, { type: 'message_stop' }]
const sse = (events: Record<string, unknown>[]) => new Response(events.map(event).join(''))

const says =
  (text: string, stop = 'end_turn'): Reply =>
  () =>
    sse([START, ...textEvents(text), { type: 'content_block_stop', index: 0 }, ...ending(stop)])
const calls =
  (...list: Call[]): Reply =>
  () =>
    sse([
      START,
      ...list.flatMap(([name, args], index) => [
        { type: 'content_block_start', index, content_block: { type: 'tool_use', id: `t_${index}`, name, input: {} } },
        { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(args) } },
        { type: 'content_block_stop', index }
      ]),
      ...ending('tool_use')
    ])
/** Writes `text` and then stays open until the request is aborted, or breaks at once when `broken`. */
const halfway =
  (text: string, broken = false): Reply =>
  (signal) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode([START, ...textEvents(text)].map(event).join('')))
          if (!broken) signal.addEventListener('abort', () => controller.error(new Error('aborted')))
        },
        pull(controller) {
          if (broken) controller.error(new Error('the model broke'))
        }
      })
    )

describe.skipIf(!TEST_DATABASE_URL)('saving streamed turns', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const chats = db.chats!
  let replies: Reply[] = []
  let sent: { messages: { role: string; content: unknown }[] }[] = []
  const fetchImpl = (async (_url: unknown, init: RequestInit) => {
    const parsed = JSON.parse(String(init.body)) as {
      output_config?: unknown
      messages: { role: string; content: unknown }[]
    }
    if (parsed.output_config) {
      return Response.json({ content: [{ type: 'text', text: '{"questions":[]}' }], stop_reason: 'end_turn' })
    }
    sent.push(parsed)
    const reply = replies.shift()
    if (!reply) throw new Error('the model was called past its script')
    return reply(init.signal!)
  }) as unknown as typeof fetch
  const assistant = { apiKey: 'test', provider: 'anthropic' as const, fetchImpl }
  const appOn = (database: Database) =>
    createApp({ db: database, jev: {} as JevService, jevAvailable: false, now: () => CLOCK, assistant })
  const app = appOn(db)

  let ip = 0
  const cookies = new Map<string, string>()
  const request = async (method: string, path: string, body?: unknown, profileId = OWNER, on = app) => {
    let cookie = cookies.get(profileId)
    if (!cookie) {
      const res = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
      )
      cookie = res?.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profileId, cookie)
    }
    const res = await on.fetch(
      new Request(`http://test${path}`, {
        method,
        headers: { cookie, 'x-forwarded-for': `10.1.0.${++ip}` },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    )
    return res!
  }
  const stream = (body: Record<string, unknown>, on = app) =>
    request('POST', '/api/assistant/stream', { question: 'What is waiting?', save: true, ...body }, OWNER, on)
  const eventsOf = async (res: Response) =>
    (await res.text())
      .split('\n\n')
      .filter(Boolean)
      .map((chunk) => JSON.parse(chunk.slice(6)) as AssistantStreamEvent)
  const ask = async (body: Record<string, unknown> = {}, on = app) => eventsOf(await stream(body, on))
  /** Reads until the words arrive, then closes the page. */
  const askAndClose = async (body: Record<string, unknown>, after = 'delta') => {
    const reader = (await stream(body)).body!.getReader()
    let seen = ''
    while (!seen.includes(`"type":"${after}"`)) seen += new TextDecoder().decode((await reader.read()).value)
    await reader.cancel()
  }

  const threads = async () =>
    (await sql`select id, day::text as day, booking_id, profile_id from assistant_chats order by created_at, id`) as {
      id: string
      day: string | null
      booking_id: string | null
      profile_id: string
    }[]
  const turnRows = async () =>
    (await sql`select question, answer, status, to_jsonb(booking_ids) as booking_ids
      from assistant_turns order by id`) as {
      question: string
      answer: string
      status: string
      booking_ids: string[]
    }[]
  const savedRow = async () => {
    for (let i = 0; i < 300; i++) {
      const rows = await turnRows()
      if (rows.length > 0) return rows
      await Bun.sleep(10)
    }
    throw new Error('no turn was saved')
  }
  const readThread = async (id: string) =>
    ((await (await request('GET', `/api/assistant/chats/${id}`)).json()) as { turns: Turn[] }).turns

  let unit = 0
  const bookings = async (count: number, buyerName = 'Test Buyer') => {
    const draft = (): BookingDraft => ({
      project: PROJECT,
      unit: `S-${++unit}`,
      priceRm: 600000,
      bookingDate: '2026-09-02',
      buyer: {
        name: buyerName,
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 36,
        grossMonthlyIncomeRm: 8000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: DEMO_PROFILES.find((p) => p.id === OWNER)!.name,
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    })
    const res = await request(
      'POST',
      '/api/bookings/import',
      { bookings: Array.from({ length: count }, draft), reportedBy: 'Robert Khoo', source: 'savetest.csv' },
      'manager'
    )
    expect(res.status).toBe(200)
    return ((await res.json()) as { bookings: { id: string }[] }).bookings.map((b) => b.id)
  }
  const booking = async (buyerName?: string) => (await bookings(1, buyerName))[0]!
  const reassign = async (id: string, to = 'Farah Izzati') => {
    await sql`update bookings set sales_owner = ${to} where id = ${id}`
    db.forgetSnapshot()
  }
  const task = (bookingId: string): Call => [
    'propose_add_task',
    { bookingId, title: 'Call the buyer', action: 'call_buyer', ownerRole: 'sales_admin', dueOn: '2026-12-20' }
  ]

  const clean = async () => {
    await sql`delete from assistant_chats`
    await sql`delete from booking_removals where project = ${PROJECT}`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = 'savetest.csv'`
    db.forgetSnapshot()
  }
  beforeAll(async () => {
    await applySchema(sql)
    await clean()
  })
  beforeEach(async () => {
    replies = []
    sent = []
    await sql`delete from assistant_chats`
  })
  afterAll(async () => {
    await clean()
    await sql.end()
  })

  test('only a streamed question with save: true is saved', async () => {
    // The plain route and Slack's read the model's reply as one JSON body.
    const whole = (): Response =>
      Response.json({ content: [{ type: 'text', text: 'Whole.' }], stop_reason: 'end_turn' })
    replies = [says('One.'), says('Two.'), whole, whole]
    await ask({ save: undefined })
    await ask({ save: 'true' })
    expect((await request('POST', '/api/assistant', { question: 'What is waiting?', save: true })).status).toBe(200)
    // Slack's path, which MCP and WhatsApp never even reach.
    await createAssistant({ db, now: () => CLOCK, ...assistant }).answerAs(
      DEMO_PROFILES.find((p) => p.id === 'manager')!,
      'What is waiting?',
      'slack'
    )
    expect(await threads()).toEqual([])
  })

  test("the server picks the thread: the booking's, or the profile's Today thread of the Malaysian day", async () => {
    const id = await booking()
    const elsewhere = (await chats.ensure('manager', { kind: 'day', day: '2026-12-16' }, CLOCK))!
    replies = [says('About the booking.'), says('About today.')]
    await ask({ bookingId: id, chatId: elsewhere })
    await ask({ chatId: elsewhere })
    // Both were made at one clock tick: the booking's first here.
    const mine = (await threads())
      .filter((t) => t.profile_id === OWNER)
      .sort((a, b) => Number(!a.booking_id) - Number(!b.booking_id))
    expect(mine.map((t) => [t.booking_id, t.day])).toEqual([
      [id, null],
      [null, '2026-12-16']
    ])
    expect((await readThread(mine[0]!.id)).map((t) => t.answer)).toEqual(['About the booking.'])
    expect((await readThread(mine[1]!.id)).map((t) => t.answer)).toEqual(['About today.'])
    expect(await sql`select 1 from assistant_turns where chat_id = ${elsewhere}`).toHaveLength(0)
  })

  test("a thread's next question ends its waiting proposal, whatever page load asks", async () => {
    const id = await booking()
    const propose = async (body: Record<string, unknown>) => {
      replies = [calls(task(id)), says('It is on the card.')]
      const events = await ask(body)
      return events.flatMap((e) => (e.type === 'action' ? [e.action.id] : []))[0]!
    }
    const status = async (action: string) =>
      (await sql`select status from assistant_actions where id = ${action}`)[0]!.status as string
    const today = await propose({ conversation: 'before-refresh' })
    const thread = await propose({ conversation: 'before-refresh', bookingId: id })
    // Another thread is another conversation.
    expect(await status(today)).toBe('pending')
    replies = [says('Done.')]
    await ask({ conversation: 'after-refresh' })
    expect([await status(today), await status(thread)]).toEqual(['expired', 'pending'])
  })

  test('the page is told a turn was kept, and only then', async () => {
    const kept = (events: AssistantStreamEvent[]) => events.filter((e) => e.type === 'saved').length
    replies = [says('One.'), says('Two.'), says('Three.')]
    expect(kept(await ask())).toBe(1)
    expect(kept(await ask({ save: undefined }))).toBe(0)
    const refusing = { ...db, chats: { ...chats, saveTurn: async () => false } } as Database
    expect(kept(await ask({}, appOn(refusing)))).toBe(0)
  })

  test('a finished answer is saved once, complete or cut short', async () => {
    replies = [says('All of it.'), says('Only some', 'max_tokens')]
    await ask()
    await ask()
    expect((await turnRows()).map((t) => [t.status, t.answer])).toEqual([
      ['complete', 'All of it.'],
      ['cut_short', 'Only some This answer was cut short.']
    ])
  })

  test.each([
    ['stopped', false],
    ['failed', true]
  ])('a %s answer keeps the words shown and no proposal or block', async (status, broken) => {
    const id = await booking()
    replies = [calls(['show_buyer_message', { bookingId: id }], task(id)), halfway('The first words are here.', broken)]
    const body = { conversation: 'c1' }
    if (broken) {
      const events = await ask(body)
      expect(events.map((e) => e.type)).toContain('block')
      expect(events.map((e) => e.type)).toContain('action')
    } else await askAndClose(body)
    const rows = await savedRow()
    expect(rows.map((t) => [t.status, t.answer, t.booking_ids])).toEqual([[status, 'The first words are here.', [id]]])
    const [turn] = await readThread((await threads())[0]!.id)
    expect(turn).toMatchObject({ citations: [], actions: [], blocks: [] })
  })

  test("a first-view row left mid-answer keeps its drawing, which was whole before the model's first word", async () => {
    const id = await booking()
    replies = [halfway('The first words are here.')]
    // Its one sentence is checked whole, so no word has streamed yet.
    await askAndClose(
      { question: 'What is next?', bookingId: id, about: { kind: 'next_step', bookingId: id } },
      'block'
    )
    expect((await savedRow()).map((t) => [t.status, t.booking_ids])).toEqual([['stopped', [id]]])
    const [turn] = await readThread((await threads())[0]!.id)
    expect(turn!.blocks).toMatchObject([{ kind: 'next_step', bookingId: id }])
    expect(turn).toMatchObject({ citations: [], actions: [] })
  })

  test("a turn depends on the page's booking, the thread's, every one a tool returned and every one proposed", async () => {
    const [page, own, proposed, typed, ...read] = await bookings(24)
    replies = [calls(...read.map((id): Call => ['get_case', { bookingId: id }]), task(proposed!)), says('Twenty.')]
    const question = `Is ${typed} like this one?`
    await ask({ question, bookingId: own, page: { name: 'Case', bookingId: page }, conversation: 'c1' })
    const [turn] = await turnRows()
    expect(read).toHaveLength(20)
    expect([...turn!.booking_ids].sort()).toEqual([page!, own!, proposed!, typed!, ...read].sort())
  })

  test('an answer from the forecast totals goes with any booking counted in them, shown to the model or not', async () => {
    await clean()
    const ids = await bookings(6)
    // The totals name only a few bookings, and those can be ones another suite left in this database.
    const idsIn = (text: string) => [...new Set(text.match(/\bBK-\d+\b/g))]
    const answer = () => says(`They are ${[...idsIn(JSON.stringify(sent[1]!.messages.slice(-1))), ...ids].join(', ')}.`)
    replies = [calls(['get_forecast_summary', {}]), (signal) => answer()(signal)]
    await ask()
    const named = idsIn(JSON.stringify(sent[1]!.messages.slice(-1)))
    const unnamed = ids.filter((id) => !named.includes(id))
    expect(named.length).toBeGreaterThan(0)
    expect(unnamed.length).toBeGreaterThan(0)
    expect((await turnRows())[0]!.booking_ids).toEqual(expect.arrayContaining(ids))
    const chat = (await threads())[0]!.id
    // Only a booking the model was shown becomes a link.
    expect([...(await readThread(chat))[0]!.citations!].sort()).toEqual(named.sort())

    await reassign(unnamed[0]!)
    expect((await readThread(chat))[0]).toMatchObject({ withheld: true })
  })

  // A total that names no booking stays (docs/decisions/0051-saved-mortar-ai-chats.md).
  test.each<[string, Record<string, unknown>, RegExp]>([
    ['find_bookings', { text: 'savetest', limit: 1 }, /(\d+) booking\(s\) match/],
    ['get_my_queue', { limit: 1 }, /desk has (\d+) booking\(s\)/],
    ['count_sales', {}, /"total\W+(\d+)/],
    ['show_forecast_chart', {}, /across (\d+) eligible/]
  ])('a total from %s stays when a counted booking is lost, and goes with one it named', async (tool, args, total) => {
    await clean()
    const ids = await bookings(4)
    const { referenceDate } = (await db.snapshot()).meta
    if (tool === 'show_forecast_chart') {
      // Only a booking short of its day 30 is in the forecast.
      await sql`update bookings set booking_date = ${referenceDate}::date - 5 where project = ${PROJECT}`
    }
    // A sale is a signed booking, and a buyer's concern puts a booking in the queue.
    const kind = { count_sales: 'spa_signed', get_my_queue: 'buyer_hesitant' }[tool]
    if (kind) {
      for (const id of ids)
        await sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, status, source)
          values (${`EV-${kind}-${id}`}, ${id}, 'sales', ${kind}, '2026-10-01', '2026-10-01', 'Nurul Aina', 'confirmed', 'staff')`
    }
    db.forgetSnapshot()
    // The chart needs a signing history, which this database may not hold.
    const history = { signed: 5, resolved: 10 }
    const on = appOn({
      ...db,
      snapshot: async () => {
        const snapshot = await db.snapshot()
        return {
          ...snapshot,
          forecastModel: {
            version: 1,
            asOf: referenceDate,
            refreshedAt: `${referenceDate}T00:00:00Z`,
            nextRefreshAt: `${referenceDate}T00:00:00Z`,
            groups: {},
            stages: [{ stage: 'booked', ...history }],
            overall: history
          }
        }
      }
    })
    /** Asks for the total and returns it with the bookings the tool named. */
    const askTotal = async () => {
      sent = []
      replies = [calls([tool, args]), says('That is the total.')]
      await ask({}, on)
      const read = JSON.stringify(sent[1]!.messages.slice(-1))
      return { count: Number(total.exec(read)?.[1]), named: [...new Set(read.match(/BK-\d+/g))] }
    }
    const first = await askTotal()
    expect(first.count).toBeGreaterThan(0)
    expect([...(await turnRows())[0]!.booking_ids].sort()).toEqual([...first.named].sort())
    const chat = (await threads())[0]!.id
    const lost = ids.find((id) => !first.named.includes(id))!
    await reassign(lost)
    expect((await readThread(chat))[0]).toMatchObject({ answer: 'That is the total.' })
    // The lost booking was in the total.
    expect((await askTotal()).count).toBe(first.count - 1)

    if (first.named.length > 0) {
      await reassign(first.named[0]!)
      expect((await readThread(chat))[0]).toMatchObject({ withheld: true })
    }
  })

  test("a booking the person may not open is no dependency, even as the page's", async () => {
    const id = await booking()
    await reassign(id)
    replies = [says('Nothing.')]
    await ask({ question: `And ${id}?`, page: { name: 'Case', bookingId: id } })
    expect((await turnRows())[0]!.booking_ids).toEqual([])
  })

  test('a page closed while a finished answer is saved keeps its proposal waiting', async () => {
    const id = await booking()
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let markSaving!: () => void
    const savingStarted = new Promise<void>((resolve) => (markSaving = resolve))
    const slow = appOn({
      ...db,
      chats: {
        ...chats,
        saveTurn: async (...args) => {
          markSaving()
          await gate
          return chats.saveTurn(...args)
        }
      }
    })
    // Booking ids come round again, and proposals outlive their booking.
    await sql`delete from assistant_actions where booking_id = ${id}`
    replies = [calls(task(id)), says('It is on the card.')]
    const reader = (await stream({ conversation: 'c1' }, slow)).body!.getReader()
    const drain = (async () => {
      for (;;) {
        const { done } = await reader.read()
        if (done) break
      }
    })()
    await savingStarted
    await reader.cancel()
    release()
    await drain
    expect((await savedRow())[0]!.status).toBe('complete')
    const proposals = await sql`select status from assistant_actions where booking_id = ${id}`
    expect(proposals.map((p: { status: string }) => p.status)).toEqual(['pending'])
  })

  test('a booking a tool spoke about without writing its id is a dependency', async () => {
    const id = await booking()
    await sql`insert into events (id, booking_id, track, kind, document, status, source, occurred_at, recorded_at, reported_by)
      select ${`EVT-SAVE-`} || d, ${id}, 'loan', 'documents_received', d, 'confirmed', 'staff', ${CLOCK}, ${CLOCK}, 'Nurul Aina'
      from unnest(array['payslip','epf_statement','bank_statement','ic_copy','employment_letter','tax_form']) as d`
    db.forgetSnapshot()
    replies = [calls(['show_buyer_message', { bookingId: id }]), says('Nothing is missing.')]
    const events = await ask()
    expect(events.map((e) => e.type)).not.toContain('block')
    expect((await turnRows())[0]!.booking_ids).toEqual([id])
  })

  test.each([['get_case'], ['show_buyer_message']])(
    'a booking handed over while the model works is a dependency of what %s read',
    async (tool) => {
      const id = await booking()
      await reassign(id)
      replies = [
        async (signal) => {
          await reassign(id, 'Nurul Aina')
          return calls([tool, { bookingId: id }])(signal)
        },
        says('It waits.')
      ]
      await ask()
      expect((await turnRows())[0]!.booking_ids).toEqual([id])
      const chat = (await threads())[0]!.id
      await reassign(id)
      expect((await readThread(chat))[0]).toMatchObject({ withheld: true })
    }
  )

  test('a page closed while the records are read saves nothing', async () => {
    await booking()
    let reading = false
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    let settled!: () => void
    const ended = new Promise<void>((resolve) => (settled = resolve))
    const slow = appOn({
      ...db,
      snapshot: async () => {
        reading = true
        await gate
        setTimeout(settled, 50)
        return db.snapshot()
      }
    })
    const res = await stream({ question: 'Why was Test Buyer rejected?' }, slow)
    while (!reading) await Bun.sleep(5)
    await res.body!.cancel()
    release()
    await ended
    expect(await turnRows()).toEqual([])
  })

  test('two words of a name are a dependency even when many buyers share each word', async () => {
    const wanted = await booking('Zorbex Quillor Ming')
    const nora = await booking('Nora Lina Fixture')
    await bookings(6, 'Zorbex Demo')
    await bookings(6, 'Quillor Demo')
    replies = [says('They differ.')]
    await ask({ question: 'Compare Nora Lina Fixture with Zorbex Quillor' })
    expect((await turnRows())[0]!.booking_ids).toEqual(expect.arrayContaining([wanted, nora]))
  })

  test('a two-letter name in a question is a dependency', async () => {
    const id = await booking('Xq Su Lin')
    replies = [says('The bank said no.')]
    await ask({ question: 'Why was Xq rejected?' })
    expect((await turnRows())[0]!.booking_ids).toContain(id)
  })

  test('every buyer, unit and loosely written ID in a question is a dependency, with no tool called', async () => {
    const siti = await booking('Siti Sample Binti Example')
    const raj = await booking('Raj Demo')
    const [byUnit, byId] = await bookings(2)
    const [{ unit: named }] = await sql`select unit from bookings where id = ${byUnit!}`
    replies = [says('They differ.')]
    await ask({
      question: `Compare siti sample binti example with Raj, ${String(named).toLowerCase()} and ${byId!.replace('-', ' ')}`
    })
    // Demo buyers another file left behind may match too.
    expect((await turnRows())[0]!.booking_ids).toEqual(expect.arrayContaining([siti, raj, byUnit!, byId!]))
  })

  test('a question whose records were never read is not saved: nobody can tell whom it names', async () => {
    const log = spyOn(console, 'error').mockImplementation(() => {})
    let broken = false
    const failing = appOn({
      ...db,
      snapshot: () => (broken ? Promise.reject(new Error('no records')) : db.snapshot())
    })
    broken = true
    await ask({ question: 'Why was Test Buyer rejected?' }, failing)
    log.mockRestore()
    expect(await turnRows()).toEqual([])
  })

  test('the model reads the last 6 openable turns of the saved thread, never the request history', async () => {
    const [kept, lost] = await bookings(2)
    const chat = (await chats.ensure(OWNER, { kind: 'day', day: '2026-12-16' }, CLOCK))!
    const turn = (n: number, bookingId: string) =>
      chats.saveTurn(
        OWNER,
        chat,
        {
          question: `saved question ${n}`,
          answer: `saved answer ${n}`,
          status: 'complete',
          citations: [],
          bookingIds: [bookingId],
          actions: [],
          blocks: []
        },
        CLOCK
      )
    for (let n = 1; n <= 7; n++) await turn(n, kept!)
    // Stopped before its first word: there is nothing of it to send.
    await chats.saveTurn(
      OWNER,
      chat,
      {
        question: 'saved question 9',
        answer: '',
        status: 'stopped',
        citations: [],
        bookingIds: [],
        actions: [],
        blocks: []
      },
      CLOCK
    )
    await turn(8, lost!)
    await reassign(lost!)

    replies = [says('Fresh.'), says('Unsaved.')]
    const history = [{ question: 'posted question', answer: 'posted answer' }]
    await ask({ history })
    const questions = (body: (typeof sent)[number]) => [
      ...(JSON.stringify(body.messages).match(/saved question \d|posted question/g) ?? [])
    ]
    expect(questions(sent[0]!)).toEqual([2, 3, 4, 5, 6, 7].map((n) => `saved question ${n}`))
    // What was sent to the model, the new turn now depends on.
    expect((await turnRows()).slice(-1)[0]!.booking_ids).toEqual([kept])

    await ask({ history, save: false })
    expect(questions(sent[1]!)).toEqual(['posted question'])
  })

  test('the blocks of an answer come back with the thread as they were drawn', async () => {
    const [first, second] = await bookings(2)
    replies = [
      calls(['show_buyer_message', { bookingId: first }], ['show_booking_progress', { bookingId: second }]),
      says('Both are ready.')
    ]
    const drawn = (await ask()).flatMap((e) => (e.type === 'block' ? [e.block] : []))
    expect(drawn.map((b) => b.kind)).toEqual(['buyer_message', 'booking_progress'])
    const [turn] = await readThread((await threads())[0]!.id)
    expect(turn!.blocks).toEqual(drawn as Turn['blocks'])
  })

  test("a saved block's message is scrubbed like the answer", async () => {
    const id = await booking()
    const chat = (await chats.ensure(OWNER, { kind: 'day', day: '2026-12-16' }, CLOCK))!
    const text = 'Call Test Buyer on 012-000 0000 about 000000-00-0001.'
    await chats.saveTurn(
      OWNER,
      chat,
      {
        question: 'What is waiting?',
        answer: text,
        status: 'complete',
        citations: [],
        bookingIds: [id],
        actions: [],
        blocks: [{ kind: 'buyer_message', bookingId: id, en: text, ms: text }]
      },
      CLOCK
    )
    const [turn] = await readThread(chat)
    expect(turn!.answer).toBe('Call Test Buyer on [hidden] about [hidden].')
    expect(turn!.blocks).toEqual([{ kind: 'buyer_message', bookingId: id, en: turn!.answer, ms: turn!.answer }])
  })

  test("a composed drawing's words are scrubbed like the answer, and its checked figures are kept", async () => {
    const chat = (await chats.ensure(OWNER, { kind: 'day', day: '2026-12-16' }, CLOCK))!
    const figures = (title: string, column: string, label: string, note: string) => ({
      kind: 'figures' as const,
      form: 'table' as const,
      title,
      columns: ['Value', column],
      rows: [
        {
          label,
          values: [
            { text: 'RM 123,456,789', value: 123_456_789 },
            { text: note, value: null }
          ]
        }
      ],
      drawnAt: CLOCK.toISOString()
    })
    await chats.saveTurn(
      OWNER,
      chat,
      {
        question: 'Side by side?',
        answer: 'See below.',
        status: 'complete',
        citations: [],
        bookingIds: [],
        actions: [],
        blocks: [figures('Call 012-000 0000', 'On 012-000 0000', 'At 012-000 0000', 'Or 012-000 0000')]
      },
      CLOCK
    )
    const [turn] = await readThread(chat)
    expect(turn!.blocks).toEqual([figures('Call [hidden]', 'On [hidden]', 'At [hidden]', 'Or [hidden]')])
  })

  test('every word of a diagram and a document is scrubbed, and a nested list keeps its indent', async () => {
    const chat = (await chats.ensure(OWNER, { kind: 'day', day: '2026-12-16' }, CLOCK))!
    const blocks = (phone: string) => [
      {
        kind: 'diagram' as const,
        form: 'lanes' as const,
        title: `Title ${phone}`,
        basis: 'general' as const,
        lanes: [`Lane ${phone}`],
        axes: { x: [`Left ${phone}`, `Right ${phone}`], y: [`Low ${phone}`, `High ${phone}`] } as {
          x: [string, string]
          y: [string, string]
        },
        nodes: [
          {
            id: 'n1',
            label: `Label ${phone}`,
            note: `Note ${phone}`,
            shape: 'step' as const,
            state: null,
            lane: `Lane ${phone}`,
            when: `When ${phone}`,
            parent: null,
            x: null,
            y: null,
            bookingId: null
          }
        ],
        edges: [{ from: 'n1', to: 'n1', label: `Edge ${phone}` }],
        drawnAt: CLOCK.toISOString()
      },
      {
        kind: 'document' as const,
        form: 'email' as const,
        title: `Title ${phone}`,
        to: `To ${phone}`,
        subject: `Subject ${phone}`,
        body: `- Call ${phone}\n  - then file it`,
        drawnAt: CLOCK.toISOString()
      }
    ]
    const turn = { status: 'complete' as const, citations: [], bookingIds: [], actions: [] }
    const answer = Array(130).fill('- First of the papers\n  - then this').join('\n\n')
    await chats.saveTurn(OWNER, chat, { ...turn, question: 'Both?', answer, blocks: blocks('012-000 0000') }, CLOCK)
    const [saved] = await readThread(chat)
    expect(saved!.blocks).toEqual(blocks('[hidden]'))
    expect(saved!.answer).toBe(answer)
  })

  test('a drawn block keeps its project and paper, and no number typed into a bank', async () => {
    const id = await booking()
    const chat = (await chats.ensure(OWNER, { kind: 'day', day: '2026-12-16' }, CLOCK))!
    const text = 'Hi Test, for your unit A-12-03 at Taman Test, please send your Payslip.'
    const progress = {
      kind: 'booking_progress' as const,
      bookingId: id,
      steps: [],
      closed: null,
      papers: [
        {
          document: 'payslip' as const,
          state: 'needed' as const,
          banks: ['Test Bank 012-000 0000', 'Test Bank, 12 Jalan Contoh', 'Sri Muda Bank']
        }
      ],
      drawnAt: CLOCK.toISOString()
    }
    await chats.saveTurn(
      OWNER,
      chat,
      {
        question: 'What is waiting?',
        answer: 'See below.',
        status: 'complete',
        citations: [],
        bookingIds: [],
        actions: [],
        blocks: [
          { kind: 'buyer_message', bookingId: id, en: text, ms: 'Unit Lot 12 di 88 Taman Test, sila hantar Payslip.' },
          progress
        ]
      },
      CLOCK
    )
    expect((await turnRows())[0]!.booking_ids).toEqual([id])
    const [message, drawing] = (await readThread(chat))[0]!.blocks!
    expect(message).toMatchObject({ en: text, ms: 'Unit Lot 12 di 88 Taman Test, sila hantar Payslip.' })
    expect(drawing).toMatchObject({
      papers: [{ banks: ['Test Bank [hidden]', 'Test Bank, 12 [hidden]', 'Sri Muda Bank'] }]
    })
  })

  /** Confirmed updates on a booking, in order, each naming its bank's application when it has one. */
  const record = async (id: string, ...kinds: [kind: string, bank?: string][]) => {
    for (const [i, [kind, bank]] of kinds.entries()) {
      const application = bank ? `${id}-${bank}` : null
      if (application) {
        await sql`insert into loan_applications (id, booking_id, bank, banker)
          values (${application}, ${id}, ${bank!}, 'Test Banker') on conflict do nothing`
      }
      const at = new Date(Date.parse('2026-09-03T04:00:00Z') + i * 86_400_000)
      await sql`insert into events (id, booking_id, application_id, track, kind, status, source, occurred_at, recorded_at, reported_by)
        values (${`EVT-SAVE-${id}-${i}`}, ${id}, ${application}, 'loan', ${kind}, 'confirmed', 'staff', ${at}, ${at}, 'Nurul Aina')`
    }
    db.forgetSnapshot()
  }
  const REJECTED: [string, string][] = [
    ['loan_submitted', 'Bank A'],
    ['loan_rejected', 'Bank A']
  ]

  test.each([
    ['nearby_projects' as const, [['spa_signed']] as [string, string?][]],
    ['second_bank' as const, [...REJECTED, ['loan_submitted', 'Bank B'], ['spa_signed']] as [string, string?][]],
    ['second_bank' as const, REJECTED as [string, string?][]],
    ['nearby_bumiputera' as const, [['spa_signed']] as [string, string?][]],
    ['nearby_unit_types' as const, [['spa_signed']] as [string, string?][]]
  ])('%s goes with any booking behind a figure, though its words name none (%j)', async (name, kinds) => {
    const [first, second, unrelated] = await bookings(3)
    await record(first!, ...kinds)
    await record(second!, ...kinds)
    const progress = calls(['show_booking_progress', { bookingId: unrelated }])
    replies = [progress, says('It is booked.'), says('Here it is.')]
    await ask({ question: 'Where does it stand?', save: true })
    const drawn = (await ask({ question: FORECAST_CARD_QUESTIONS[name] })).flatMap((e) =>
      e.type === 'block' ? [e.block] : []
    )
    const chat = (await threads())[0]!.id
    const [older, turn] = await readThread(chat)
    expect(older!.blocks!.map((b) => b.kind)).toEqual(['booking_progress'])
    expect(turn!.blocks).toEqual(drawn as Turn['blocks'])
    expect(drawn.map((b) => b.kind)).toEqual(['analysis'])
    expect((await turnRows())[1]!.booking_ids).toEqual(expect.arrayContaining([first!, second!]))

    await reassign(second!)
    const [still, gone] = await readThread(chat)
    expect(gone).toMatchObject({ withheld: true })
    expect(JSON.stringify(gone)).not.toContain('analysis')
    expect(still!.withheld).toBeUndefined()
  })

  const analysisFrom = async (name: 'nearby_projects' | 'second_bank', on = app) => {
    replies = [says('Here it is.')]
    const events = await ask({ question: FORECAST_CARD_QUESTIONS[name] }, on)
    const [saved] = (await readThread((await threads())[0]!.id))[0]!.blocks!
    return {
      drawn: events.flatMap((e) => (e.type === 'block' && e.block.kind === 'analysis' ? [e.block] : []))[0]!,
      saved: saved as unknown as AnalysisBlock
    }
  }

  test.each([
    ['Aster Heights', 'Aster Heights'],
    ['Aster Heights 012-000 0000', 'Aster Heights [hidden]'],
    ['12 JALAN EXAMPLE', '12 [hidden]'],
    ['Residensi Persiaran Seri Phase Three', 'Residensi [hidden]']
  ])('a saved analysis reads the project name %p as other typed text, and keeps every figure', async (typed, kept) => {
    const [signed] = await bookings(1)
    await record(signed!, ['spa_signed'])
    const named = async (projectName: string) => {
      const snapshot = await db.snapshot()
      const projectSettings = { ...(snapshot.projectSettings ?? DEFAULT_PROJECT_SETTINGS), projectName }
      return { ...snapshot, projectSettings }
    }
    const on = (projectName: string) => appOn({ ...db, snapshot: () => named(projectName) })
    const { drawn, saved } = await analysisFrom('nearby_projects', on(typed))
    expect(drawn.table.rows[0]!.name).toBe(`${typed} (ours)`)
    expect(drawn.takeaway).toContain(`${typed} asks RM`)
    await sql`delete from assistant_chats`
    // What the same records draw for a project of the cleaned name.
    expect(saved).toEqual((await analysisFrom('nearby_projects', on(kept))).drawn)
  })

  test('a saved analysis hides a number typed as a unit, and never a part of another unit or an amount', async () => {
    const units = ['12,345,678', '12345678', '1234567800000000', 'Lot 1', 'Lot 12']
    const ids = await bookings(units.length)
    for (const [i, id] of ids.entries()) {
      await record(id, ...REJECTED)
      await sql`update bookings set unit = ${units[i]!}, price_rm = 12345678 where id = ${id}`
    }
    db.forgetSnapshot()
    const { drawn, saved } = await analysisFrom('second_bank')
    expect(drawn.table.rows.map((row) => row.name).sort()).toEqual([...units].sort())
    expect(drawn.table.rows.map((row) => row.values[1])).toEqual(units.map(() => 'RM 12,345,678'))
    const rows = drawn.table.rows.map((row) => ({ ...row, name: '[hidden]' }))
    expect(saved).toEqual({ ...drawn, table: { ...drawn.table, rows } })
  })

  test.each<[string, string, Reply[]]>([
    ['refuses the question', FORECAST_CARD_QUESTIONS.second_bank, [() => new Response('{}', { status: 500 })]],
    ['breaks part way', FORECAST_CARD_QUESTIONS.second_bank, [halfway('The first words', true)]],
    [
      'breaks after it picked the analysis itself',
      'Which ones were rejected?',
      [calls(['show_analysis', { analysis: 'second_bank' }]), halfway('The first words are here.', true)]
    ]
  ])('an analysis already drawn stays, on the page and saved, when the model %s', async (_, question, script) => {
    await clean()
    const id = await booking()
    await record(id, ...REJECTED)
    replies = script
    const events = await ask({ question })
    const drawn = events.flatMap((e) => (e.type === 'block' ? [e.block] : []))
    expect(drawn.map((b) => b.kind)).toEqual(['analysis'])
    expect(events.map((e) => e.type)).not.toContain('error')
    const words = 'Here is what the records show.'
    expect(events.flatMap((e) => (e.type === 'answer' ? [e.answer.answer] : []))).toEqual([words])
    const [turn] = await readThread((await threads())[0]!.id)
    expect(turn).toMatchObject({ status: 'complete', answer: words, blocks: drawn as Turn['blocks'] })
  })

  describe('a delete and a save, in both orders', () => {
    const removals = [
      { name: 'thread', remove: async () => void (await chats.remove(OWNER, (await threads())[0]!.id)) },
      {
        name: 'booking',
        remove: async (id: string) => void (await db.deleteBooking(id, 'Nurul Aina', CLOCK.toISOString()))
      }
    ]
    const onThread = (name: string, id: string) => (name === 'booking' ? {} : { bookingId: id })

    test.each(removals)('$name deleted mid-answer: the answer arrives and nothing is written', async (c) => {
      const id = await booking()
      replies = [
        calls(['get_case', { bookingId: id }]),
        async () => {
          await c.remove(id)
          return says('Still answered.')(new AbortController().signal)
        }
      ]
      const events = await ask(onThread(c.name, id))
      expect(events.find((e) => e.type === 'answer')).toMatchObject({ answer: { answer: 'Still answered.' } })
      expect(await turnRows()).toEqual([])
      expect((await threads()).filter((t) => t.booking_id === id)).toEqual([])
    })

    test.each(removals)('saved first, then the $name is deleted: the turn goes with it', async (c) => {
      const id = await booking()
      replies = [calls(['get_case', { bookingId: id }]), says('Answered.')]
      await ask(onThread(c.name, id))
      expect(await turnRows()).toHaveLength(1)
      await c.remove(id)
      expect(await turnRows()).toEqual([])
    })
  })

  test('a save the database refuses keeps the answer and logs one fixed line', async () => {
    const spy = spyOn(console, 'error').mockImplementation(() => {})
    await sql`alter table assistant_turns add constraint savetest_refuse check (false) not valid`
    try {
      replies = [says('Secret answer.')]
      const events = await ask({ question: 'secret question' })
      expect(events.map((e) => e.type)).toEqual(['delta', 'answer'])
      expect(spy.mock.calls).toEqual([['chats: save failed', '23514']])
    } finally {
      await sql`alter table assistant_turns drop constraint savetest_refuse`
      spy.mockRestore()
    }
  })

  test('a thread that cannot be opened keeps the answer, logs one fixed line and sends no posted history', async () => {
    const spy = spyOn(console, 'error').mockImplementation(() => {})
    const broken = appOn({
      ...db,
      chats: { ...chats, ensure: () => Promise.reject(new Error('Key (question)=(secret question)')) }
    })
    try {
      replies = [says('Secret answer.')]
      const events = await ask(
        { question: 'secret question', history: [{ question: 'posted question', answer: 'posted answer' }] },
        broken
      )
      expect(events.find((e) => e.type === 'answer')).toBeDefined()
      expect(JSON.stringify(sent[0]!.messages)).not.toContain('posted question')
      expect(spy.mock.calls).toEqual([['chats: could not open the thread']])
    } finally {
      spy.mockRestore()
    }
  })

  test('a database that already holds the table gains the blocks column at the next start', async () => {
    await sql`alter table assistant_turns drop column blocks`
    await applySchema(sql)
    const [column] = await sql`select is_nullable, column_default from information_schema.columns
      where table_schema = current_schema() and table_name = 'assistant_turns' and column_name = 'blocks'`
    expect(column.is_nullable).toBe('NO')
    expect(column.column_default).toContain('[]')
  })
})

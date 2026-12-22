/**
 * #655: count_sales and POST /api/assistant/analyse. Real database; the model is a scripted fake that first picks
 * count_sales arguments (a function call), then writes a takeaway. Every figure must come from the tool's rows.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { NEARBY_PROJECTS as NEARBY, profileFor, scopeSnapshot } from '@mortar/core'
import { createApp, type App } from '../../app'
import type { Database } from '../../../db/index'
import type { RateLimiter } from '../guardrails'
import { createAnalyse, plainTakeaway } from '../analyse'
import { countSales, type SalesRow } from '../tools'
import {
  P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  idOf,
  json,
  makeEnv,
  nameOf,
  reset,
  seedBooking,
  wipeFlow,
  type Env
} from '../../flow/__tests__/flowHarness'

setDefaultTimeout(60_000)

/** What the model answers: its one JSON reply (arguments and takeaway), a raw string, or a failure. */
type Script = { reply: Record<string, unknown> | string | 'throw' | 'status' }

describe.skipIf(!TEST_DATABASE_URL)('count_sales and analyse', () => {
  let env: Env
  let app: App
  const sent: string[] = []
  let script: Script = { reply: { groupBy: ['project'], takeaway: 'ok' } }
  const PHONE = '+60 00-000 4701'
  /** The made-up nearby figures, typed for what these tests read. */
  const NEARBY_PROJECTS = NEARBY as unknown as readonly {
    name: string
    distanceKm: number
    sold: number
    total: number
    bumiputeraSold: number
  }[]

  beforeAll(async () => {
    env = await makeEnv()
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      const body = String(init?.body ?? '')
      sent.push(body)
      if (script.reply === 'throw') throw new Error('network down')
      if (script.reply === 'status') return new Response('{"error":"boom"}', { status: 500 })
      const text = typeof script.reply === 'string' ? script.reply : JSON.stringify(script.reply)
      return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }) as typeof fetch
    app = createApp({
      db: env.db,
      jev: undefined as never,
      jevAvailable: false,
      now: () => env.clock.now,
      assistant: { apiKey: 'test-key', fetchImpl }
    } as Parameters<typeof createApp>[0])
  })
  afterAll(async () => {
    await env.sql`update bookings set bumiputera = null where id like 'B4TEST-%'`.catch(() => {})
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
    sent.length = 0
    script = { reply: { groupBy: ['project'], takeaway: 'ok' } }
  })

  let caller = 0
  const cookies = new Map<string, string>()
  const call = async (profile: string, path: string, body?: unknown) => {
    let cookie = cookies.get(profile)
    if (!cookie) {
      const r = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: profile }) })
      )
      cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profile, cookie)
    }
    const res = await app.fetch(
      new Request(`http://test${path}`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${++caller}` }, // a new caller each time: the per-minute limit is not under test
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    )
    return res!
  }
  const analyse = (question: unknown, profile: string = P.manager) =>
    call(profile, '/api/assistant/analyse', { question })

  /**
   * Seeds `n` signed bookings from `from` (booked is not sold), the first `bumi` of them Bumiputera; `cancelled`
   * more that were signed and then cancelled, so only the cancellation takes them out.
   */
  async function seed(from: number, total: number, bumi: number, cancelled = 0) {
    for (let i = 0; i < total; i++) {
      await seedBooking(env, { n: from + i, stage: 'spa_signed' })
      await env.sql`update bookings set bumiputera = ${i < bumi} where id = ${idOf(from + i)}`
    }
    for (let i = 0; i < cancelled; i++) {
      const n = from + total + i
      await seedBooking(env, { n, stage: 'cancelled' })
      await env.sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, verified_by, status, source)
        select ${`${idOf(n)}-SPA`}, booking_id, 'legal', 'spa_signed', occurred_at - interval '1 day', recorded_at - interval '1 day', reported_by, verified_by, 'confirmed', 'staff'
        from events where booking_id = ${idOf(n)} and kind = 'cancelled'`
      await env.sql`update bookings set bumiputera = true where id = ${idOf(n)}`
    }
  }
  const snapshot = () => env.db.snapshot()
  const ours = (rows: ReturnType<typeof countSales>['rows']) => rows.filter((r) => r.distanceKm === null)
  const sum = (rows: { sold: number }[]) => rows.reduce((n, r) => n + r.sold, 0)

  describe('countSales (AC1)', () => {
    test('groups our bookings by Bumiputera, counting only bookings that are not cancelled or lapsed', async () => {
      const before = ours(countSales(await snapshot(), { groupBy: ['bumiputera'] }).rows)
      const yes0 = before.find((r) => r.bumiputera === true)?.sold ?? 0
      const no0 = before.find((r) => r.bumiputera === false)?.sold ?? 0
      await seed(1, 5, 3, 2)
      const after = ours(countSales(await snapshot(), { groupBy: ['bumiputera'] }).rows)
      expect((after.find((r) => r.bumiputera === true)?.sold ?? 0) - yes0).toBe(3)
      expect((after.find((r) => r.bumiputera === false)?.sold ?? 0) - no0).toBe(2)
      for (const r of after) expect(r.total).toBeGreaterThanOrEqual(r.sold)
    })

    test('grouped by project: one row for us, one per nearby project with the sample figures', async () => {
      await seed(1, 4, 1)
      const rows = countSales(await snapshot(), { groupBy: ['project'] }).rows
      expect(ours(rows)).toHaveLength(1)
      expect(ours(rows)[0]!.sold).toBeGreaterThanOrEqual(4)
      for (const p of NEARBY_PROJECTS) {
        const row = rows.find((r) => r.project === p.name)!
        expect(row).toMatchObject({ distanceKm: p.distanceKm, sold: p.sold })
        expect(row.total).toBeGreaterThanOrEqual(row.sold)
      }
      expect(rows).toHaveLength(1 + NEARBY_PROJECTS.length)
    })

    test('the nearby projects split into Bumiputera and the rest from their own sample figures', async () => {
      const rows = countSales(await snapshot(), { groupBy: ['bumiputera'], withinKm: 5 }).rows
      for (const p of NEARBY_PROJECTS) {
        const mine = rows.filter((r) => r.project === p.name)
        expect(mine.find((r) => r.bumiputera === true)?.sold).toBe(p.bumiputeraSold)
        expect(mine.find((r) => r.bumiputera === false)?.sold).toBe(p.sold - p.bumiputeraSold)
      }
    })

    test('within a distance keeps only the projects that near, and ignores a distance that is not a positive number', async () => {
      const names = async (withinKm: unknown) =>
        countSales(await snapshot(), { groupBy: ['project'], withinKm })
          .rows.filter((r) => r.distanceKm !== null)
          .map((r) => r.project)
          .sort()
      expect(await names(5)).toEqual(NEARBY_PROJECTS.map((p) => p.name).sort())
      expect(await names(2)).toEqual(['Kelisa Walk', 'Meranti Row'])
      expect(await names(0.5)).toEqual(['Meranti Row'])
      expect(await names(0.1)).toEqual([])
      for (const bad of [0, -3, 'five', null, undefined, NaN])
        expect(await names(bad)).toHaveLength(NEARBY_PROJECTS.length)
    })

    test('by unit type: only our own bookings, every sold booking in exactly one type', async () => {
      await seed(1, 4, 0)
      const snap = await snapshot()
      const rows = countSales(snap, { groupBy: ['unit_type'] }).rows
      expect(rows.length).toBeGreaterThan(0)
      for (const r of rows) {
        expect(typeof r.unitType).toBe('string')
        expect(r.distanceKm).toBeNull()
      }
      const byProject = ours(countSales(snap, { groupBy: ['project'] }).rows)
      expect(sum(rows)).toBe(sum(byProject))
    })

    test('an unknown or missing groupBy counts by project', async () => {
      const snap = await snapshot()
      const plain = countSales(snap, { groupBy: ['project'] }).rows
      for (const bad of [undefined, [], ['evil'], 'project', 7, null])
        expect(countSales(snap, { groupBy: bad }).rows).toEqual(plain)
    })

    test('sees only the bookings this desk may open', async () => {
      await seed(1, 3, 3)
      const manager = ours(
        countSales(scopeSnapshot(await snapshot(), profileFor(P.manager)!), { groupBy: ['project'] }).rows
      )
      const other = ours(
        countSales(scopeSnapshot(await snapshot(), profileFor(P.farah)!), { groupBy: ['project'] }).rows
      )
      expect(sum(manager)).toBeGreaterThanOrEqual(3)
      expect(sum(other)).toBeLessThan(sum(manager))
    })
  })

  describe('analyse (AC3, tool numbers only)', () => {
    const rowOf = (table: { rows: (string | number)[][] }, project: string) => table.rows.find((r) => r[0] === project)

    test('the table and chart show the tool numbers, never the numbers the model wrote', async () => {
      await seed(1, 5, 3)
      script = {
        reply: {
          groupBy: ['bumiputera'],
          withinKm: 5,
          takeaway: 'We sold 999 Bumiputera units and Meranti Row sold 5000.'
        }
      }
      const res = await analyse('How many Bumiputera units have we sold compared with competitors within 5 km?')
      expect(res.status).toBe(200)
      const body = await json(res)
      expect(body.source).toBe('ai')
      expect(body.sample).toBe(true)
      // A takeaway whose numbers are not in the table is not shown: the plain sentence stands in.
      expect(body.takeaway).not.toMatch(/\b999\b|\b5000\b/)
      expect(body.takeaway.length).toBeGreaterThan(5)
      const wanted = countSales(await snapshot(), { groupBy: ['bumiputera'], withinKm: 5 }).rows.filter(
        (r) => r.bumiputera
      )
      const table = JSON.stringify(body.table.rows)
      const chart = JSON.stringify(body.chart)
      expect(table).not.toMatch(/\b999\b|\b5000\b/)
      expect(chart).not.toMatch(/\b999\b|\b5000\b/)
      for (const r of wanted) {
        const row = rowOf(body.table, r.project)
        expect(row, r.project).toBeDefined()
        expect(row).toContain(r.sold)
        expect(row).toContain(r.total)
      }
      for (const p of NEARBY_PROJECTS) expect(rowOf(body.table, p.name)).toContain(p.bumiputeraSold)
      expect(body.chart.map((c: { label: string }) => c.label).sort()).toEqual(wanted.map((r) => r.project).sort())
    })

    test('the table follows the arguments the model picked, with the distance applied', async () => {
      script = { reply: { groupBy: ['project'], withinKm: 2, takeaway: 'Two projects are close.' } }
      const body = await json(await analyse('Who is within 2 km?'))
      const names = body.table.rows.map((r: (string | number)[]) => r[0])
      expect(names).toContain('Meranti Row')
      expect(names).toContain('Kelisa Walk')
      expect(names).not.toContain('Tanah Hijau')
      expect(body.chart.length).toBe(body.table.rows.length)
    })

    test('the rows-built lead always comes first; the model sentence follows only when it holds no digit', async () => {
      const mer = NEARBY_PROJECTS.find((p) => p.name === 'Meranti Row')!
      const good = 'Meranti Row has sold the most Bumiputera units.'
      script = { reply: { groupBy: ['bumiputera'], withinKm: 5, takeaway: good } }
      const kept = await json(await analyse('Compare Bumiputera sales'))
      const [lead, second, ...rest] = kept.takeaway.split('\n')
      expect(lead).toMatch(/\d+ of \d+ sold units are Bumiputera \(\d+%\)/)
      expect(second).toBe(good)
      expect(rest).toEqual([])
      // Even a number that is in the rows is refused: the takeaway must hold no numbers.
      const bad = `Meranti Row has sold ${mer.bumiputeraSold} Bumiputera units.`
      script = { reply: { groupBy: ['bumiputera'], withinKm: 5, takeaway: bad } }
      const dropped = await json(await analyse('Compare Bumiputera sales'))
      expect(dropped.takeaway.split('\n')).toEqual([lead])
      expect(dropped.takeaway).not.toContain(bad)
      expect(dropped.takeaway).not.toMatch(new RegExp(`\\b${mer.bumiputeraSold}\\b`))
      expect(dropped.table.rows.length).toBeGreaterThan(0)
    })

    test('a model sentence with no numbers follows the lead as its second line', async () => {
      const sentence = 'Meranti Row is the closest and has sold the most.'
      script = { reply: { groupBy: ['project'], takeaway: sentence } }
      const lines = (await json(await analyse('Who sold most?'))).takeaway.split('\n')
      expect(lines).toHaveLength(2)
      expect(lines[0]).toMatch(/units sold/)
      expect(lines[0]).toMatch(/\d/)
      expect(lines[1]).toBe(sentence)
    })

    test('the lead is the same wherever the model sentence is kept or dropped', async () => {
      script = { reply: { groupBy: ['project'], takeaway: 'Short and plain.' } }
      const withSentence = (await json(await analyse('Counts'))).takeaway.split('\n')[0]
      script = { reply: { groupBy: ['project'], takeaway: 'We sold 4242 units.' } }
      const without = (await json(await analyse('Counts'))).takeaway.split('\n')[0]
      expect(withSentence).toBe(without)
    })

    test('the replacement sentence is built from the rows: every number in it is in the table, and it is the same for the same rows', async () => {
      await seed(1, 3, 2)
      script = { reply: { groupBy: ['project'], takeaway: 'We sold 4242 units.' } }
      const a = await json(await analyse('Counts'))
      const b = await json(await analyse('Counts'))
      expect(a.takeaway).toBe(b.takeaway)
      expect(a.takeaway).not.toContain('4242')
      const inTable = new Set(
        a.table.rows.flatMap((r: (string | number)[]) => r.flatMap((c) => String(c).match(/\d[\d,]*(?:\.\d+)?/g) ?? []))
      )
      const numbers = (a.takeaway.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) as string[]
      expect(numbers.length).toBeGreaterThan(0)
      for (const n of numbers) expect(inTable.has(n.replace(/,$/, '')), `${n} must be a number in the table`).toBe(true)
    })

    test('the replacement sentence follows the rows: more bookings of ours change our figure in it', async () => {
      script = { reply: { groupBy: ['project'], takeaway: 'We sold 4242 units.' } }
      const before = await json(await analyse('Counts'))
      await seed(1, 4, 0)
      const after = await json(await analyse('Counts'))
      expect(after.takeaway).not.toBe(before.takeaway)
      expect(after.takeaway).not.toContain('4242')
    })

    test('the replacement for a project count names our figure and the highest nearby project with its figure', async () => {
      await seed(1, 3, 1)
      script = { reply: { groupBy: ['project'], takeaway: 'We sold 4242 units.' } }
      const body = await json(await analyse('Counts'))
      const ourSold = body.table.rows.find((r: (string | number)[]) => r[1] === '0 km')[2]
      const top = [...NEARBY_PROJECTS].sort((a, b) => b.sold - a.sold || (a.name < b.name ? -1 : 1))[0]!
      expect(body.takeaway).toContain(`${ourSold} units sold`)
      expect(body.takeaway).toContain(top.name)
      expect(body.takeaway).toContain(String(top.sold))
    })

    test('the replacement for a Bumiputera count gives our share and the highest nearby share, rounded', async () => {
      await seed(1, 4, 1)
      script = { reply: { groupBy: ['bumiputera'], withinKm: 5, takeaway: 'We sold 4242 units.' } }
      const body = await json(await analyse('Counts'))
      const share = (sold: number, total: number) => Math.round((sold / total) * 100)
      const top = NEARBY_PROJECTS.map((p) => ({ name: p.name, pct: share(p.bumiputeraSold, p.sold) })).sort(
        (a, b) => b.pct - a.pct || (a.name < b.name ? -1 : 1)
      )[0]!
      expect(body.takeaway).toContain(`${top.name} is highest at ${top.pct}%`)
      expect(body.takeaway).toMatch(/\d+ of \d+ sold units are Bumiputera \(\d+%\)/)
    })

    test.each([[5], [2], [0.5]])(
      'the nearby average in a Bumiputera lead is the simple mean of each nearby project share, rounded (within %p km)',
      async (km) => {
        script = { reply: { groupBy: ['bumiputera'], withinKm: km, takeaway: 'We sold 4242 units.' } }
        const lead = (await json(await analyse('Counts'))).takeaway.split('\n')[0] as string
        const shares = NEARBY_PROJECTS.filter((p) => p.distanceKm <= km).map((p) => (p.bumiputeraSold / p.sold) * 100)
        const mean = Math.round(shares.reduce((a, b) => a + b, 0) / shares.length)
        expect(lead).toContain(`Nearby projects average ${mean}%`)
      }
    )

    test.each([
      [5, 43], // shares 45.4, 46.8 and 35.6 average 42.6
      [2, 46], // 45.4 and 46.8 average 46.1
      [0.5, 45] // the one nearby project
    ])('with the made-up sample figures the nearby Bumiputera average within %p km reads %p%%', async (km, average) => {
      script = { reply: { groupBy: ['bumiputera'], withinKm: km, takeaway: 'We sold 4242 units.' } }
      const lead = (await json(await analyse('Counts'))).takeaway.split('\n')[0] as string
      expect(lead).toContain(`Nearby projects average ${average}%`)
    })

    test('the nearby average in a project lead is the simple mean of the nearby figures, rounded', async () => {
      script = { reply: { groupBy: ['project'], takeaway: 'We sold 4242 units.' } }
      const lead = (await json(await analyse('Counts'))).takeaway.split('\n')[0] as string
      const mean = Math.round(NEARBY_PROJECTS.reduce((a, p) => a + p.sold, 0) / NEARBY_PROJECTS.length)
      expect(lead).toContain(`Nearby projects average ${mean}`)
    })

    test('says which bookings and projects it counted, and calls none of them sample', async () => {
      const body = await json(await analyse('Anything'))
      expect(body.dataUsed).toMatch(/^Our bookings, and the nearby projects( \(within \d+ km\))?\.$/)
      expect(body.sample).toBe(true)
    })

    test('only the masked question reaches the model: no name, IC or phone (masked question)', async () => {
      await seedBooking(env, { n: 40 })
      await analyse(`How many did ${nameOf(40)} (IC ${icOf(40)}, ${PHONE}) buy compared with competitors?`)
      expect(sent.length).toBeGreaterThan(0)
      const all = sent.map((b) => decodeURIComponent(b)).join('\n')
      for (const secret of [nameOf(40), 'Number40', icOf(40), PHONE]) expect(all).not.toContain(secret)
    })

    test.each([
      ['text that is not JSON', 'Sure, we sold 999 units.'],
      ['no arguments', { takeaway: 'x' }],
      ['an unknown group', { groupBy: ['evil'], takeaway: 'x' }],
      ['a distance that is not a number', { groupBy: ['project'], withinKm: 'far', takeaway: 'x' }],
      ['no takeaway', { groupBy: ['project'] }],
      ['a takeaway that is far too long', { groupBy: ['project'], takeaway: 'x'.repeat(2000) }]
    ])('a reply with %s gives a plain error and no table, never made-up figures', async (_name, reply) => {
      script = { reply }
      const res = await analyse('Counts please')
      expect(res.status).toBeGreaterThanOrEqual(400)
      const body = await json(res)
      expect(typeof body.error).toBe('string')
      expect(body.table).toBeUndefined()
      expect(JSON.stringify(body)).not.toContain('999')
    })

    test.each([['throw'], ['status']] as const)(
      'a model that fails (%s) gives an error and no table, never made-up figures',
      async (reply) => {
        script = { reply }
        const res = await analyse('Counts please')
        expect(res.status).toBeGreaterThanOrEqual(400)
        expect((await json(res)).table).toBeUndefined()
      }
    )

    test('a bad question is a plain 400 and calls no model', async () => {
      for (const q of [undefined, '', '   ', 42, 'x'.repeat(301)]) {
        const res = await analyse(q)
        expect(res.status).toBe(400)
        expect(typeof (await json(res)).error).toBe('string')
      }
      expect(sent).toHaveLength(0)
    })

    test('no session is 401', async () => {
      const res = await app.fetch(
        new Request('http://test/api/assistant/analyse', { method: 'POST', body: JSON.stringify({ question: 'x' }) })
      )
      expect(res?.status).toBe(401)
    })

    test('it reads only: no booking, event, task or message is written', async () => {
      await seed(1, 3, 2)
      const count = async () =>
        JSON.stringify(
          await Promise.all(
            ['bookings', 'events', 'tasks', 'messages', 'loan_applications'].map(
              async (t) => (await env.sql.unsafe(`select count(*)::int as n from ${t}`))[0].n
            )
          )
        )
      const before = await count()
      script = { reply: { groupBy: ['bumiputera'], withinKm: 5, takeaway: 'Done.' } }
      await analyse('Count them')
      expect(await count()).toBe(before)
    })

    test('a desk sees counts only for bookings it may open', async () => {
      await seed(1, 4, 4)
      script = { reply: { groupBy: ['project'], takeaway: 'ok' } }
      const mine = await json(await analyse('Counts', P.manager))
      const other = await json(await analyse('Counts', P.farah))
      const ourRow = (b: { table: { rows: (string | number)[][] } }) =>
        b.table.rows.find((r) => r[1] === '0 km' || r[1] === '0')
      expect(ourRow(mine)).toBeDefined()
      expect(Number(ourRow(mine)![2])).toBeGreaterThan(Number(ourRow(other)?.[2] ?? 0))
    })
  })

  describe('plainTakeaway: the nearby average is the mean of each project share', () => {
    const ours: SalesRow = { project: 'Ours', distanceKm: null, bumiputera: true, sold: 5, total: 20 }
    const near = (project: string, sold: number, total: number, km = 1): SalesRow => ({
      project,
      distanceKm: km,
      bumiputera: true,
      sold,
      total
    })
    const groups = new Set(['bumiputera'] as const)

    test('shares of 10% and 90% average 50%, not the pooled 83%', () => {
      const line = plainTakeaway([ours, near('Alpha', 1, 10), near('Beta', 90, 100, 2)], groups)
      expect(line).toContain('Nearby projects average 50%')
      expect(line).not.toContain('83%')
      expect(line).toContain('Beta is highest at 90%')
      expect(line).toContain('Ours: 5 of 20 sold units are Bumiputera (25%)')
    })

    test('the mean is taken from the unrounded shares and rounded once', () => {
      // 14.4%, 14.4% and 15.4%: rounded one by one they average 14.33, taken whole they average 14.73.
      const line = plainTakeaway([ours, near('A', 144, 1000), near('B', 144, 1000, 2), near('C', 154, 1000, 3)], groups)
      expect(line).toContain('Nearby projects average 15%')
    })

    test('a project count uses the mean of the nearby figures, not their total', () => {
      const projects = new Set(['project'] as const)
      const row = (project: string, sold: number, km: number | null): SalesRow => ({
        project,
        distanceKm: km,
        sold,
        total: sold
      })
      const line = plainTakeaway([row('Ours', 7, null), row('Alpha', 10, 1), row('Beta', 90, 2)], projects)
      expect(line).toContain('Ours: 7 units sold.')
      expect(line).toContain('Nearby projects average 50;')
      expect(line).toContain('Beta is highest at 90')
    })

    test('no nearby rows: only our own figure, and the same rows give the same sentence', () => {
      const rows = [ours]
      expect(plainTakeaway(rows, groups)).toBe('Ours: 5 of 20 sold units are Bumiputera (25%).')
      expect(plainTakeaway(rows, groups)).toBe(plainTakeaway(rows, groups))
    })

    test('a tie for highest goes to the project whose name sorts first', () => {
      const line = plainTakeaway([ours, near('Zed', 50, 100), near('Abe', 50, 100, 2)], groups)
      expect(line).toContain('Abe is highest at 50%')
    })
  })
  describe('bug hunt: what the reviewers found', () => {
    test('a placeholder for an IC or phone in the model sentence never turns back into the real number', async () => {
      await seedBooking(env, { n: 40 })
      script = { reply: { groupBy: ['project'], takeaway: 'Compared with [IC_1] and [PHONE_1] only.' } }
      const res = await analyse(`Does IC ${icOf(40)} or ${PHONE} count among the sales?`)
      const text = JSON.stringify(await json(res))
      expect(text).not.toContain(icOf(40))
      expect(text).not.toContain(PHONE)
    })

    test('a null distance means no distance asked, so the reply is read, not refused', async () => {
      await seed(1, 2, 1)
      script = { reply: { groupBy: ['project'], withinKm: null, takeaway: 'Counts by project.' } }
      const res = await analyse('Counts please')
      expect(res.status).toBe(200)
    })

    test('grouped by unit type and Bumiputera, no two table rows read alike', async () => {
      await seed(1, 4, 2)
      script = { reply: { groupBy: ['unit_type', 'bumiputera'], takeaway: 'Split.' } }
      const body = await json(await analyse('Bumiputera sales by unit type'))
      const rows = body.table.rows as (string | number)[][]
      expect(rows.length).toBeGreaterThan(0)
      // The last cell is the count; every cell before it must tell the rows apart.
      const labels = rows.map((r) => JSON.stringify(r.slice(0, -1)))
      expect(new Set(labels).size).toBe(rows.length)
    })

    test('grouped by Bumiputera with none of our bookings Bumiputera, our project still has its row', async () => {
      await seed(1, 3, 0)
      await env.sql`update bookings set bumiputera = false`
      const ourName = (await snapshot()).projectSettings!.projectName
      script = { reply: { groupBy: ['bumiputera'], takeaway: 'Share.' } }
      const body = await json(await analyse('Bumiputera share'))
      expect((body.chart as { label: string }[]).some((c) => c.label.startsWith(ourName))).toBe(true)
    })

    test('grouped by project with no bookings of ours, our project still has a row of zero', async () => {
      const empty = { ...(await snapshot()), bookings: [], events: [] }
      const rows = countSales(empty, { groupBy: ['project'] }).rows
      expect(ours(rows)).toHaveLength(1)
      expect(ours(rows)[0]!.sold).toBe(0)
    })
  })
  describe('unit types split by Bumiputera', () => {
    test('the answer says it covers our bookings only', async () => {
      await seed(1, 4, 2)
      const counted = countSales(await snapshot(), { groupBy: ['unit_type', 'bumiputera'] })
      expect(counted.sample).toBe(true)
      expect(counted.dataUsed).toBe('Our bookings only; the nearby projects have no unit type figures.')
    })

    test('the takeaway names the unit type with the most sold in total, both halves added', () => {
      const row = (unitType: string, bumiputera: boolean, sold: number): SalesRow => ({
        project: 'Ours',
        distanceKm: null,
        unitType,
        bumiputera,
        sold,
        total: 17
      })
      const rows = [row('Type A', true, 4), row('Type A', false, 6), row('Type B', true, 0), row('Type B', false, 7)]
      const line = plainTakeaway(rows, new Set(['unit_type', 'bumiputera'] as const))
      expect(line).toContain('Type A')
      expect(line).not.toContain('Type B')
      expect(line).toContain('10 of 17')
    })
  })
})

describe('analyse takeaway and limiter (no database)', () => {
  const profile = profileFor('manager')!
  const booking = (n: number, name: string) => ({
    id: `BK-900${n}`,
    project: 'Aster Heights',
    unit: `A-12-0${n}`,
    priceRm: 550000,
    bookingDate: '2026-09-02',
    buyer: {
      name,
      ic: `000000-00-900${n}`,
      phone: `+60 00-000 900${n}`,
      age: 31,
      grossMonthlyIncomeRm: 9500,
      monthlyCommitmentsRm: 600,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Khor & Associates'
  })
  const bookings = [
    booking(1, 'Raymond Tan Wei Hong'),
    booking(2, 'Testbuyer Number2 Syn'),
    booking(3, 'Testbuyer Number3 Syn'),
    booking(4, 'Testbuyer Number4 Syn')
  ]
  const db = {
    snapshot: async () => ({
      meta: { seed: 20260918, referenceDate: '2026-09-18', resetAt: null, resetAtWall: null },
      bookings,
      applications: [],
      events: [],
      tasks: [],
      messages: [],
      playbooks: [],
      extractions: [],
      signals: [],
      nextActions: []
    })
  } as unknown as Database

  let reply: Record<string, unknown> = { groupBy: ['project'], takeaway: 'Short and plain.' }
  const makeAnalyse = (refuse: boolean) => {
    const calls: string[] = []
    const checked: string[] = []
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls.push(String(init?.body ?? ''))
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }) as typeof fetch
    const limiter = {
      check: (ip: string) => {
        checked.push(ip)
        return refuse ? new Response(JSON.stringify({ error: 'limited' }), { status: 429 }) : null
      }
    } as unknown as RateLimiter
    return { calls, checked, analyse: createAnalyse({ db, apiKey: 'test-key', fetchImpl, limiter }) }
  }
  const ask = (analyse: ReturnType<typeof createAnalyse>, question: string) =>
    analyse({
      req: new Request('http://test/api/assistant/analyse', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
        body: JSON.stringify({ question })
      }),
      profile
    })

  test('the limiter is checked, and a refusal answers 429 with no model call', async () => {
    reply = { groupBy: ['project'], takeaway: 'Short and plain.' }
    const { calls, checked, analyse } = makeAnalyse(true)
    const res = await ask(analyse, 'Who sold most?')
    expect(res.status).toBe(429)
    expect(checked).toEqual(['203.0.113.9'])
    expect(calls).toHaveLength(0)
  })

  test('on Anthropic it sends the answer schema, and reads a null distance as none asked', async () => {
    let sent = {} as { output_config: { format: { schema: Record<string, unknown> } } }
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body))
      const answer = JSON.stringify({ groupBy: ['project'], withinKm: null, takeaway: 'Short and plain.' })
      return Response.json({ content: [{ type: 'text', text: answer }], stop_reason: 'end_turn' })
    }) as typeof fetch
    const res = await ask(
      createAnalyse({ db, provider: 'anthropic', apiKey: 'test-key', fetchImpl }),
      'How did Raymond Tan Wei Hong compare?'
    )
    expect(res.status).toBe(200)
    expect((await json(res)).takeaway).toContain('Short and plain.')
    const { schema } = sent.output_config.format
    expect(schema.additionalProperties).toBe(false)
    expect(schema.required).toEqual(['groupBy', 'withinKm', 'takeaway'])
    expect(schema.properties).toEqual({
      groupBy: { type: 'array', items: { type: 'string', enum: ['project', 'bumiputera', 'unit_type'] } },
      withinKm: { anyOf: [{ type: 'number' }, { type: 'null' }] },
      takeaway: { type: 'string' }
    })
    expect(JSON.stringify(sent)).not.toContain('Raymond')
  })

  test('a takeaway with a digit is refused even when the digit is in the rows', async () => {
    reply = { groupBy: ['project'], takeaway: 'Meranti Row has sold only 4 units.' }
    const { calls, analyse } = makeAnalyse(false)
    const res = await ask(analyse, 'Who sold most?')
    expect(res.status).toBe(200)
    const body = await json(res)
    expect(body.takeaway.split('\n')).toHaveLength(1)
    expect(body.takeaway).not.toContain('only 4 units')
    expect(calls).toHaveLength(1)
  })

  test('a takeaway with a placeholder that was not issued is refused', async () => {
    reply = { groupBy: ['project'], takeaway: '[NAME_9] sold the most.' }
    const { analyse } = makeAnalyse(false)
    const body = await json(await ask(analyse, 'How did Raymond Tan Wei Hong compare?'))
    expect(body.takeaway.split('\n')).toHaveLength(1)
    expect(body.takeaway).not.toContain('[NAME_9]')
  })

  test('a takeaway with the literal [NUMBER] is refused', async () => {
    reply = { groupBy: ['project'], takeaway: 'Compared with [NUMBER] only.' }
    const { analyse } = makeAnalyse(false)
    const body = await json(await ask(analyse, 'Who sold most?'))
    expect(body.takeaway.split('\n')).toHaveLength(1)
    expect(body.takeaway).not.toContain('[NUMBER]')
  })

  test('a takeaway with an issued name placeholder is kept and put back', async () => {
    reply = { groupBy: ['project'], takeaway: '[NAME_1] is compared with the nearby projects.' }
    const { analyse } = makeAnalyse(false)
    const body = await json(await ask(analyse, 'How did Raymond Tan Wei Hong compare?'))
    expect(body.takeaway.split('\n')).toHaveLength(2)
    expect(body.takeaway.split('\n')[1]).toBe('Raymond Tan Wei Hong is compared with the nearby projects.')
  })

  test('a question with a NUL byte is a plain 400 and calls no model', async () => {
    reply = { groupBy: ['project'], takeaway: 'Short and plain.' }
    const { calls, analyse } = makeAnalyse(false)
    const res = await ask(analyse, 'compare\0sales')
    expect(res.status).toBe(400)
    expect(typeof (await json(res)).error).toBe('string')
    expect(calls).toHaveLength(0)
  })
})

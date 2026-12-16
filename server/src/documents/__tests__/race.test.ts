/**
 * B1: an automatic update is judged again under the booking lock (AC-B5 safety: no wrong or doubled
 * automatic update). Real test database, made-up bookings.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { MIME, makeDocx } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('races on the booking', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.hooks.beforeAttach = null
  })

  interface Body {
    document: { id: string }
    result: { outcome: string; eventId: string | null; message: string }
  }
  const send = async (lines: string[], name: string): Promise<Body & { status: number }> => {
    const res = await env.upload(P.nurul, name, makeDocx(lines), MIME.docx)
    return { status: res.status, ...((await res.json()) as Body) }
  }
  const confirmedPayslips = async () =>
    (await env.db.eventsForBooking(idOf(1))).filter((e) => e.kind === 'documents_received' && e.status === 'confirmed')

  test('the same update lands between the decision and the recording -> no second confirmed event, not automatic', async () => {
    await seedBooking(env, { n: 1 })
    env.hooks.beforeAttach = async () => {
      await env.db.insertEvent({
        id: 'B4TEST-EV-1-race',
        bookingId: idOf(1),
        applicationId: null,
        track: 'loan',
        kind: 'documents_received',
        occurredAt: '2026-09-18T10:00:00+08:00',
        recordedAt: '2026-09-18T10:00:00+08:00',
        reportedBy: 'Farah Izzati',
        verifiedBy: 'Farah Izzati',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: 'payslip',
        note: null
      })
    }
    const r = await send(textFor('payslip', 1), 'raced.docx')
    expect(r.status).toBe(201)
    expect(['proposal', 'no_match']).toContain(r.result.outcome)
    expect(await confirmedPayslips()).toHaveLength(1)
    const row = await env.sql`select auto_event_id, auto_applied_at from documents where id = ${r.document.id}`
    expect(row[0].auto_event_id).toBeNull()
    expect(row[0].auto_applied_at).toBeNull()
    expect(r.result.message).not.toMatch(/Updated automatically/)
  })

  test('the booking is cancelled between the decision and the recording -> nothing automatic is written', async () => {
    await seedBooking(env, { n: 1 })
    env.hooks.beforeAttach = async () => {
      await env.db.insertEvent({
        id: 'B4TEST-EV-1-cancel',
        bookingId: idOf(1),
        applicationId: null,
        track: 'sales',
        kind: 'cancelled',
        occurredAt: '2026-09-18T10:00:00+08:00',
        recordedAt: '2026-09-18T10:00:00+08:00',
        reportedBy: 'Farah Izzati',
        verifiedBy: 'Farah Izzati',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
    }
    const r = await send(textFor('payslip', 1), 'late.docx')
    expect(r.result.outcome).not.toBe('auto')
    expect(await confirmedPayslips()).toHaveLength(0)
  })

  test('two different files with the same payslip at once -> exactly one confirmed documents_received', async () => {
    await seedBooking(env, { n: 1 })
    const [a, b] = await Promise.all([
      send([...textFor('payslip', 1), 'Copy A'], 'a.docx'),
      send([...textFor('payslip', 1), 'Copy B'], 'b.docx')
    ])
    expect(a.status).toBe(201)
    expect(b.status).toBe(201)
    expect(await confirmedPayslips()).toHaveLength(1)
    const outcomes = [a.result.outcome, b.result.outcome].sort()
    expect(outcomes.filter((o) => o === 'auto')).toHaveLength(1)
  })

  test('the very same file twice at once -> still one confirmed event and no server error', async () => {
    await seedBooking(env, { n: 1 })
    const lines = textFor('payslip', 1)
    const [a, b] = await Promise.all([send(lines, 'same.docx'), send(lines, 'same.docx')])
    expect(a.status).toBe(201)
    expect(b.status).toBe(201)
    expect(await confirmedPayslips()).toHaveLength(1)
  })

  test('four at once -> one automatic update, the others are not automatic', async () => {
    await seedBooking(env, { n: 1 })
    const all = await Promise.all([1, 2, 3, 4].map((i) => send([...textFor('payslip', 1), `Copy ${i}`], `c${i}.docx`)))
    for (const r of all) expect(r.status).toBe(201)
    expect(await confirmedPayslips()).toHaveLength(1)
    expect(all.filter((r) => r.result.outcome === 'auto')).toHaveLength(1)
  })
})

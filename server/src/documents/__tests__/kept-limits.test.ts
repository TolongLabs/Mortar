/**
 * #584, through the real app and a real test database: no kept paper stays without an end date.
 * Made-up bookings only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { isPastKeeping } from '../../../db/documents'
import type { Pipeline, PipelineInput } from '../routes'
import { readWaitingPapers } from '../waiting'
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

const START = new Date('2026-12-08T04:00:00Z')
const HOUR = 3600_000
const DAY = 24 * HOUR
const after = (ms: number) => new Date(START.getTime() + ms)

describe.skipIf(!TEST_DATABASE_URL)('kept papers have an end date (#584)', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = START
    env.ai.answer = { docType: null }
  })

  const drop = async (lines: string[], name: string) =>
    (await (await env.upload(P.manager, name, makeDocx(lines), MIME.docx)).json()) as {
      document: { id: string }
      result: { outcome: string; eventId: string | null; reasons: string[] }
    }
  const post = (path: string, body: unknown) =>
    env.call(P.manager, path, { method: 'POST', body: JSON.stringify(body) })
  const purge = (ms: number) => env.db.purgeUnlinkedDocuments(after(ms).toISOString())
  const held = async (id: string) => (await env.db.getDocumentBytes(id)) !== null
  const close = (n: number, kind: 'cancelled' | 'lapsed', status: 'confirmed' | 'provisional' = 'confirmed') =>
    env.db.insertEvent({
      id: `B4TEST-EV-${n}-close`,
      bookingId: idOf(n),
      applicationId: null,
      track: 'sales',
      kind,
      occurredAt: '2026-09-18T10:00:00+08:00',
      recordedAt: '2026-09-18T10:00:00+08:00',
      reportedBy: 'Nurul Aina',
      verifiedBy: 'Nurul Aina',
      status,
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    })

  test('a kept paper is removed 90 days after upload, not before', async () => {
    await seedBooking(env, { n: 2 })
    const { document } = await drop(textFor('letter_of_offer', 2), 'offer.docx')
    await purge(90 * DAY - HOUR)
    expect(await held(document.id)).toBe(true)
    await purge(90 * DAY + HOUR)
    expect(await held(document.id)).toBe(false)
  })

  test.each(['cancelled', 'lapsed'] as const)('a kept paper goes 72 hours after its booking is %s', async (kind) => {
    await seedBooking(env, { n: 3 })
    const { document } = await drop(textFor('letter_of_offer', 3), 'offer.docx')
    await purge(10 * DAY)
    await close(3, kind)
    // The clean-up runs every hour, so the first one after the close starts the clock.
    await purge(10 * DAY + HOUR)
    await purge(10 * DAY + 72 * HOUR)
    expect(await held(document.id)).toBe(true)
    await purge(10 * DAY + 74 * HOUR)
    expect(await held(document.id)).toBe(false)
  })

  test('a cancellation nobody has confirmed starts no clock', async () => {
    await seedBooking(env, { n: 7 })
    const { document } = await drop(textFor('letter_of_offer', 7), 'offer.docx')
    await close(7, 'cancelled', 'provisional')
    await purge(HOUR)
    await purge(80 * HOUR)
    expect(await held(document.id)).toBe(true)
  })

  test('a paper past its limit is not read again, even before the clean-up runs', async () => {
    await seedBooking(env, { n: 4 })
    const { document } = await drop(textFor('letter_of_offer', 4), 'offer.docx')
    env.clock.now = after(91 * DAY)
    const body = { bookingId: idOf(4), bank: 'Apex Bank', banker: 'Kelvin Teo', reportedBy: 'Robert Khoo' }
    const readBytes = env.db.getDocumentBytes
    let reads = 0
    env.db.getDocumentBytes = (id) => {
      reads++
      return readBytes.call(env.db, id)
    }
    try {
      expect((await post('/api/applications', body)).status).toBe(200)
    } finally {
      env.db.getDocumentBytes = readBytes
    }
    expect(reads).toBe(0)
    expect((await env.db.eventsForBooking(idOf(4))).filter((e) => e.kind === 'loan_approved')).toEqual([])
    expect((await env.db.getDocument(document.id))!.bookingId).toBeNull()
  })

  test('a paper that expires while the one before it is being read is not read', async () => {
    await seedBooking(env, { n: 8 })
    await drop(textFor('letter_of_offer', 8), 'first.docx')
    env.clock.now = after(1000)
    await drop([...textFor('letter_of_offer', 8), 'Second copy'], 'second.docx')
    env.clock.now = after(90 * DAY - 1000)
    const read: string[] = []
    const slow = (async ({ doc }: PipelineInput) => {
      read.push(doc.fileName)
      env.clock.now = after(90 * DAY + 2000)
    }) as unknown as Pipeline
    await readWaitingPapers(env.db, slow, idOf(8), () => env.clock.now)
    expect(read).toEqual(['first.docx'])
  })

  test('a paper that expires while it is being read does not stop the next one', async () => {
    await seedBooking(env, { n: 11 })
    await drop(textFor('letter_of_offer', 11), 'first.docx')
    env.clock.now = after(HOUR)
    const second = await drop([...textFor('letter_of_offer', 11), 'Second copy'], 'second.docx')
    env.clock.now = after(90 * DAY - 1000)
    // The first passes its limit between being read and being recorded; the second has an hour left.
    env.hooks.beforeAttach = async () => {
      env.clock.now = after(90 * DAY + 1000)
    }
    const body = { bookingId: idOf(11), bank: 'Apex Bank', banker: 'Kelvin Teo', reportedBy: 'Robert Khoo' }
    expect((await post('/api/applications', body)).status).toBe(200)
    expect((await env.db.getDocument(second.document.id))!.bookingId).toBe(idOf(11))
  })

  test('a paper past its limit cannot be opened, even when the clean-up fails', async () => {
    await seedBooking(env, { n: 9 })
    const { document } = await drop(textFor('letter_of_offer', 9), 'offer.docx')
    const open = async () => (await env.call(P.manager, `/api/documents/${document.id}/file`)).status
    expect(await open()).toBe(200)
    await env.sql`update documents set uploaded_at = ${after(-91 * DAY).toISOString()} where id = ${document.id}`
    const broken = env.db.purgeUnlinkedDocuments
    env.db.purgeUnlinkedDocuments = async () => {
      throw new Error('database busy')
    }
    try {
      expect(await open()).toBe(404)
    } finally {
      env.db.purgeUnlinkedDocuments = broken
    }
  })

  test('a paper that expires while its link waits for the booking is not linked', async () => {
    await seedBooking(env, { n: 10 })
    const { document } = await drop(textFor('letter_of_offer', 10), 'offer.docx')
    env.clock.now = after(90 * DAY - 1000)
    const link = () =>
      post(`/api/documents/${document.id}/link`, {
        bookingId: idOf(10),
        kind: 'documents_received',
        document: 'payslip'
      })
    let linking!: ReturnType<typeof link>
    await env.sql.begin(async (tx) => {
      const [me] = await tx`select pg_backend_pid() as pid from bookings where id = ${idOf(10)} for update`
      linking = link()
      // The limit passes only once the link is seen waiting for this lock.
      const waiting = async () =>
        (await env.sql`select 1 from pg_stat_activity where ${me.pid}::int = any(pg_blocking_pids(pid))`).length > 0
      const giveUp = Date.now() + 10_000
      while (!(await waiting())) {
        if (Date.now() > giveUp) throw new Error('the link never waited for the booking')
        await Bun.sleep(10)
      }
      env.clock.now = after(90 * DAY + 1000)
    })
    expect((await linking).status).toBe(409)
    expect((await env.db.getDocument(document.id))!.bookingId).toBeNull()
    expect((await env.db.eventsForBooking(idOf(10))).filter((e) => e.kind === 'documents_received')).toEqual([])
  })

  test('past its limit means 90 days from upload, or 72 hours from its booking closing', async () => {
    await seedBooking(env, { n: 6 })
    const { document } = await drop(textFor('letter_of_offer', 6), 'offer.docx')
    const doc = (await env.db.getDocument(document.id))!
    expect(isPastKeeping(doc, after(90 * DAY - HOUR))).toBe(false)
    expect(isPastKeeping(doc, after(90 * DAY + HOUR))).toBe(true)
    const closed = { ...doc, unlinkedAt: after(10 * DAY).toISOString() }
    expect(isPastKeeping(closed, after(10 * DAY + 71 * HOUR))).toBe(false)
    expect(isPastKeeping(closed, after(10 * DAY + 73 * HOUR))).toBe(true)
  })

  test('a linked paper is never removed by this rule', async () => {
    await seedBooking(env, { n: 5 })
    const { document, result } = await drop(textFor('payslip', 5), 'payslip.docx')
    expect(result.outcome).toBe('auto')
    await close(5, 'cancelled')
    await purge(91 * DAY)
    await purge(100 * DAY)
    expect(await held(document.id)).toBe(true)
  })
})

/** #583: a message is judged on the booking as it stands once Jev has read it. Real test database, made-up bookings. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import type { CaseEvent, Extraction } from '@mortar/core'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  fakeJev,
  idOf,
  makeEnv,
  reset,
  seedBooking,
  type Env
} from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('the bank a message is about', () => {
  let env: Env
  let whileReading: () => Promise<unknown> = async () => {}
  beforeAll(async () => {
    env = await makeEnv({
      ...fakeJev(),
      extract: async ({ message }) => {
        await whileReading()
        return {
          messageId: message.id,
          event: { value: 'loan_approved', probabilities: { loan_approved: 0.9 }, confidence: 0.9 },
          document: { value: 'none', probabilities: {}, confidence: 0.9 },
          owner: { value: 'loan_admin', probabilities: {}, confidence: 0.9 },
          withdrawalRisk: 0,
          needsAction: 0,
          meta: { source: 'live', stale: false, latencyMs: 1 }
        } as Extraction
      }
    })
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    whileReading = async () => {}
  })

  const post = (path: string, body: unknown) =>
    env.call(P.manager, path, { method: 'POST', body: JSON.stringify(body) })
  const apply = (bank: string) =>
    post('/api/applications', { bookingId: idOf(1), bank, banker: `${bank} Desk`, reportedBy: 'Robert Khoo' })
  const paste = async (body: string) => {
    const res = await post('/api/messages', { bookingId: idOf(1), senderRole: 'banker', senderName: 'Loan Desk', body })
    expect(res.status).toBe(200)
    const { message, event, reason } = (await res.json()) as {
      message: { id: string }
      event: CaseEvent | null
      reason: string | null
    }
    return { id: message.id, event, reason }
  }
  const handOver = (by: string, targetDesk: string) =>
    env.call(by, '/api/events', {
      method: 'POST',
      body: JSON.stringify({
        bookingId: idOf(1),
        track: 'sales',
        kind: 'passed_to',
        targetDesk,
        note: 'Please check',
        reportedBy: 'x'
      })
    })
  const bankOf = async (event: CaseEvent | null) =>
    (await env.db.caseData()).applications.find((a) => a.id === event?.applicationId)?.bank

  test('each bank still deciding gets its own message, and an unclear one gets none', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank', 'Crestline Bank'] })
    for (const bank of ['Apex Bank', 'Crestline Bank'])
      expect(await bankOf((await paste(`${bank} has approved the loan.`)).event)).toBe(bank)
    expect((await paste('The loan is approved.')).event).toBeNull()
  })

  test('the reason is given on the banks as they stand after the reading', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    // The sender turns out to be the second bank's banker, so the name and the sender disagree.
    whileReading = () =>
      post('/api/applications', {
        bookingId: idOf(1),
        bank: 'Crestline Bank',
        banker: 'Loan Desk',
        reportedBy: 'Robert Khoo'
      })
    const read = await paste('Apex Bank has approved the loan.')
    expect(read.event).toBeNull()
    expect(read.reason).toBe('Mortar AI could not tell which bank this is about.')
    whileReading = async () => {}
    expect((await paste('Crestline Bank has approved the loan.')).reason).toBeNull()
  })

  test('a bank added while Jev is reading is the one updated, on paste and on Ask Again', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    whileReading = () => apply('Crestline Bank')
    const { event } = await paste('Crestline Bank has approved the loan.')
    expect(await bankOf(event)).toBe('Crestline Bank')

    await reset(env)
    await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    whileReading = async () => {}
    const first = await paste('The loan is approved.')
    expect(await bankOf(first.event)).toBe('Apex Bank')
    whileReading = () => apply('Crestline Bank')
    const again = await post(`/api/messages/${first.id}/extract`, {})
    expect(((await again.json()) as { event: CaseEvent | null }).event).toBeNull()
  })

  test('an update recorded by hand from a message belongs to it, once', async () => {
    await seedBooking(env, { n: 1, banks: ['Apex Bank', 'Crestline Bank'] })
    const read = await paste('Payslip received.')
    expect(read.event).toBeNull()
    const apex = (await env.db.caseData()).applications.find((a) => a.bank === 'Apex Bank')!
    const record = (over: object = {}) =>
      post('/api/events', {
        bookingId: idOf(1),
        track: 'loan',
        kind: 'documents_received',
        document: 'payslip',
        applicationId: apex.id,
        messageId: read.id,
        reportedBy: 'x',
        ...over
      })
    const both = await Promise.all([record(), record()])
    expect(both.map((r) => r.status).sort()).toEqual([200, 409])
    expect((await env.db.eventsForMessage(read.id)).map((e) => [e.status, e.source, e.applicationId])).toEqual([
      ['confirmed', 'staff', apex.id]
    ])
    // Without the message it is an update like any other.
    expect((await record({ messageId: undefined })).status).toBe(200)

    await seedBooking(env, { n: 2 })
    expect((await record({ bookingId: idOf(2), applicationId: undefined })).status).toBe(400)
    expect((await record({ messageId: 'MSG-none' })).status).toBe(400)
    // A fresh message, so only the kind can be what is refused.
    const other = (await paste('Payslip received.')).id
    const wrongKind = async (kind: string, messageId?: string) =>
      (await record({ kind, document: null, applicationId: undefined, messageId })).status
    expect(await wrongKind('buyer_hesitant', other)).toBe(400)
    expect(await wrongKind('spa_signed', other)).toBe(400)
    // With the SPA signed, a loan agreement is refused only because it comes from a message.
    expect(await wrongKind('spa_signed')).toBe(200)
    expect(await wrongKind('loan_agreement_signed', other)).toBe(400)
    expect(await wrongKind('loan_agreement_signed')).toBe(200)
    expect(await env.db.eventsForMessage(other)).toEqual([])
  })

  test('a message recorded by hand while Jev is reading gets no proposal as well', async () => {
    const { applications } = await seedBooking(env, { n: 1, banks: ['Apex Bank'] })
    whileReading = async () => {
      const [{ id }] = await env.sql`select id from messages where booking_id = ${idOf(1)}`
      const res = await post('/api/events', {
        bookingId: idOf(1),
        track: 'loan',
        kind: 'documents_received',
        document: 'payslip',
        applicationId: applications[0].id,
        messageId: id,
        reportedBy: 'x'
      })
      expect(res.status).toBe(200)
    }
    const read = await paste('Apex Bank has approved the loan.')
    expect(read.event).toBeNull()
    expect((await env.db.eventsForMessage(read.id)).map((e) => e.source)).toEqual(['staff'])
  })

  test('a person who loses the case while Jev is reading is not sent the reason either', async () => {
    await seedBooking(env, { n: 1 })
    expect((await handOver(P.nurul, 'legal')).status).toBe(200)
    whileReading = async () => {
      await apply('Apex Bank')
      await apply('Crestline Bank')
    }
    const res = await env.call(P.legal, '/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        bookingId: idOf(1),
        senderRole: 'banker',
        senderName: 'Someone Else',
        body: 'The loan is approved.'
      })
    })
    expect(res.status).toBe(200)
    const read = (await res.json()) as { message: { id: string }; event: CaseEvent | null; reason: string | null }
    // Two banks are deciding, so nothing was proposed and there was a reason to give.
    expect(await env.db.eventsForMessage(read.message.id)).toEqual([])
    expect(read.reason).toBeNull()
  })

  test('a person who loses the case while Jev is reading is not sent the proposal', async () => {
    await seedBooking(env, { n: 1 })
    expect((await handOver(P.nurul, 'legal')).status).toBe(200)
    whileReading = () => apply('Crestline Bank')
    const res = await env.call(P.legal, '/api/messages', {
      method: 'POST',
      body: JSON.stringify({
        bookingId: idOf(1),
        senderRole: 'banker',
        senderName: 'Loan Desk',
        body: 'Crestline Bank has approved the loan.'
      })
    })
    expect(res.status).toBe(200)
    const { message, event, reason } = (await res.json()) as {
      message: { id: string }
      event: CaseEvent | null
      reason: string | null
    }
    expect(event).toBeNull()
    expect(reason).toBeNull()
    // It waits on the case for the desk that holds it now.
    expect((await env.db.eventsForMessage(message.id)).map((e) => e.status)).toEqual(['provisional'])
    whileReading = async () => {}
    expect((await env.call(P.legal, `/api/messages/${message.id}/extract`, { method: 'POST' })).status).toBe(404)
  })
})

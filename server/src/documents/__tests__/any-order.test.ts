/**
 * Papers in any order, end to end through the real app and a real test database:
 * everything a buyer gives is kept, used once its step lands, and never asked for
 * twice. Made-up bookings only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { REFERENCE_DATE, ballInCourt, summarizeCases } from '@mortar/core'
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

describe.skipIf(!TEST_DATABASE_URL)('papers in any order', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.clock.now = new Date('2026-12-08T04:00:00Z')
    env.ai.answer = { docType: null }
  })

  const drop = async (lines: string[], name: string) => {
    const res = await env.upload(P.manager, name, makeDocx(lines), MIME.docx)
    return (await res.json()) as {
      document: { id: string }
      result: { outcome: string; bookingId: string | null; message: string }
    }
  }
  const post = (path: string, body: unknown) =>
    env.call(P.manager, path, { method: 'POST', body: JSON.stringify(body) })
  const apply = (n: number, bank: string) =>
    post('/api/applications', { bookingId: idOf(n), bank, banker: 'Kelvin Teo', reportedBy: 'Robert Khoo' })
  const caseOf = async (n: number) =>
    summarizeCases(await env.db.caseData(), REFERENCE_DATE).find((s) => s.bookingId === idOf(n))!

  test('a payslip and an early offer wait for the banks, and the buyer is never asked again', async () => {
    await seedBooking(env, { n: 1 })
    expect((await drop(textFor('letter_of_offer', 1), 'offer.docx')).result).toMatchObject({
      outcome: 'waiting',
      bookingId: idOf(1)
    })
    expect((await drop(textFor('payslip', 1), 'payslip.docx')).result.outcome).toBe('auto')

    for (const bank of ['Crestline Bank', 'Nusantara Bank', 'Apex Bank'])
      expect((await apply(1, bank)).status).toBe(200)

    // The kept offer was used the moment its bank was recorded.
    const s = await caseOf(1)
    expect(s.applications.find((a) => a.bank === 'Apex Bank')?.status).toBe('approved')
    expect(s.papersOnFile?.map((p) => p.document)).toEqual(['payslip'])
    expect(await env.db.waitingDocuments(idOf(1))).toEqual([])
  })

  test('a bank asking for a paper on file is our job, with three banks deciding', async () => {
    await seedBooking(env, { n: 2 })
    for (const bank of ['Crestline Bank', 'Nusantara Bank', 'Apex Bank']) await apply(2, bank)
    expect((await drop(textFor('payslip', 2), 'payslip.docx')).result.outcome).toBe('auto')
    const bank = (await env.db.caseData()).applications.find((a) => a.bookingId === idOf(2) && a.bank === 'Apex Bank')!
    const asked = await post('/api/events', {
      bookingId: idOf(2),
      track: 'loan',
      kind: 'documents_requested',
      document: 'payslip',
      applicationId: bank.id,
      reportedBy: 'Robert Khoo'
    })
    expect(asked.status).toBe(200)
    const s = await caseOf(2)
    expect(s.outstandingDocuments).toEqual([])
    expect(ballInCourt(s)).toMatchObject({ holder: 'developer', waitingFor: 'Payslip To Be Sent To Apex Bank' })
  })

  test('a loan agreement before the SPA is kept, then used when the signed SPA lands', async () => {
    await seedBooking(env, { n: 3, banks: ['Apex Bank'] })
    expect((await drop(textFor('loan_agreement_signed', 3), 'loan.docx')).result.outcome).toBe('waiting')
    expect((await drop(textFor('signed_spa', 3), 'spa.docx')).result.outcome).toBe('auto')
    const kinds = (await env.db.eventsForBooking(idOf(3))).filter((e) => e.status === 'confirmed').map((e) => e.kind)
    expect(kinds).toContain('spa_signed')
    expect(kinds).toContain('loan_agreement_signed')
  })

  test('a kept paper survives the 72 hour clean-up', async () => {
    await seedBooking(env, { n: 4 })
    const { document } = await drop(textFor('letter_of_offer', 4), 'offer.docx')
    await env.db.purgeUnlinkedDocuments(new Date('2027-01-08T04:00:00Z').toISOString())
    expect(await env.db.getDocumentBytes(document.id)).not.toBeNull()
  })
})

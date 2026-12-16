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
    env.clock.now = new Date('2026-09-18T04:00:00Z')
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
  const review = (eventId: string, decision: string) =>
    post(`/api/events/${eventId}/review`, { decision, reviewer: 'Robert Khoo' })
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

    // The kept offer is read again once its bank is recorded, but a person must confirm it: the bank stays undecided.
    const s = await caseOf(1)
    expect(s.applications.find((a) => a.bank === 'Apex Bank')?.status).not.toBe('approved')
    expect(s.papersOnFile?.map((p) => p.document)).toEqual(['payslip'])
    expect(await env.db.waitingDocuments(idOf(1))).toEqual([])
    const provisional = (await env.db.eventsForBooking(idOf(1))).filter(
      (e) => e.kind === 'loan_approved' && e.status === 'provisional'
    )
    expect(provisional).toHaveLength(1)
    expect((await review(provisional[0].id, 'confirm')).status).toBe(200)
    expect((await caseOf(1)).applications.find((a) => a.bank === 'Apex Bank')?.status).toBe('approved')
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

  test('a loan agreement before the SPA is kept, then used once a person confirms the signing', async () => {
    await seedBooking(env, { n: 3, banks: ['Apex Bank'] })
    expect((await drop(textFor('loan_agreement_signed', 3), 'loan.docx')).result.outcome).toBe('waiting')
    expect((await drop(textFor('signed_spa', 3), 'spa.docx')).result.outcome).toBe('proposal')
    // Nobody has confirmed the signing, so the loan agreement is still kept.
    const before = await env.db.eventsForBooking(idOf(3))
    expect(before.map((e) => e.kind)).not.toContain('loan_agreement_signed')
    expect(await env.db.waitingDocuments(idOf(3))).toHaveLength(1)
    // Another paper landing meanwhile does not read the kept one again: only the confirmed signing does.
    const readBytes = env.db.getDocumentBytes
    let reads = 0
    env.db.getDocumentBytes = (id) => {
      reads++
      return readBytes.call(env.db, id)
    }
    try {
      expect((await drop(textFor('payslip', 3), 'payslip.docx')).result.outcome).toBe('auto')
      expect(reads).toBe(0)
    } finally {
      env.db.getDocumentBytes = readBytes
    }
    expect((await review(before.find((e) => e.kind === 'spa_signed')!.id, 'confirm')).status).toBe(200)
    const events = await env.db.eventsForBooking(idOf(3))
    expect(events.filter((e) => e.status === 'confirmed').map((e) => e.kind)).toContain('spa_signed')
    // The kept loan agreement is waiting for a person, not recorded.
    expect(events.filter((e) => e.status === 'confirmed').map((e) => e.kind)).not.toContain('loan_agreement_signed')
    const kept = events.filter((e) => e.kind === 'loan_agreement_signed' && e.status === 'provisional')
    expect(kept).toHaveLength(1)
    expect(await env.db.waitingDocuments(idOf(3))).toEqual([])
    expect((await review(kept[0].id, 'confirm')).status).toBe(200)
    const after = (await env.db.eventsForBooking(idOf(3))).filter((e) => e.status === 'confirmed').map((e) => e.kind)
    expect(after).toContain('loan_agreement_signed')
  })

  test('a kept paper survives the 72 hour clean-up', async () => {
    await seedBooking(env, { n: 4 })
    const { document } = await drop(textFor('letter_of_offer', 4), 'offer.docx')
    const later = new Date(env.clock.now.getTime() + 31 * 24 * 60 * 60 * 1000)
    await env.db.purgeUnlinkedDocuments(later.toISOString())
    expect(await env.db.getDocumentBytes(document.id)).not.toBeNull()
  })
})

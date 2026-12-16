/**
 * T7 (AC11): `readDocument` recognises every bank name used in `STORIES`,
 * so a Letter Of Offer from each matches its booking's loan application.
 * Synthetic data only.
 */
import { describe, expect, test } from 'vitest'
import { REFERENCE_DATE, STORIES, decide, readDocument, summarizeCases } from '../../index'
import type { VisibleBooking } from '../types'

const EXPECTED_BANKS = [
  'Malayan Trust Bank',
  'Crestline Bank',
  'Nusantara Bank',
  'Perdana Commercial Bank',
  'Apex Bank'
]

const storyBanks = [...new Set(STORIES.flatMap((s) => s.applications.map((a) => a.bank)))]

function buildVisibleStories(): VisibleBooking[] {
  const bookings = STORIES.map((s) => s.booking)
  const applications = STORIES.flatMap((s) => s.applications)
  const events = STORIES.flatMap((s) => s.events)
  const summaries = summarizeCases({ bookings, applications, events, tasks: [] }, REFERENCE_DATE)

  return STORIES.map((s) => {
    const summary = summaries.find((item) => item.bookingId === s.booking.id)
    if (!summary) throw new Error(`Missing summary for ${s.booking.id}`)
    return {
      booking: s.booking,
      applications: s.applications,
      summary,
      events: s.events.filter((e) => e.status === 'confirmed' || e.status === 'provisional')
    }
  })
}

describe('demo banks in readDocument (AC11)', () => {
  test('STORIES includes every required demo bank', () => {
    for (const bank of EXPECTED_BANKS) {
      expect(storyBanks).toContain(bank)
    }
  })

  test.each(storyBanks)('recognises %s in a Letter Of Offer without a Bank: label', (bank) => {
    const text = [
      `${bank.toUpperCase()} BERHAD`,
      'LETTER OF OFFER',
      'Date: 15 September 2026',
      'Name: Test Buyer',
      'NRIC No.: 000000-00-9901',
      'Unit: A-01-01',
      'We are pleased to offer you a housing loan facility.'
    ].join('\n')

    const reading = readDocument(text)
    expect(reading.docType?.value).toBe('letter_of_offer')
    expect(reading.bank?.value.toLowerCase()).toBe(bank.toLowerCase())
    expect(reading.bank?.confidence).toBe('high')
  })

  test.each(EXPECTED_BANKS)('recognises %s regardless of casing in body text', (bank) => {
    const text = [
      'LETTER OF OFFER',
      `We refer to the housing loan offer issued by ${bank.toLowerCase()} for NRIC 000000-00-9901.`
    ].join('\n')

    const reading = readDocument(text)
    expect(reading.bank?.value.toLowerCase()).toBe(bank.toLowerCase())
  })

  test.each(EXPECTED_BANKS)('a Letter Of Offer from %s matches its STORIES booking application', (bank) => {
    const visible = buildVisibleStories()
    const match = STORIES.find((s) =>
      s.applications.some(
        (app) =>
          app.bank === bank &&
          !s.events.some(
            (e) => e.applicationId === app.id && (e.kind === 'loan_approved' || e.kind === 'loan_rejected')
          )
      )
    )
    expect(match).toBeDefined()
    if (!match) return

    const app = match.applications.find(
      (a) =>
        a.bank === bank &&
        !match.events.some(
          (e) => e.applicationId === a.id && (e.kind === 'loan_approved' || e.kind === 'loan_rejected')
        )
    )
    expect(app).toBeDefined()
    if (!app) return

    const text = [
      bank.toUpperCase(),
      'LETTER OF OFFER',
      'Date: 15 September 2026',
      `Name: ${match.booking.buyer.name}`,
      `NRIC No.: ${match.booking.buyer.ic}`,
      `Unit: ${match.booking.unit}`,
      'Facility amount: RM 450,000.00'
    ].join('\n')

    const decision = decide(readDocument(text), visible, { persona: 'loan-admin', ai: false })
    expect(decision).toMatchObject({
      kind: 'proposal',
      bookingId: match.booking.id,
      event: {
        kind: 'loan_approved',
        track: 'loan',
        applicationId: app.id,
        document: null,
        occurredOn: null
      }
    })
    if (decision.kind === 'proposal') expect(decision.reasons).toContain('A person confirms every loan approval.')
  })

  test('names Apex Bank and Crestline Bank without a label: low confidence and no auto approval', () => {
    const match = STORIES.find((s) => s.booking.id === 'BK-9001')
    expect(match).toBeDefined()
    if (!match) return

    const text = [
      'APEX BANK BERHAD',
      'LETTER OF OFFER',
      'Date: 15 September 2026',
      `Name: ${match.booking.buyer.name}`,
      `NRIC No.: ${match.booking.buyer.ic}`,
      `Unit: ${match.booking.unit}`,
      'We are pleased to offer you a housing loan facility. This replaces your existing Crestline Bank loan.'
    ].join('\n')

    const reading = readDocument(text)
    expect(reading.bank?.confidence).toBe('low')

    const decision = decide(reading, buildVisibleStories(), { persona: 'loan-admin', ai: false })
    expect(decision.kind).not.toBe('auto')
  })
})

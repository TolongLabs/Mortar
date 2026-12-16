/** #582: a person confirms every SPA signing, and text that says it is not signed is never read as signed. Made-up data only. */
import { describe, expect, test } from 'vitest'
import { decide, readDocument, type VisibleBooking } from '../index'
import type { Booking, CaseEvent, CaseSummary } from '../types'

const IC = '000000-00-9001'
const SIGNING = 'A person confirms every SPA signing.'
const booking = {
  id: 'BK-901',
  project: 'Aster Heights',
  unit: 'A-12-01',
  bookingDate: '2026-09-02',
  buyer: { name: 'Test Buyer One', ic: IC }
} as Booking
const visible: VisibleBooking = {
  booking,
  applications: [],
  events: [] as CaseEvent[],
  summary: {
    bookingId: booking.id,
    stage: 'loan_applied',
    spaSigned: false,
    applications: []
  } as unknown as CaseSummary
}
const english = (line: string) => `SALE AND PURCHASE AGREEMENT\n${line}\nName: Test Buyer One\nNRIC No.: ${IC}`
const malay = (line: string) => `PERJANJIAN JUAL DAN BELI\n${line}\nNama: Test Buyer One\nNo. Kad Pengenalan: ${IC}`
const judge = (text: string) => decide(readDocument(text), [visible], { persona: 'sales-admin', ai: false })

describe('text that says it is not signed is not a signed SPA', () => {
  test.each([
    english('This agreement has not been signed by the Purchaser.'),
    english('Not signed by the Purchaser'),
    english('Not yet signed by the Purchaser'),
    english('This agreement has not yet been duly signed.'),
    english('This agreement has not been executed.'),
    english("This agreement hasn't been signed by the Purchaser."),
    english('Signed by the Vendor\nNot yet signed by the Purchaser'),
    english('This agreement has not been\nsigned by the Purchaser.'),
    malay('Perjanjian ini belum ditandatangani oleh Pembeli.'),
    malay('Perjanjian ini tidak ditandatangani oleh Pembeli.'),
    malay('Perjanjian ini belum lagi ditandatangani oleh Pembeli.'),
    malay('Ditandatangani oleh Penjual\nBelum ditandatangani oleh Pembeli')
  ])('%s', (text) => {
    expect(readDocument(text).docType?.value).not.toBe('signed_spa')
    expect(judge(text).kind).toBe('no_match')
  })
})

describe('a clean signed SPA waits for a person', () => {
  test.each([
    english('Signed by the Purchaser and the Vendor'),
    malay('Ditandatangani oleh Pembeli dan Penjual'),
    // An unrelated "not" is not a denial of the signing.
    english('The Purchaser shall not assign this agreement.\nSigned by the Purchaser and the Vendor')
  ])('%s', (text) => {
    expect(readDocument(text).docType).toEqual({ value: 'signed_spa', confidence: 'high' })
    const d = judge(text)
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    expect(d.event.kind).toBe('spa_signed')
    expect(d.reasons).toEqual([SIGNING])
  })
})

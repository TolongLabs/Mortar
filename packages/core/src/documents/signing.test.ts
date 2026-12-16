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
    malay('Ditandatangani oleh Penjual\nBelum ditandatangani oleh Pembeli'),
    english('Signed by the Vendor but not by the Purchaser.'),
    english('Signed by the Vendor. The Purchaser has yet to sign.'),
    english('The agreement has not yet been formally executed.'),
    english("Signed by the Vendor. Pending the Purchaser's signature."),
    malay('Perjanjian ini belum dapat ditandatangani oleh Pembeli.'),
    malay('Ditandatangani oleh Penjual sahaja. Tandatangan Pembeli masih belum diterima.'),
    english('Signed by the Vendor. The Purchaser did not sign.'),
    english("Signed by the Vendor only. The Purchaser's signature is outstanding."),
    malay('Ditandatangani oleh Penjual sahaja. Pembeli belum menurunkan tandatangan.'),
    malay('Ditandatangani oleh Penjual. Pembeli masih belum tandatangan.'),
    // Nor may a cancelled appointment it mentions be recorded as one.
    english('Signing appointment on 15 September 2026 was cancelled.\nNot signed by the Purchaser.'),
    english("Signed by the Vendor. Purchaser's signature: pending."),
    malay('Ditandatangani oleh Penjual. Tandatangan Pembeli: belum diterima.'),
    english('Signed by the Vendor only.'),
    malay('Ditandatangani oleh Penjual sahaja.'),
    english('Signed by the Purchaser only.'),
    malay('Ditandatangani oleh Pembeli sahaja.'),
    // With the agreement refused, an ID label must not turn the file into a copy of an IC.
    english('MyKad No.: 000000-00-9001\nNot signed by the Purchaser.'),
    english('Between the Vendor\nand the Purchaser\nMyKad No.: 000000-00-9001\nThis agreement has not been signed.')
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
    english('The Purchaser shall not assign this agreement.\nSigned by the Purchaser and the Vendor'),
    english('Costs are borne by the Vendor and not by the Purchaser.\nSigned by the Purchaser and the Vendor'),
    malay('Ditandatangani oleh Pembeli dan Penjual\nKos guaman ditanggung oleh Penjual sahaja.'),
    english('Signed by the Purchaser and the Vendor\nStamp duty is paid by the Purchaser and not by the Vendor.')
  ])('%s', (text) => {
    expect(readDocument(text).docType).toEqual({ value: 'signed_spa', confidence: 'high' })
    const d = judge(text)
    expect(d.kind).toBe('proposal')
    if (d.kind !== 'proposal') return
    expect(d.event.kind).toBe('spa_signed')
    expect(d.reasons).toEqual([SIGNING])
  })
})

test('an appointment letter that says the SPA is not signed yet is still an appointment letter', () => {
  const text = `Messrs Khor & Associates
We write to inform you the signing of the Sale and Purchase Agreement is fixed on 25 September 2026.
The agreement has not been signed.
NRIC No.: ${IC}`
  expect(readDocument(text).docType).toEqual({ value: 'spa_appointment_letter', confidence: 'high' })
})

test.each(['DRAFT SALE AND PURCHASE AGREEMENT', 'Messrs Khor & Associates\nRe: Sale And Purchase Agreement'])(
  'an unsigned agreement under any title is refused, and never read as the IC label it prints: %s',
  (title) => {
    for (const denial of ['Not signed by the Purchaser.', 'This agreement has not been signed.'])
      expect(judge(`${title}\nMyKad No.: ${IC}\n${denial}\nName: Test Buyer One`).kind).toBe('no_match')
  }
)

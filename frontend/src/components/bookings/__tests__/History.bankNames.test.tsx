/** AC-A36: every loan-track History row names the bank its event belongs to. */
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CaseEvent, LoanApplication } from '@mortar/core'
import { CaseHistory } from '@/components/bookings/CaseHistory'
import { EvidenceLog } from '@/components/bookings/EvidenceLog'

const apps: LoanApplication[] = [
  { id: 'APP-1', bookingId: 'BK-T1', bank: 'Apex Bank', banker: 'Kelvin Teo' },
  { id: 'APP-2', bookingId: 'BK-T1', bank: 'Bumi Bank', banker: 'Aida Rahman' }
]
const event = (over: Partial<CaseEvent>): CaseEvent => ({
  id: 'EV-T0',
  bookingId: 'BK-T1',
  applicationId: null,
  track: 'loan',
  kind: 'loan_submitted',
  occurredAt: '2026-09-10T12:00:00+08:00',
  recordedAt: '2026-09-10T18:00:00+08:00',
  reportedBy: 'Tan Mei Ling',
  verifiedBy: 'Tan Mei Ling',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null,
  ...over
})
const EVENTS = [
  event({ id: 'EV-1', kind: 'loan_submitted', applicationId: 'APP-1', seq: 1 }),
  event({ id: 'EV-2', kind: 'loan_rejected', applicationId: 'APP-2', occurredAt: '2026-09-12T12:00:00+08:00', seq: 2 }),
  event({ id: 'EV-3', kind: 'buyer_contacted', track: 'sales', occurredAt: '2026-09-13T12:00:00+08:00', seq: 3 })
]
const rowWith = (text: string) =>
  screen.getAllByRole('row').find((row) => row.textContent?.includes(text)) as HTMLElement

describe('History bank names', () => {
  it('CaseHistory names the bank beside each loan event', () => {
    render(<CaseHistory events={EVENTS} track="all" onTrackChange={() => {}} applications={apps} />)
    expect(within(rowWith('Loan Submitted')).getByText(/Apex Bank/)).toBeTruthy()
    expect(within(rowWith('Loan Rejected')).getByText(/Bumi Bank/)).toBeTruthy()
  })

  it('EvidenceLog does too, and leaves rows with no application alone', () => {
    render(<EvidenceLog events={EVENTS} embedded applications={apps} />)
    expect(within(rowWith('Loan Rejected')).getByText(/Bumi Bank/)).toBeTruthy()
    const sales = rowWith('Buyer Contacted')
    expect(sales.textContent).not.toMatch(/Bank/)
  })

  it('still works without applications', () => {
    render(<CaseHistory events={EVENTS} track="all" onTrackChange={() => {}} />)
    expect(screen.queryByText(/Apex Bank/)).toBeNull()
    expect(rowWith('Loan Submitted')).toBeTruthy()
  })
})

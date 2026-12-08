/** AC-A36: Bank Applications shows each bank's wait, open document requests and decision note. */
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CaseSummary, LoanApplication } from '@mortar/core'
import { ApplicationsCard } from '@/components/bookings/ApplicationsCard'
import { stalledCase } from '@/pages/__tests__/mockSnapshot'

const apps: LoanApplication[] = [
  { id: 'APP-1', bookingId: 'BK-9002', bank: 'Apex Bank', banker: 'Kelvin Teo' },
  { id: 'APP-2', bookingId: 'BK-9002', bank: 'Bumi Bank', banker: 'Aida Rahman' },
  { id: 'APP-3', bookingId: 'BK-9002', bank: 'Crest Bank', banker: 'Lim Wei' },
  { id: 'APP-4', bookingId: 'BK-9002', bank: 'Delta Bank', banker: 'Siva Raj' }
]
const summary = stalledCase('BK-9002', {
  applications: [
    { id: 'APP-1', bank: 'Apex Bank', status: 'submitted', pendingWorkDays: 10, outstandingDocuments: [], note: null },
    {
      id: 'APP-2',
      bank: 'Bumi Bank',
      status: 'documents_pending',
      pendingWorkDays: null,
      outstandingDocuments: ['payslip', 'epf_statement'],
      note: null
    },
    {
      id: 'APP-3',
      bank: 'Crest Bank',
      status: 'rejected',
      pendingWorkDays: null,
      outstandingDocuments: [],
      note: 'DSR above the bank limit'
    },
    { id: 'APP-4', bank: 'Delta Bank', status: 'submitted', pendingWorkDays: 5, outstandingDocuments: [], note: null }
  ] as unknown as CaseSummary['applications']
})

const rowOf = (bank: string) => screen.getByText(bank).closest('li') as HTMLElement

describe('ApplicationsCard per-bank facts', () => {
  it('shows the working days each deciding bank has had', () => {
    render(<ApplicationsCard applications={apps} summary={summary} />)
    expect(within(rowOf('Apex Bank')).getByText(/10 Working Days/)).toBeTruthy()
    expect(within(rowOf('Delta Bank')).getByText(/5 Working Days/)).toBeTruthy()
  })

  it('marks a wait of 9 working days or more differently from a shorter one', () => {
    render(<ApplicationsCard applications={apps} summary={summary} />)
    const long = within(rowOf('Apex Bank')).getByText(/10 Working Days/)
    const short = within(rowOf('Delta Bank')).getByText(/5 Working Days/)
    // Marked by more than colour: a different element, class or label from the short wait.
    const marker = (el: HTMLElement) =>
      `${el.tagName}|${el.className}|${el.getAttribute('aria-label') ?? ''}|${el.getAttribute('data-state') ?? ''}|${el.parentElement?.className ?? ''}`
    expect(marker(long)).not.toBe(marker(short))
  })

  it('lists the documents a bank is waiting for, under that bank only', () => {
    render(<ApplicationsCard applications={apps} summary={summary} />)
    const bumi = within(rowOf('Bumi Bank'))
    expect(bumi.getByText(/Payslip/)).toBeTruthy()
    expect(bumi.getByText(/EPF Statement/)).toBeTruthy()
    expect(within(rowOf('Apex Bank')).queryByText(/Payslip/)).toBeNull()
  })

  it('shows the rejection or shortfall reason beside its bank', () => {
    render(<ApplicationsCard applications={apps} summary={summary} />)
    expect(within(rowOf('Crest Bank')).getByText(/DSR above the bank limit/)).toBeTruthy()
  })

  it('still renders an older summary with none of the new fields', () => {
    const old = stalledCase('BK-9002', { applications: [{ id: 'APP-1', bank: 'Apex Bank', status: 'submitted' }] })
    render(<ApplicationsCard applications={[apps[0]!]} summary={old} />)
    expect(screen.getByText('Apex Bank')).toBeTruthy()
    expect(screen.queryByText(/Working Days/)).toBeNull()
  })
})

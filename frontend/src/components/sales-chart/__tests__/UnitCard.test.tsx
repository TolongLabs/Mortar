import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { UnitCard } from '../UnitCard'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import type { UnitOverview } from '../unitOverview'

for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}

const CASE_OVERVIEW: UnitOverview = {
  kind: 'case',
  code: 'A-12-03',
  location: 'Block A · Floor 12 · Unit 03',
  state: 'needs_action',
  buyer: 'Raymond Tan Wei Hong',
  bookingId: 'BK-9001',
  price: 'RM 550,000',
  nextStep: 'Follow Up With Bank · Loan Admin · Tan Mei Ling'
}

const HELD_OVERVIEW: UnitOverview = {
  kind: 'held',
  code: 'C-03-01',
  location: 'Block C · Floor 03 · Unit 01',
  state: 'release_review',
  heldBy: 'Farah Izzati'
}

const AVAILABLE_OVERVIEW: UnitOverview = {
  kind: 'available',
  code: 'A-03-01',
  location: 'Block A · Floor 03 · Unit 01',
  state: 'available'
}

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  fetchProjectSettings: vi.fn(async () => ({ settings: DEFAULT_PROJECT_SETTINGS }))
}))

describe('UnitCard', () => {
  it.each([
    ['offers the comparison while the buyer has a concern', { buyerConcern: true }, true],
    ['not for a money worry', { buyerConcern: true, buyerConcernNote: 'Reconsidering Finances' }, false],
    ['not on a closed booking', { buyerConcern: true, stage: 'cancelled' }, false],
    ['not without a concern', {}, false]
  ] as const)('%s', async (_, over, offered) => {
    const row: BookingRow = {
      booking: booking('BK-9001'),
      summary: stalledCase('BK-9001', over),
      signals: null,
      confirmedKinds: new Set(),
      openTask: null
    }
    render(<UnitCard overview={CASE_OVERVIEW} row={row} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />)
    expect(screen.queryAllByRole('button', { name: 'Compare Nearby Projects' })).toHaveLength(offered ? 1 : 0)
  })

  it('renders a case overview with its three facts, status pill, and Open Case button', () => {
    const onOpenCase = vi.fn()
    render(<UnitCard overview={CASE_OVERVIEW} onOpenCase={onOpenCase} onClose={vi.fn()} showClose />)

    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(within(card).getByText('A-12-03')).toBeTruthy()
    expect(within(card).getByText('Needs Action')).toBeTruthy()
    expect(within(card).getByText('Block A · Floor 12 · Unit 03')).toBeTruthy()
    expect(within(card).getByText('Buyer')).toBeTruthy()
    expect(within(card).getByText('Raymond Tan Wei Hong')).toBeTruthy()
    expect(within(card).getByText('BK-9001')).toBeTruthy()
    expect(within(card).getByText('Booking Price')).toBeTruthy()
    expect(within(card).getByText('RM 550,000')).toBeTruthy()
    expect(within(card).getByText('Next Step')).toBeTruthy()
    expect(within(card).getByText('Follow Up With Bank · Loan Admin · Tan Mei Ling')).toBeTruthy()
    expect(within(card).queryByText('Booked On')).toBeNull()
    expect(within(card).queryByText('Loan And SPA')).toBeNull()

    fireEvent.click(within(card).getByRole('button', { name: 'Open Case' }))
    expect(onOpenCase).toHaveBeenCalledTimes(1)
  })

  it('renders a held unit with its desk owner and no Open Case button', () => {
    render(<UnitCard overview={HELD_OVERVIEW} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />)

    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(within(card).getByText('C-03-01')).toBeTruthy()
    expect(within(card).getByText('Release Review')).toBeTruthy()
    expect(within(card).getByText('Block C · Floor 03 · Unit 01')).toBeTruthy()
    expect(within(card).getByText('Held By Farah Izzati’s Desk')).toBeTruthy()
    expect(within(card).queryByRole('button', { name: 'Open Case' })).toBeNull()
  })

  it('renders an available unit with swatch and word once, with no second state line', () => {
    render(<UnitCard overview={AVAILABLE_OVERVIEW} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />)

    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(within(card).getByText('A-03-01')).toBeTruthy()
    expect(within(card).getAllByText(/Available/)).toHaveLength(1)
    expect(within(card).getByText('Block A · Floor 03 · Unit 01')).toBeTruthy()
    expect(within(card).queryByText('Available · Not Booked')).toBeNull()
    expect(within(card).queryByRole('button', { name: 'Open Case' })).toBeNull()
  })

  it('shows the close button only when showClose is true', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <UnitCard overview={CASE_OVERVIEW} onOpenCase={vi.fn()} onClose={onClose} showClose={false} />
    )
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()

    rerender(<UnitCard overview={CASE_OVERVIEW} onOpenCase={vi.fn()} onClose={onClose} showClose />)
    const close = screen.getByRole('button', { name: 'Close' })
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows a timeline tab tooltip with its brief status on keyboard focus', async () => {
    const row: BookingRow = {
      booking: booking('BK-9001'),
      summary: stalledCase('BK-9001'),
      signals: null,
      confirmedKinds: new Set(['documents_received', 'loan_submitted']),
      openTask: null
    }
    render(<UnitCard overview={CASE_OVERVIEW} row={row} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />)

    const booked = screen.getByLabelText('Booked, 2 Sep 2026')
    expect(booked.getAttribute('tabindex')).toBe('0')
    fireEvent.focus(booked)
    expect((await screen.findByRole('tooltip')).textContent).toContain('Booked, 2 Sep 2026')

    const current = screen.getByLabelText('Loan Submitted, Current Stage')
    fireEvent.focus(current)
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Loan Submitted, Current Stage'))

    const pending = screen.getByLabelText('Loan Approved, Not Reached')
    fireEvent.focus(pending)
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toContain('Loan Approved, Not Reached'))
  })

  it('has no fixed positioning classes on any element', () => {
    const { container } = render(
      <div data-testid="viewport">
        <UnitCard overview={CASE_OVERVIEW} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />
      </div>
    )
    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(card.parentElement).toBe(container.firstElementChild)
    for (const el of [card, ...card.querySelectorAll('*')]) {
      expect(el.getAttribute('class') ?? '').not.toMatch(/\bfixed\b/)
    }
  })
})

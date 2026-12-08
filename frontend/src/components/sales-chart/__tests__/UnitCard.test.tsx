import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { UnitCard } from '../UnitCard'
import type { UnitOverview } from '../unitOverview'

const CASE_OVERVIEW: UnitOverview = {
  kind: 'case',
  code: 'A-12-03',
  location: 'Block A · Floor 12 · Unit 03',
  state: 'needs_action',
  age: '18 Days Old',
  stalled: true,
  buyer: 'Raymond Tan Wei Hong',
  bookingId: 'BK-9001',
  price: 'RM 550,000',
  bookedOn: '12 Aug 2026',
  position: 'Waiting On Crestline Bank To Decide',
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

describe('UnitCard', () => {
  it('renders a case overview with its three facts, status pill, and Open Case button', () => {
    const onOpenCase = vi.fn()
    render(<UnitCard overview={CASE_OVERVIEW} onOpenCase={onOpenCase} onClose={vi.fn()} showClose />)

    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(within(card).getByText('A-12-03')).toBeTruthy()
    expect(within(card).getByText('Needs Action')).toBeTruthy()
    expect(within(card).getByText('Block A · Floor 12 · Unit 03')).toBeTruthy()
    expect(within(card).getByText('Buyer')).toBeTruthy()
    expect(within(card).getByText('Raymond Tan Wei Hong · BK-9001')).toBeTruthy()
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

  it('renders an available unit with swatch, word, and Available · Not Booked', () => {
    render(<UnitCard overview={AVAILABLE_OVERVIEW} onOpenCase={vi.fn()} onClose={vi.fn()} showClose />)

    const card = screen.getByRole('region', { name: 'Selected Unit' })
    expect(within(card).getByText('A-03-01')).toBeTruthy()
    expect(within(card).getByText('Available')).toBeTruthy()
    expect(within(card).getByText('Block A · Floor 03 · Unit 01')).toBeTruthy()
    expect(within(card).getByText('Available · Not Booked')).toBeTruthy()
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

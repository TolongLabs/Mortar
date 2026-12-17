import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TellAction } from '@mortar/core'
import { BookingRowAction } from '../BookingRowAction'

function action(over: Partial<TellAction>): TellAction {
  return {
    kind: 'none',
    channel: null,
    sentence: '',
    why: '',
    whyKind: null,
    say: null,
    valueRm: 0,
    urgency: 0,
    ...over
  } as TellAction
}

describe('a Bookings row with nothing to do (#654)', () => {
  it('shows its sentence once, with no kind chip and no why chip', () => {
    const { container } = render(
      <BookingRowAction action={action({ sentence: 'Waiting for the bank', why: 'Waiting for the bank' })} />
    )
    expect(screen.getAllByText('Waiting for the bank')).toHaveLength(1)
    expect(screen.queryByText('Nothing To Do')).toBeNull()
    expect(container.textContent).toBe('Waiting for the bank')
  })

  it('reads "Nothing to do" when the sentence is empty', () => {
    const { container } = render(<BookingRowAction action={action({})} />)
    expect(container.textContent).toBe('Nothing to do')
  })

  it('keeps the kind chip for a row that does have something to do', () => {
    render(<BookingRowAction action={action({ kind: 'call', sentence: 'Call the buyer', why: 'Offer ends soon' })} />)
    expect(screen.getByText('Call')).toBeTruthy()
    expect(screen.getByText('Offer ends soon')).toBeTruthy()
  })
})

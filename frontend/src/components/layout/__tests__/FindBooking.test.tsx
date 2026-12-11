import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { FindBooking } from '../FindBooking'

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: snapshot(), loading: false, error: null, refresh: vi.fn() })
}))

describe('FindBooking', () => {
  // The field itself is outline-none, so the ring has to come from its box; the global focus rule no longer reaches it.
  it('draws the focus ring around the search box on keyboard focus', () => {
    render(
      <MemoryRouter>
        <PersonaProvider>
          <FindBooking open onOpenChange={vi.fn()} title="Find A Booking" onPick={vi.fn()} returnFocusTo={() => null} />
        </PersonaProvider>
      </MemoryRouter>
    )
    const box = screen.getByLabelText('Unit, booking ID or buyer').closest('label')
    expect(box?.className).toContain('has-[input:focus-visible]:outline-v2-focus')
    expect(box?.className).toContain('has-[input:focus-visible]:outline-2')
  })
})

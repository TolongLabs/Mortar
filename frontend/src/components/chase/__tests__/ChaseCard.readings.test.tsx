/** AC-A33: a Today row shows how many Mortar AI readings wait for a person, and links to the Messages tab. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Booking, CaseSummary } from '@mortar/core'
import { ChaseCard } from '@/components/chase/ChaseCard'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import { nextStepFor } from '@/components/case/nextStep'
import { PersonaProvider } from '@/lib/persona'
import { booking as makeBooking, stalledCase } from '@/pages/__tests__/mockSnapshot'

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

function renderCard(
  readingsToReview?: number,
  booking: Booking = makeBooking('BK-9001'),
  summary: CaseSummary = stalledCase('BK-9001'),
  onToggleSelected: () => void = vi.fn()
) {
  const next = nextStepFor(booking, summary, NEXT_ACTION_LABELS)
  render(
    <MemoryRouter>
      <PersonaProvider>
        <ChaseCard
          booking={booking}
          summary={summary}
          step={next.defaultStep}
          readingsToReview={readingsToReview}
          onToggleSelected={onToggleSelected}
          onInspect={vi.fn()}
          onCreateTask={vi.fn()}
        />
      </PersonaProvider>
    </MemoryRouter>
  )
  return onToggleSelected
}

describe('ChaseCard readings to review', () => {
  it('shows one reading, singular, linking straight to the case Messages tab', () => {
    renderCard(1)
    const link = screen.getByRole('link', { name: /1 Reading To Review/ })
    expect(link.getAttribute('href')).toBe('/bookings/BK-9001?view=messages')
  })

  it('pluralises for several readings', () => {
    renderCard(3)
    expect(screen.getByRole('link', { name: /3 Readings To Review/ })).toBeTruthy()
  })

  it('shows nothing when no reading waits, or when the count is not given', () => {
    renderCard(0)
    expect(screen.queryByText(/To Review/)).toBeNull()
    cleanup()
    renderCard(undefined)
    expect(screen.queryByText(/To Review/)).toBeNull()
  })

  it('remains selectable for a stalled booking with a reading to review', () => {
    const onToggleSelected = renderCard(1)
    const checkbox = screen.getByRole('checkbox', { name: 'Select A-12-03 · Raymond Tan Wei Hong' })
    expect(checkbox).toBeTruthy()
    fireEvent.click(checkbox)
    expect(onToggleSelected).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /^Create Task/ })).toBeNull()
  })
})

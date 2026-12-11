/** #397: the quick view has no trigger of its own, so it hands focus back to whatever opened it. */
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CaseQuickView } from '@/components/bookings/CaseQuickView'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { PersonaProvider } from '@/lib/persona'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'

// The panel's own children are not under test and need the API.
vi.mock('@/components/bookings/WaitingOn', () => ({ WaitingOnPanel: () => null, CaseJourney: () => null }))
vi.mock('@/components/bookings/RecordUpdateForm', () => ({ RecordUpdateForm: () => null }))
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

const row: BookingRow = {
  booking: booking('BK-9006'),
  summary: stalledCase('BK-9006'),
  signals: null,
  confirmedKinds: new Set(),
  openTask: null
}

function Harness() {
  const [shown, setShown] = useState<BookingRow | null>(null)
  return (
    <>
      <button type="button" onClick={() => setShown(row)}>
        Quick View BK-9006
      </button>
      <CaseQuickView
        row={shown}
        referenceDate="2026-09-18"
        onClose={() => setShown(null)}
        onChanged={vi.fn(async () => {})}
      />
    </>
  )
}

describe('CaseQuickView focus', () => {
  it('returns focus to the row that opened it when Escape closes it', async () => {
    render(
      <MemoryRouter>
        <PersonaProvider>
          <Harness />
        </PersonaProvider>
      </MemoryRouter>
    )
    const opener = screen.getByRole('button', { name: 'Quick View BK-9006' })
    opener.focus()
    act(() => opener.click())
    const dialog = await screen.findByRole('dialog')
    expect(dialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.activeElement).toBe(opener)
  })

  it('closes with one Escape while the risk chip tooltip is showing', async () => {
    render(
      <MemoryRouter>
        <PersonaProvider>
          <Harness />
        </PersonaProvider>
      </MemoryRouter>
    )
    const opener = screen.getByRole('button', { name: 'Quick View BK-9006' })
    opener.focus()
    act(() => opener.click())
    const dialog = await screen.findByRole('dialog')
    const chip = dialog.querySelector<HTMLButtonElement>('button[data-state]')!
    act(() => chip.focus())
    await screen.findByRole('tooltip')
    fireEvent.keyDown(chip, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

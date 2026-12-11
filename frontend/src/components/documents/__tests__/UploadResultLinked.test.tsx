/**
 * #211: the Already Linked card. It reuses the result card parts (pill, message, Open Booking, Choose
 * Another File) and offers nothing to change: no Attach To A Booking, no Remove File, no Undo, no review.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '@mortar/core'
import { UploadResultCard } from '../UploadResult'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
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
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

const api = vi.hoisted(() => ({
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const booking = { id: 'BK-1', unit: 'Z-01-01', buyer: { name: 'Test Buyer' } } as unknown as Booking
const DOC = {
  id: 'D1',
  fileName: 'payslip.pdf',
  mime: 'application/pdf',
  size: 1,
  bookingId: 'BK-1',
  docType: null
} as never
const linked = {
  outcome: 'linked',
  bookingId: 'BK-1',
  eventId: 'EV-1',
  undoUntil: null,
  message: 'payslip.pdf is already linked to this booking, so nothing changed.',
  reasons: []
} as never

const onAnother = vi.fn()
const card = (result = linked, bookings: Booking[] = [booking]) =>
  render(
    <MemoryRouter>
      <UploadResultCard
        document={DOC}
        result={result}
        bookings={bookings}
        applications={[]}
        today="2026-12-08"
        reviewer="Tester"
        onAnother={onAnother}
        onChanged={async () => {}}
      />
    </MemoryRouter>
  )

beforeEach(() => vi.clearAllMocks())

describe('the Already Linked card', () => {
  it('says Already Linked, shows the server message and the unit', () => {
    card()
    expect(screen.getByText('Already Linked')).toBeTruthy()
    expect(screen.getByText(/already linked to this booking/)).toBeTruthy()
    expect(screen.getByText('Z-01-01')).toBeTruthy()
    expect(screen.queryByText(/Could Not Match/i)).toBeNull()
    expect(screen.queryByText(/Needs Your Check/i)).toBeNull()
    expect(screen.queryByText(/Updated Automatically/i)).toBeNull()
  })

  it('offers Open Booking to that booking and Choose Another File', () => {
    card()
    expect(screen.getByRole('link', { name: /Open Booking/i }).getAttribute('href')).toBe('/bookings/BK-1')
    fireEvent.click(screen.getByRole('button', { name: /Choose Another File/i }))
    expect(onAnother).toHaveBeenCalledTimes(1)
  })

  it('offers nothing that changes the booking or the file', () => {
    card()
    for (const name of [
      /Attach To A Booking/i,
      /Remove File/i,
      /^Undo/i,
      /^Confirm/i,
      /Dismiss/i,
      /Pick Another Booking/i
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull()
    }
    expect(api.dismissDocument).not.toHaveBeenCalled()
  })

  it('still shows Open Booking when the booking is not in the snapshot', () => {
    card(linked, [])
    expect(screen.getByRole('link', { name: /Open Booking/i }).getAttribute('href')).toBe('/bookings/BK-1')
  })

  it('does not show the Could Not Match card for the other outcomes by mistake', () => {
    card({ ...(linked as object), outcome: 'no_match', bookingId: null } as never)
    expect(screen.getByText(/Could Not Match/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Attach To A Booking/i })).toBeTruthy()
    expect(screen.queryByText('Already Linked')).toBeNull()
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking } from '@mortar/core'
import { AddMessageForm } from '@/components/bookings/AddMessageForm'
import { postMessage } from '@/lib/api'
import { EXTRACTION_9001 } from './snapshotFixture'

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postMessage: vi.fn(async () => ({ message: {}, extraction: EXTRACTION_9001, event: null })),
  reviewEvent: vi.fn()
}))

// The date field opens inline: Radix's popover positioning stalls jsdom (see inlinePopover).
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

// Radix places the select menu with floating-ui, which needs observers,
// pointer capture and scrolling that jsdom lacks.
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

const BOOKING: Booking = {
  id: 'BK-9001',
  project: 'Aster Heights',
  unit: 'A-12-03',
  priceRm: 550000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Raymond Tan Wei Hong',
    ic: '••••••-••-9001',
    phone: '+•• ••-••• 9001',
    age: 31,
    grossMonthlyIncomeRm: 9500,
    monthlyCommitmentsRm: 600,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Khor & Associates'
}

function renderForm() {
  return render(
    <AddMessageForm booking={BOOKING} banker="Siti" referenceDate="2026-09-18" bare onAdded={async () => {}} />
  )
}

describe('AddMessageForm Use Sample', () => {
  beforeEach(() => {
    vi.mocked(postMessage).mockClear()
  })

  it('fills in a banker message for this booking and sends nothing', () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Use Sample' }))

    const body = (screen.getByLabelText('Message') as HTMLTextAreaElement).value
    expect(body).toContain(BOOKING.unit)
    expect(body).toContain(BOOKING.buyer.name)
    expect(screen.getByLabelText('Sender Role').textContent).toBe('Banker')
    expect((screen.getByLabelText('Sender Name') as HTMLInputElement).value).toBe('Siti')
    expect(postMessage).not.toHaveBeenCalled()
  })

  it('sends the sample, edited or not, only when Add Message is clicked', async () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Use Sample' }))
    const filled = (screen.getByLabelText('Message') as HTMLTextAreaElement).value
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: `${filled} Thanks.` } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

    await waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postMessage).mock.calls[0][0]).toMatchObject({
      bookingId: 'BK-9001',
      senderRole: 'banker',
      senderName: 'Siti',
      body: `${filled} Thanks.`
    })
  })

  it('is disabled while a message is sending', async () => {
    vi.mocked(postMessage).mockReturnValueOnce(new Promise(() => {}))
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Use Sample' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Use Sample' }) as HTMLButtonElement).disabled).toBe(true)
    )
  })
})

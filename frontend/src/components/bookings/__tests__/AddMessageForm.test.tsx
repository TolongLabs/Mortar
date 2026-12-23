import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Booking } from '@mortar/core'
import { AddMessageForm } from '@/components/bookings/AddMessageForm'
import { postMessage } from '@/lib/api'
import { EXTRACTION_9001 } from './snapshotFixture'

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  postMessage: vi.fn(async () => ({ message: {}, extraction: EXTRACTION_9001, event: null, reason: null })),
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

describe('AddMessageForm Fill An Example', () => {
  beforeEach(() => {
    vi.mocked(postMessage).mockClear()
  })

  it('fills in a banker message for this booking and sends nothing', () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))

    const body = (screen.getByLabelText('Message') as HTMLTextAreaElement).value
    expect(body).toContain(BOOKING.unit)
    expect(body).toContain(BOOKING.buyer.name)
    expect(screen.getByLabelText('Sender Role').textContent).toBe('Banker')
    expect((screen.getByLabelText('Sender Name') as HTMLInputElement).value).toBe('Siti')
    expect(postMessage).not.toHaveBeenCalled()
  })

  it('sends the sample, edited or not, only when Add Message is clicked', async () => {
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))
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
    // The form clears only once the message is in.
    await waitFor(() => expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe(''))
  })

  it('is disabled while a message is sending', async () => {
    vi.mocked(postMessage).mockReturnValueOnce(new Promise(() => {}))
    renderForm()

    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))

    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Fill An Example' }) as HTMLButtonElement).disabled).toBe(true)
    )
  })
})

// Issue #583: a loan update is proposed only for the bank the message is about.
describe('AddMessageForm with two banks', () => {
  const BANKS = [
    { id: 'APP-1', bookingId: 'BK-9001', bank: 'Malayan Trust Bank', banker: 'Faridah Osman' },
    { id: 'APP-2', bookingId: 'BK-9001', bank: 'Crestline Bank', banker: 'Bernard Lim' }
  ]
  const show = (applications: typeof BANKS) => {
    const onRecord = vi.fn()
    render(
      <AddMessageForm
        booking={BOOKING}
        banker={applications[applications.length - 1].banker}
        referenceDate="2026-09-18"
        bare
        applications={applications}
        reviewer="Tan Mei Ling"
        onRecord={onRecord}
        onAdded={async () => {}}
      />
    )
    return onRecord
  }
  const chooseBanker = () => {
    fireEvent.keyDown(screen.getByLabelText('Sender Role'), { key: 'Enter' })
    fireEvent.click(screen.getByRole('option', { name: 'Banker' }))
    return (screen.getByLabelText('Sender Name') as HTMLInputElement).value
  }

  it('fills in the only banker, and leaves the name to a person when there are two', () => {
    show(BANKS.slice(0, 1))
    expect(chooseBanker()).toBe('Faridah Osman')
    document.body.innerHTML = ''
    show(BANKS)
    expect(chooseBanker()).toBe('')
  })

  it('takes back a banker it filled in when a second bank arrives, and keeps one a person typed', () => {
    const form = (applications: typeof BANKS) => (
      <AddMessageForm
        booking={BOOKING}
        banker={applications[applications.length - 1].banker}
        referenceDate="2026-09-18"
        bare
        applications={applications}
        onAdded={async () => {}}
      />
    )
    const { rerender } = render(form(BANKS.slice(0, 1)))
    expect(chooseBanker()).toBe('Faridah Osman')
    rerender(form(BANKS))
    const name = screen.getByLabelText('Sender Name') as HTMLInputElement
    expect(name.value).toBe('')
    fireEvent.change(name, { target: { value: 'Bernard Lim' } })
    rerender(form(BANKS.slice(0, 1)))
    expect(name.value).toBe('Bernard Lim')
  })

  it('gives the reason the server read it with, and opens Record An Update', async () => {
    vi.mocked(postMessage).mockResolvedValueOnce({
      message: {
        id: 'MSG-1',
        bookingId: 'BK-9001',
        senderRole: 'buyer',
        senderName: 'Raymond Tan Wei Hong',
        language: 'en',
        sentAt: '2026-09-18T10:00:00+08:00',
        // Judged on the banks on screen alone, this one would say Crestline Bank had stopped deciding.
        body: 'Crestline Bank approved.',
        origin: 'live'
      },
      extraction: EXTRACTION_9001,
      event: null,
      reason: 'Mortar AI could not tell which bank this is about.'
    })
    const onRecord = show(BANKS)
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'The loan is approved.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))
    await waitFor(() => expect(screen.queryByText('Mortar AI could not tell which bank this is about.')).not.toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Record An Update' }))
    expect(onRecord).toHaveBeenCalledExactlyOnceWith('MSG-1')
  })

  it('keeps Confirm off until the bank it would update is on screen', async () => {
    const event = {
      id: 'EV-1',
      status: 'provisional',
      track: 'loan',
      kind: 'documents_received',
      applicationId: 'APP-2'
    }
    vi.mocked(postMessage).mockResolvedValueOnce({
      message: { body: 'Received.', senderName: 'Bernard Lim', senderRole: 'banker' },
      extraction: EXTRACTION_9001,
      event
    } as never)
    const form = (applications: typeof BANKS) => (
      <AddMessageForm
        booking={BOOKING}
        referenceDate="2026-09-18"
        bare
        applications={applications}
        reviewer="Tan Mei Ling"
        onAdded={async () => {}}
      />
    )
    const { rerender } = render(form(BANKS.slice(0, 1)))
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Received.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add Message' }))
    const confirm = (await screen.findByRole('button', { name: 'Confirm' })) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    expect(screen.queryByText('No Bank')).toBeNull()
    rerender(form(BANKS))
    expect(screen.queryByText('Crestline Bank')).not.toBeNull()
    expect(confirm.disabled).toBe(false)
  })
})

/**
 * #211: Already Linked result card state (AC2) and existing outcomes kept (AC3).
 * Synthetic data only.
 */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { UploadResultCard } from '../UploadResult'
import { UploadDocumentPage } from '@/pages/UploadDocumentPage'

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
  uploadDocument: vi.fn(),
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const refresh = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: null, loading: false, error: null, refresh, ensure: () => {} }),
  useCases: () => []
}))

const booking = { id: 'BK-L1', unit: 'L-01-01', buyer: { name: 'Sample Buyer' } } as unknown as Booking
const doc = {
  id: 'D-L1',
  fileName: 'linked-file.pdf',
  mime: 'application/pdf',
  size: 1024,
  bookingId: 'BK-L1',
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z',
  docType: 'payslip'
}

const renderCard = (
  result: {
    outcome: string
    bookingId: string | null
    eventId: string | null
    undoUntil: string | null
    message: string
    reasons: string[]
  },
  onAnother = vi.fn()
) => ({
  onAnother,
  ...render(
    <MemoryRouter>
      <UploadResultCard
        document={doc}
        result={result as never}
        bookings={[booking]}
        applications={[]}
        cases={[]}
        today="2026-12-08"
        reviewer="Nurul Aina"
        onAnother={onAnother}
        onChanged={async () => {}}
      />
    </MemoryRouter>
  )
})

beforeEach(() => vi.clearAllMocks())

describe('UploadResultCard Already Linked state (AC2)', () => {
  const linkedResult = {
    outcome: 'linked',
    bookingId: 'BK-L1',
    eventId: 'EV-LINK-1',
    undoUntil: null,
    message: 'Already uploaded: linked-file.pdf is already on this booking, so nothing changed.',
    reasons: []
  }

  it('shows Already Linked with Open Booking and Choose Another File, and no Attach To A Booking or Remove File', () => {
    const onAnother = vi.fn()
    renderCard(linkedResult, onAnother)

    expect(screen.getByText('Already Linked')).toBeTruthy()
    expect(screen.queryByText('Could Not Match')).toBeNull()
    expect(screen.getByText('linked-file.pdf')).toBeTruthy()
    expect(screen.getByText(linkedResult.message)).toBeTruthy()

    const openLink = screen.getByRole('link', { name: 'Open Booking' })
    expect(openLink.getAttribute('href')).toBe('/bookings/BK-L1')

    const chooseAnother = screen.getByRole('button', { name: 'Choose Another File' })
    fireEvent.click(chooseAnother)
    expect(onAnother).toHaveBeenCalledTimes(1)

    expect(screen.queryByRole('button', { name: /Attach To A Booking/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove File/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Undo$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Confirm$/ })).toBeNull()
  })

  it('renders Already Linked card on UploadDocumentPage when uploadDocument returns outcome linked', async () => {
    api.uploadDocument.mockResolvedValueOnce({ document: doc, result: linkedResult })
    render(
      <MemoryRouter>
        <PersonaProvider>
          <UploadDocumentPage />
        </PersonaProvider>
      </MemoryRouter>
    )

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['x'], 'linked-file.pdf', { type: 'application/pdf' })
    Object.defineProperty(file, 'size', { value: 1024 })
    fireEvent.change(input, { target: { files: [file] } })

    // The file sits in its own group: the Already Linked section holds it, the summary counts it there.
    const linkedGroup = await screen.findByRole('region', { name: 'Already Linked' })
    expect(within(linkedGroup).getByText('linked-file.pdf')).toBeTruthy()
    expect(within(linkedGroup).getByRole('heading', { name: /Already Linked/ }).textContent).toMatch(
      /Already Linked\s*1/
    )
    expect(screen.getByRole('status').textContent).toContain('1 Already Linked')
    expect(screen.queryByRole('region', { name: 'Could Not Match' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Open Booking' }).getAttribute('href')).toBe('/bookings/BK-L1')
    expect(screen.getByRole('button', { name: 'Choose Another File' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Attach To A Booking/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remove File/ })).toBeNull()
  })
})

describe('UploadResultCard existing outcomes stay unchanged (AC3)', () => {
  it('auto outcome still renders Updated Automatically with Undo and Open Booking', () => {
    renderCard({
      outcome: 'auto',
      bookingId: 'BK-L1',
      eventId: 'EV-AUTO-1',
      undoUntil: new Date(Date.now() + 3600_000).toISOString(),
      message: 'Updated automatically.',
      reasons: []
    })
    expect(screen.getByText('Updated Automatically')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Booking' })).toBeTruthy()
  })

  it('proposal outcome still renders Needs Your Check with Confirm, Pick Another Booking and Dismiss', () => {
    renderCard({
      outcome: 'proposal',
      bookingId: 'BK-L1',
      eventId: 'EV-PROP-1',
      undoUntil: null,
      message: 'Check this update',
      reasons: []
    })
    expect(screen.getByText('Needs Your Check')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pick Another Booking' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy()
  })

  it('no_match outcome still renders Could Not Match with Attach To A Booking and Remove File', () => {
    renderCard({
      outcome: 'no_match',
      bookingId: null,
      eventId: null,
      undoUntil: null,
      message: 'Could not match.',
      reasons: []
    })
    expect(screen.getByText('Could Not Match')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Choose Another File' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Attach To A Booking' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove File' })).toBeTruthy()
  })
})

/**
 * #211: the Upload page shows the Already Linked card when the server answers outcome `linked`.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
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

import { UploadDocumentPage } from '../UploadDocumentPage'

const api = vi.hoisted(() => ({
  uploadDocument: vi.fn(),
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const snapshot = buildSnapshot()
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot, loading: false, error: null, refresh: async () => {}, ensure: () => {} }),
  useCases: () => []
}))

const DOC = {
  id: 'D1',
  fileName: 'Payslip-Mar.pdf',
  mime: 'application/pdf',
  size: 1000,
  bookingId: 'BK-9001',
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z'
}

beforeEach(() => vi.clearAllMocks())

describe('uploading a file that is already linked', () => {
  it('shows Already Linked with Open Booking, then Choose Another File returns to the drop area', async () => {
    api.uploadDocument.mockResolvedValue({
      document: DOC,
      result: {
        outcome: 'linked',
        bookingId: 'BK-9001',
        eventId: 'EV-1',
        undoUntil: null,
        message: 'Payslip-Mar.pdf is already linked to this booking, so nothing changed.',
        reasons: []
      }
    })
    render(
      <MemoryRouter initialEntries={['/documents/upload']}>
        <PersonaProvider>
          <UploadDocumentPage />
        </PersonaProvider>
      </MemoryRouter>
    )
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'Payslip-Mar.pdf', { type: 'application/pdf' })] } })
    expect(await screen.findByText('Already Linked')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Open Booking/i }).getAttribute('href')).toBe('/bookings/BK-9001')
    expect(screen.queryByRole('button', { name: /Attach To A Booking|Remove File/i })).toBeNull()
    expect(screen.queryByText(/Could Not Match/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Choose Another File/i }))
    expect(await screen.findByText(/Drop A File Here, Or Pick One/i)).toBeTruthy()
  })
})

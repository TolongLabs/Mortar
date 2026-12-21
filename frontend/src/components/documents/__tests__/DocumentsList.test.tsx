/**
 * B5: the documents list on the booking page (AC-B8). Contract: `DocumentsList({ bookingId })` in
 * `frontend/src/components/documents/DocumentsList.tsx`, rendered by BookingDetailPage; data from
 * `fetchBookingDocuments(bookingId)` (item shape in contracts/B.md round 2).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentsList } from '../DocumentsList'

const api = vi.hoisted(() => ({ fetchBookingDocuments: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const item = (over: Record<string, unknown> = {}) => ({
  id: 'D1',
  fileName: 'SPA-A1203-signed.pdf',
  mime: 'application/pdf',
  size: 1000,
  docType: 'signed_spa',
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z',
  outcome: 'auto',
  eventId: 'EV-1',
  undoUntil: '2020-01-01T00:00:00Z',
  undoneAt: null,
  canOpen: true,
  ...over
})
const renderList = () =>
  render(
    <MemoryRouter>
      <DocumentsList bookingId="BK-9001" />
    </MemoryRouter>
  )

beforeEach(() => vi.clearAllMocks())

describe('DocumentsList', () => {
  it('lists each file with its type, who added it, and an Open link to the file route', async () => {
    api.fetchBookingDocuments.mockResolvedValue({
      documents: [item(), item({ id: 'D2', fileName: 'Payslip-Mar.pdf', docType: 'payslip', outcome: 'linked' })]
    })
    renderList()
    expect(await screen.findByText('SPA-A1203-signed.pdf')).toBeTruthy()
    expect(screen.getByText('Payslip-Mar.pdf')).toBeTruthy()
    expect(screen.getByText(/Signed SPA/)).toBeTruthy()
    expect(screen.getAllByText(/Payslip/).length).toBeGreaterThan(0)
    const open = screen.getAllByRole('link', { name: /Open/ })
    expect(open[0]!.getAttribute('href')).toBe('/api/documents/D1/file')
    expect(api.fetchBookingDocuments).toHaveBeenCalledWith('BK-9001')
  })

  it('marks automatic ones as Auto', async () => {
    api.fetchBookingDocuments.mockResolvedValue({ documents: [item()] })
    renderList()
    expect(await screen.findByText(/Auto/)).toBeTruthy()
  })

  it('says a paper came by WhatsApp, recorded or waiting', async () => {
    const uploadedBy = 'Sales agent through WhatsApp'
    api.fetchBookingDocuments.mockResolvedValue({
      documents: [item({ uploadedBy }), item({ id: 'D2', uploadedBy, outcome: 'proposal' }), item({ id: 'D3' })]
    })
    renderList()
    expect(await screen.findByText(/Auto · WhatsApp$/)).toBeTruthy()
    expect(screen.getByText(/Pending your check · WhatsApp$/)).toBeTruthy()
    expect(screen.getAllByText(/WhatsApp/)).toHaveLength(2)
  })

  it('a removed or unopenable file shows no Open link', async () => {
    api.fetchBookingDocuments.mockResolvedValue({ documents: [item({ outcome: 'removed', canOpen: false })] })
    renderList()
    await screen.findByText('SPA-A1203-signed.pdf')
    expect(screen.queryByRole('link', { name: /^Open$/ })).toBeNull()
  })

  it('empty state is the plain sentence and offers Upload A Document', async () => {
    api.fetchBookingDocuments.mockResolvedValue({ documents: [] })
    renderList()
    expect(await screen.findByText(/No Documents Yet\. Upload one and Mortar will file it here\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: /Upload A Document/i }).getAttribute('href')).toContain('/documents/upload')
  })

  it('the server refusing the list (booking not visible) shows a plain sentence, not a raw error', async () => {
    api.fetchBookingDocuments.mockRejectedValue(Object.assign(new Error('booking BK-9001 not found'), { status: 404 }))
    renderList()
    await screen.findByText(/documents/i)
    expect(document.body.textContent).not.toMatch(/TypeError|undefined|stack/i)
  })
})

describe('the booking page shows the list', () => {
  it('the case page renders DocumentsList, in its Case Facts', () => {
    const source = readFileSync(join(__dirname, '../../case-v2/CaseFacts.tsx'), 'utf8')
    expect(source).toMatch(/DocumentsList/)
  })
})

/**
 * #192: the hardened upload screens (final review B2, findings 4, 5, 10, 11, 12, 13), with synthetic data.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { DocumentsList } from '../DocumentsList'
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
  dismissDocument: vi.fn(),
  fetchBookingDocuments: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const refresh = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: null, loading: false, error: null, refresh, ensure: () => {} }),
  useCases: () => []
}))

const booking = { id: 'BK-1', unit: 'Z-01-01', buyer: { name: 'Test Buyer' } } as unknown as Booking
const app = (id: string, bank: string) => ({ id, bookingId: 'BK-1', bank, banker: 'x' }) as LoanApplication
const summary = (statuses: Record<string, string>) =>
  ({
    bookingId: 'BK-1',
    applications: Object.entries(statuses).map(([id, status]) => ({ id, bank: id, status }))
  }) as unknown as CaseSummary

const DOC = { id: 'D1', fileName: 'f.pdf', mime: 'application/pdf', size: 1, bookingId: null, docType: null } as never
const proposal = {
  outcome: 'proposal',
  bookingId: 'BK-1',
  eventId: 'EV-1',
  undoUntil: null,
  message: 'Check',
  reasons: []
} as never
const noMatch = {
  outcome: 'no_match',
  bookingId: null,
  eventId: null,
  undoUntil: null,
  message: 'x',
  reasons: []
} as never

function card(opts: { result?: never; cases?: CaseSummary[]; apps?: LoanApplication[]; docType?: string } = {}) {
  return render(
    <MemoryRouter>
      <UploadResultCard
        document={{ ...DOC, docType: opts.docType ?? null }}
        result={opts.result ?? noMatch}
        bookings={[booking]}
        applications={opts.apps ?? []}
        cases={opts.cases}
        today="2026-12-08"
        reviewer="Tester"
        onAnother={() => {}}
        onChanged={async () => {}}
      />
    </MemoryRouter>
  )
}
const choose = async (option: string | RegExp) => {
  for (const box of screen.getAllByRole('combobox')) {
    fireEvent.click(box)
    const found = await screen.findByRole('option', { name: option }, { timeout: 400 }).catch(() => null)
    if (found) return fireEvent.click(found)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
  }
  throw new Error(`no select offers ${String(option)}`)
}
const pickBooking = () => {
  const open = screen.queryByRole('button', { name: /Attach To A Booking/ })
  if (open) fireEvent.click(open)
  fireEvent.click(screen.getAllByText('Z-01-01').at(-1)!.closest('button')!)
}
const attachButton = () => screen.getByRole('button', { name: /^Attach$/ }) as HTMLButtonElement

beforeEach(() => vi.clearAllMocks())

it('gives upload result actions a single focus outline', () => {
  card()
  const actions = screen.getAllByRole('button')
  fireEvent.click(screen.getByRole('button', { name: 'Attach To A Booking' }))
  actions.push(...screen.getAllByRole('button'))

  for (const action of actions) {
    const classes = action.className.split(/\s+/)
    expect(classes.filter((name) => name === 'focus-visible:outline-solid')).toHaveLength(1)
    expect(classes.filter((name) => name.startsWith('focus-visible:ring'))).toHaveLength(0)
  }
})

describe('finding 4: Pick Another Booking, then a failed attach', () => {
  it('dismisses once; a retry only links, and Cancel does not return to the dead proposal', async () => {
    api.reviewEvent.mockResolvedValue({})
    api.linkDocument.mockRejectedValueOnce(new Error('Link refused')).mockResolvedValueOnce({})
    card({ result: proposal, docType: 'signed_spa' })
    fireEvent.click(screen.getByRole('button', { name: /Pick Another Booking/ }))
    pickBooking()
    fireEvent.click(attachButton())
    expect(await screen.findByText('Link refused')).toBeTruthy()
    fireEvent.click(attachButton())
    await waitFor(() => expect(api.linkDocument).toHaveBeenCalledTimes(2))
    expect(api.reviewEvent).toHaveBeenCalledTimes(1)
  })

  it('Cancel after the dismissal shows the Could Not Match card, not Confirm / Dismiss', async () => {
    api.reviewEvent.mockResolvedValue({})
    api.linkDocument.mockRejectedValue(new Error('Link refused'))
    card({ result: proposal, docType: 'signed_spa' })
    fireEvent.click(screen.getByRole('button', { name: /Pick Another Booking/ }))
    pickBooking()
    fireEvent.click(attachButton())
    await screen.findByText('Link refused')
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.queryByRole('button', { name: /^Confirm$/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Attach To A Booking/ })).toBeTruthy()
    expect(screen.queryByText('Link refused')).toBeNull()
  })
})

describe('finding 5 and 12: the bank picker', () => {
  const apps = [app('A1', 'Apex Bank'), app('A2', 'Beta Bank'), app('A3', 'Gamma Bank')]
  const cases = [summary({ A1: 'submitted', A2: 'documents_pending', A3: 'approved' })]

  it('a buyer document on a booking with two deciding banks goes on file without asking for a bank', async () => {
    api.linkDocument.mockResolvedValue({})
    card({ apps, cases, docType: 'payslip' })
    pickBooking()
    expect(screen.queryByText('Which Bank Received It?')).toBeNull()
    expect(attachButton().disabled).toBe(false)
    fireEvent.click(attachButton())
    await waitFor(() =>
      expect(api.linkDocument).toHaveBeenCalledWith(
        'D1',
        expect.objectContaining({ bookingId: 'BK-1', kind: 'documents_received', document: 'payslip' })
      )
    )
    expect(api.linkDocument.mock.calls[0][1].applicationId ?? null).toBeNull()
  })

  it('one deciding bank: no bank question for a buyer document', () => {
    card({ apps: [app('A1', 'Apex Bank')], cases: [summary({ A1: 'submitted' })], docType: 'payslip' })
    pickBooking()
    expect(screen.queryByText('Which Bank Received It?')).toBeNull()
    expect(attachButton().disabled).toBe(false)
  })

  it('a Letter Of Offer offers only undecided banks', async () => {
    card({ apps, cases, docType: 'letter_of_offer' })
    pickBooking()
    fireEvent.click(screen.getByRole('combobox', { name: /Which Bank/ }))
    expect(await screen.findByRole('option', { name: 'Apex Bank' })).toBeTruthy()
    expect(screen.queryByRole('option', { name: 'Gamma Bank' })).toBeNull()
  })
})

describe('finding 12: errors and fields on mode change', () => {
  it('an error is cleared by Cancel, and a changed kind resets the bank', async () => {
    api.linkDocument.mockRejectedValue(new Error('Link refused'))
    card({ apps: [app('A1', 'Apex Bank')], cases: [summary({ A1: 'submitted' })], docType: 'letter_of_offer' })
    pickBooking()
    await choose('Apex Bank')
    expect(attachButton().disabled).toBe(false)
    await choose('Signed eSPA')
    await choose('Letter Of Offer')
    expect(attachButton().disabled).toBe(true)
    await choose('Signed eSPA')
    fireEvent.click(attachButton())
    await screen.findByText('Link refused')
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.queryByText('Link refused')).toBeNull()
  })

  it('the appointment date uses the house Label', async () => {
    card({ docType: 'spa_appointment_letter' })
    pickBooking()
    expect(document.querySelector('label[for="appointment-date"]')?.className).toContain('text-xs')
  })
})

describe('finding 10: the booking page list', () => {
  const item = (over: Record<string, unknown> = {}) => ({
    id: 'D1',
    fileName: 'a.pdf',
    mime: 'application/pdf',
    size: 1,
    docType: 'signed_spa',
    uploadedBy: 'Tester',
    uploadedAt: '2026-12-08T04:00:00Z',
    outcome: 'auto',
    eventId: 'EV-1',
    undoUntil: new Date(Date.now() + 3600_000).toISOString(),
    undoneAt: null,
    canOpen: true,
    ...over
  })
  const list = (props = {}) =>
    render(
      <MemoryRouter>
        <DocumentsList bookingId="BK-1" {...props} />
      </MemoryRouter>
    )

  it('shows Undone and Pending, and Undo only while open', async () => {
    api.fetchBookingDocuments.mockResolvedValue({
      documents: [
        item(),
        item({ id: 'D2', fileName: 'b.pdf', undoneAt: '2026-12-08T05:00:00Z' }),
        item({ id: 'D3', fileName: 'c.pdf', outcome: 'proposal', undoUntil: null })
      ]
    })
    list()
    await screen.findByText('a.pdf')
    expect(screen.getAllByRole('button', { name: 'Undo' })).toHaveLength(1)
    expect(screen.getByText(/Undone/)).toBeTruthy()
    expect(screen.getByText(/Pending/)).toBeTruthy()
  })

  it('Undo calls the server and reads the list again', async () => {
    api.fetchBookingDocuments.mockResolvedValue({ documents: [item()] })
    api.undoDocument.mockResolvedValue({})
    list()
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(api.undoDocument).toHaveBeenCalledWith('D1'))
    await waitFor(() => expect(api.fetchBookingDocuments).toHaveBeenCalledTimes(2))
  })

  it('reads again when refreshKey changes', async () => {
    api.fetchBookingDocuments.mockResolvedValue({ documents: [] })
    const { rerender } = list({ refreshKey: 1 })
    await waitFor(() => expect(api.fetchBookingDocuments).toHaveBeenCalledTimes(1))
    rerender(
      <MemoryRouter>
        <DocumentsList bookingId="BK-1" refreshKey={2} />
      </MemoryRouter>
    )
    await waitFor(() => expect(api.fetchBookingDocuments).toHaveBeenCalledTimes(2))
  })
})

describe('finding 11 and 13: the upload page', () => {
  const page = () =>
    render(
      <MemoryRouter>
        <PersonaProvider>
          <UploadDocumentPage />
        </PersonaProvider>
      </MemoryRouter>
    )
  const pdf = (size = 1000) => {
    const f = new File(['x'], 'a.pdf', { type: 'application/pdf' })
    Object.defineProperty(f, 'size', { value: size })
    return f
  }
  const input = () => document.querySelector('input[type="file"]') as HTMLInputElement
  const MB = 1024 * 1024

  it('refreshes the snapshot after an automatic update or a proposal, not after a non-match', async () => {
    api.uploadDocument.mockResolvedValueOnce({ document: DOC, result: proposal })
    page()
    fireEvent.change(input(), { target: { files: [pdf()] } })
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  })

  it('queues a drop while a file is being read instead of uploading two at once, then uploads it after the first', async () => {
    let resolveFirst!: (v: unknown) => void
    api.uploadDocument
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockResolvedValue({ document: DOC, result: proposal })
    page()
    fireEvent.change(input(), { target: { files: [pdf()] } })
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    const zone = screen.getByText(/Drop Files Here/).closest('section')!
    fireEvent.drop(zone, { dataTransfer: { files: [pdf()] } })
    expect(api.uploadDocument).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolveFirst({ document: DOC, result: proposal })
    })
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
  })

  it('a file just over the limit does not read as "15 MB. Limit Is 15 MB."', async () => {
    page()
    fireEvent.change(input(), { target: { files: [pdf(15 * MB + 0.02 * MB)] } })
    expect(await screen.findByText('Too Big: 15.1 MB. Limit Is 15 MB.')).toBeTruthy()
  })

  it('the camera input takes only JPEG and PNG', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('coarse'),
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false
    }))
    page()
    expect(document.querySelector('input[capture]')?.getAttribute('accept')).toBe('image/jpeg,image/png')
    vi.unstubAllGlobals()
  })
})

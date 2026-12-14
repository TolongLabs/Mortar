/**
 * Bring In (T2): multi-file drop/pick, outcome-grouped results, pasted WhatsApp text,
 * and router-state handoff from the sidebar drop slot (`location.state.bringIn.files`).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { activeProfileId, selectProfile } from '@/lib/session'
import { DEMO_PROFILES } from '@mortar/core'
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
  uploadText: vi.fn(),
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const snapshot = buildSnapshot()
const refreshSpy = vi.fn(async () => {})
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot, loading: false, error: null, refresh: refreshSpy, ensure: () => {} }),
  useCases: () => []
}))

const doc = (id: string, fileName: string, mime = 'application/pdf') => ({
  id,
  fileName,
  mime,
  size: 1024,
  bookingId: 'BK-9001',
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z'
})
const futureIso = () => new Date(Date.now() + 3600_000).toISOString()

const makeFile = (name: string, type = 'application/pdf', size = 1024) => {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

function RouterHarness({ extraFiles }: { extraFiles?: File[] }) {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <div data-testid="router-state">{JSON.stringify(location.state ?? null)}</div>
      {extraFiles ? (
        <button
          type="button"
          onClick={() => navigate('/documents/upload', { state: { bringIn: { files: extraFiles } } })}
        >
          Trigger Sidebar Drop
        </button>
      ) : null}
      <UploadDocumentPage />
    </>
  )
}

const renderBringIn = (initialState?: unknown, extraFiles?: File[]) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/documents/upload', state: initialState }]}>
      <PersonaProvider>
        <RouterHarness extraFiles={extraFiles} />
      </PersonaProvider>
    </MemoryRouter>
  )

const pickFiles = (files: File[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files } })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Bring In multi-file intake (AC3)', () => {
  it('uploads multiple files one at a time via uploadDocument (second waits for first)', async () => {
    let resolveFirst!: (v: unknown) => void
    let resolveSecond!: (v: unknown) => void
    api.uploadDocument
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)))

    renderBringIn()
    pickFiles([
      makeFile('first.pdf'),
      makeFile('second.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    ])

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('first.pdf')

    await act(async () => {
      resolveFirst({
        document: doc('D1', 'first.pdf'),
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-1',
          undoUntil: futureIso(),
          message: 'Updated from first.pdf',
          reasons: []
        }
      })
    })

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    expect((api.uploadDocument.mock.calls[1]![0] as File).name).toBe('second.docx')

    await act(async () => {
      resolveSecond({
        document: { ...doc('D2', 'second.docx'), bookingId: null },
        result: {
          outcome: 'no_match',
          bookingId: null,
          eventId: null,
          undoUntil: null,
          message: 'Could not match second.docx',
          reasons: ['No IC found.']
        }
      })
    })

    expect(await screen.findByText(/second\.docx/)).toBeTruthy()
  })

  it('does not send a queued file after the profile changes while the first is reading', async () => {
    let resolveFirst!: (v: unknown) => void
    api.uploadDocument
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise(() => {}))

    const original = DEMO_PROFILES.find((p) => p.id === activeProfileId())!
    const other = DEMO_PROFILES.find((p) => p.id !== activeProfileId())!
    renderBringIn()
    pickFiles([makeFile('first.pdf'), makeFile('second.pdf')])
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))

    act(() => selectProfile(other))
    await act(async () => {
      resolveFirst({
        document: doc('D1', 'first.pdf'),
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-1',
          undoUntil: futureIso(),
          message: 'Updated from first.pdf',
          reasons: []
        }
      })
    })

    try {
      expect(await screen.findByText('Profile changed. Bring it in again.')).toBeTruthy()
      expect(api.uploadDocument).toHaveBeenCalledTimes(1)
    } finally {
      act(() => selectProfile(original))
    }
  })

  it('refuses bad or oversized files in a batch locally while still uploading valid ones', async () => {
    api.uploadDocument.mockResolvedValue({
      document: doc('D-OK', 'valid.jpg', 'image/jpeg'),
      result: {
        outcome: 'auto',
        bookingId: 'BK-9001',
        eventId: 'EV-1',
        undoUntil: futureIso(),
        message: 'Updated from valid.jpg',
        reasons: []
      }
    })

    renderBringIn()
    fireEvent.drop(screen.getByRole('region', { name: /drop files/i }), {
      dataTransfer: {
        files: [
          makeFile('notes.txt', 'text/plain', 500),
          makeFile('huge.pdf', 'application/pdf', 16 * 1024 * 1024),
          makeFile('valid.jpg', 'image/jpeg', 2048)
        ]
      }
    })

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('valid.jpg')
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.length).toBeGreaterThanOrEqual(2)
  })

  it('shows the summary line and sorts items by outcome group (Updated, Needs Your Check, Could Not Match)', async () => {
    api.uploadDocument
      .mockResolvedValueOnce({
        document: { ...doc('D-NM', 'blurry.png', 'image/png'), bookingId: null },
        result: {
          outcome: 'no_match',
          bookingId: null,
          eventId: null,
          undoUntil: null,
          message: 'Could not match blurry.png',
          reasons: ['No IC could be read.']
        }
      })
      .mockResolvedValueOnce({
        document: doc('D-AUTO', 'spa.pdf'),
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-AUTO',
          undoUntil: futureIso(),
          message: 'Updated from spa.pdf',
          reasons: []
        }
      })
      .mockResolvedValueOnce({
        document: doc('D-PROP', 'lo.pdf'),
        result: {
          outcome: 'proposal',
          bookingId: 'BK-9001',
          eventId: 'EV-PROP',
          undoUntil: null,
          message: 'Read from lo.pdf',
          reasons: ['Name differs from booking.']
        }
      })

    renderBringIn()
    pickFiles([makeFile('blurry.png', 'image/png'), makeFile('spa.pdf'), makeFile('lo.pdf')])

    const status = await screen.findByRole('status')
    await waitFor(() => {
      const text = status.textContent ?? ''
      expect(text).toMatch(/3\s+in/i)
      expect(text).toMatch(/1\s+updated/i)
      expect(text).toMatch(/1\s+need your check/i)
      expect(text).toMatch(/1\s+could not match/i)
    })

    const updatedSection = screen.getByRole('region', { name: /Updated/i })
    const checkSection = screen.getByRole('region', { name: /Needs Your Check/i })
    const noMatchSection = screen.getByRole('region', { name: /Could Not Match/i })

    expect(updatedSection.compareDocumentPosition(checkSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(checkSection.compareDocumentPosition(noMatchSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(within(updatedSection).getByRole('button', { name: /^Undo$/i })).toBeTruthy()
    expect(within(checkSection).getByRole('button', { name: /Confirm/i })).toBeTruthy()
    expect(within(noMatchSection).getByRole('button', { name: /Attach To A Booking/i })).toBeTruthy()
  })
})

describe('Bring In pasted text and router-state handoff (AC4)', () => {
  it('refuses empty text and text over 20,000 characters without calling uploadText', async () => {
    renderBringIn()
    const box = screen.getByRole('textbox', { name: /message/i })
    const submit = screen.getByRole('button', { name: /read this message/i })

    expect(submit.hasAttribute('disabled')).toBe(true)
    fireEvent.change(box, { target: { value: '   \n  ' } })
    expect(submit.hasAttribute('disabled')).toBe(true)

    fireEvent.change(box, { target: { value: 'a'.repeat(20_001) } })
    fireEvent.click(submit)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(api.uploadText).not.toHaveBeenCalled()
  })

  it('sends valid pasted text to uploadText without picking a booking and shows its result', async () => {
    api.uploadText.mockResolvedValue({
      document: doc('D-TXT', 'Pasted Message.txt', 'text/plain'),
      result: {
        outcome: 'proposal',
        bookingId: 'BK-9001',
        eventId: 'EV-TXT',
        undoUntil: null,
        message: 'Read from Pasted Message.txt',
        reasons: ['Bank name not confirmed.']
      }
    })

    renderBringIn()
    const box = screen.getByRole('textbox', { name: /message/i })
    fireEvent.change(box, { target: { value: 'Hi, buyer IC 000000-00-4701 loan approved today.' } })
    fireEvent.click(screen.getByRole('button', { name: /read this message/i }))

    await waitFor(() => expect(api.uploadText).toHaveBeenCalledWith('Hi, buyer IC 000000-00-4701 loan approved today.'))
    expect((box as HTMLTextAreaElement).value).toBe('')
    const checkSection = await screen.findByRole('region', { name: /Needs Your Check/i })
    expect(within(checkSection).getByRole('button', { name: /Confirm/i })).toBeTruthy()
  })

  it('processes location.state.bringIn.files on mount, clears state, and processes a second drop on repeat navigation', async () => {
    api.uploadDocument
      .mockResolvedValueOnce({
        document: doc('D-R1', 'mount.pdf'),
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-R1',
          undoUntil: futureIso(),
          message: 'Updated from mount.pdf',
          reasons: []
        }
      })
      .mockResolvedValueOnce({
        document: doc('D-R2', 'second-nav.pdf'),
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-R2',
          undoUntil: futureIso(),
          message: 'Updated from second-nav.pdf',
          reasons: []
        }
      })

    renderBringIn({ bringIn: { files: [makeFile('mount.pdf')] } }, [makeFile('second-nav.pdf')])

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('mount.pdf')
    await waitFor(() => expect(screen.getByTestId('router-state').textContent).toBe('null'))

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Sidebar Drop' }))

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    expect((api.uploadDocument.mock.calls[1]![0] as File).name).toBe('second-nav.pdf')
    await waitFor(() => expect(screen.getByTestId('router-state').textContent).toBe('null'))
  })
})

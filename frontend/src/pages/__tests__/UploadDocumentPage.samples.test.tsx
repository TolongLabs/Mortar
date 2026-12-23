/**
 * Fill An Example on Upload Document: bundled files go through the same handler and upload call as a picked file,
 * and only a sample row gets the preview link.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { SAMPLE_DOCUMENTS } from '@/components/samples/samples'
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
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot, loading: false, error: null, refresh: async () => {}, ensure: () => {} }),
  useCases: () => []
}))

const futureIso = () => new Date(Date.now() + 3600_000).toISOString()
const uploaded = (file: File) => ({
  document: {
    id: `D-${file.name}`,
    fileName: file.name,
    mime: file.type,
    size: 1024,
    bookingId: 'BK-9001',
    uploadedBy: 'Nurul Aina',
    uploadedAt: '2026-12-08T04:00:00Z'
  },
  result: {
    outcome: 'auto',
    bookingId: 'BK-9001',
    eventId: 'EV-1',
    undoUntil: futureIso(),
    message: `Updated from ${file.name}`,
    reasons: []
  }
})

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/documents/upload']}>
      <PersonaProvider>
        <UploadDocumentPage />
      </PersonaProvider>
    </MemoryRouter>
  )

const fetchSpy = vi.spyOn(globalThis, 'fetch')

beforeEach(() => {
  vi.clearAllMocks()
  fetchSpy.mockImplementation(async () => new Response(new Blob(['%PDF-1.4']), { status: 200 }))
  api.uploadDocument.mockImplementation(async (file: File) => uploaded(file))
})

afterEach(() => {
  fetchSpy.mockReset()
})

describe('Fill An Example', () => {
  it('sits beside Choose Files', () => {
    renderPage()
    const choose = screen.getByRole('button', { name: 'Choose Files' })
    const sample = screen.getByRole('button', { name: 'Fill An Example' })
    expect(sample.parentElement).toBe(choose.parentElement)
  })

  it('uploads every sample through uploadDocument and previews each real file in a new tab', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual(SAMPLE_DOCUMENTS.map((s) => s.href))
    const sent = api.uploadDocument.mock.calls.map(([file]) => file as File)
    expect(sent.map((f) => f.name)).toEqual(SAMPLE_DOCUMENTS.map((s) => s.name))
    expect(sent.every((f) => f instanceof File && f.type === 'application/pdf')).toBe(true)

    for (const sample of SAMPLE_DOCUMENTS) {
      const link = await screen.findByRole('link', { name: `Preview ${sample.name}` })
      expect(link.getAttribute('href')).toBe(sample.href)
      expect(link.getAttribute('target')).toBe('_blank')
    }
    expect(screen.getAllByRole('link', { name: /^Preview / })).toHaveLength(2)
  })

  it('is disabled while an upload is in flight', async () => {
    let finish!: (v: unknown) => void
    api.uploadDocument.mockImplementationOnce((file: File) => new Promise((r) => (finish = () => r(uploaded(file)))))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalled())
    expect((screen.getByRole('button', { name: 'Fill An Example' }) as HTMLButtonElement).disabled).toBe(true)
    finish(null)
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Fill An Example' }) as HTMLButtonElement).disabled).toBe(false)
    )
  })

  it('shows no preview for a file the person picked', async () => {
    renderPage()
    const picked = new File(['x'], SAMPLE_DOCUMENTS[0]!.name, { type: 'application/pdf' })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [picked] } })

    expect(await screen.findByText(`Updated from ${picked.name}`)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /^Preview / })).toBeNull()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('shows the load error as a failed row and uploads nothing', async () => {
    fetchSpy.mockImplementation(async () => new Response('', { status: 404 }))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Fill An Example' }))

    expect(await screen.findByText('The example could not be loaded. Try again.')).toBeTruthy()
    expect(api.uploadDocument).not.toHaveBeenCalled()
    expect((screen.getByRole('button', { name: 'Fill An Example' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

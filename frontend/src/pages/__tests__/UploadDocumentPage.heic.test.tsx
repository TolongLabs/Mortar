import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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

// jsdom's File has no arrayBuffer(); FileReader reads the same bytes.
const readBytes = (blob: Blob) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })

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

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/documents/upload']}>
      <PersonaProvider>
        <UploadDocumentPage />
      </PersonaProvider>
    </MemoryRouter>
  )

const pickFiles = (files: File[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files } })
}

const okResult = (id: string, fileName: string, mime = 'image/jpeg') => ({
  document: {
    id,
    fileName,
    mime,
    size: 128,
    bookingId: 'BK-9001',
    uploadedBy: 'Nurul Aina',
    uploadedAt: '2026-12-08T04:00:00Z'
  },
  result: {
    outcome: 'auto',
    bookingId: 'BK-9001',
    eventId: 'EV-1',
    undoUntil: new Date(Date.now() + 3600_000).toISOString(),
    message: `Updated from ${fileName}`,
    reasons: []
  }
})

function stubSafariDecoder(jpegBytes: Uint8Array) {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 1200, height: 900, close: vi.fn() }))
  )
  const origCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag === 'canvas') {
      return {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: (cb: (b: Blob | null) => void, type?: string) => {
          cb(new Blob([jpegBytes], { type: type ?? 'image/jpeg' }))
        }
      } as unknown as HTMLCanvasElement
    }
    return origCreate(tag)
  }) as typeof document.createElement)
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
  delete (globalThis as Record<string, unknown>).createImageBitmap
})

describe('UploadDocumentPage phone camera files (#210)', () => {
  it('converts .heic and .heif files to JPEG before upload when the browser can decode them', async () => {
    const heicBytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 42])
    stubSafariDecoder(jpegBytes)
    api.uploadDocument
      .mockResolvedValueOnce(okResult('D-1', 'IMG_0001.jpg'))
      .mockResolvedValueOnce(okResult('D-2', 'IMG_0002.jpg'))

    renderPage()
    pickFiles([
      new File([heicBytes], 'IMG_0001.heic', { type: 'image/heic' }),
      new File([heicBytes], 'IMG_0002.heif', { type: 'image/heif' })
    ])

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    const first = api.uploadDocument.mock.calls[0]![0] as File
    const second = api.uploadDocument.mock.calls[1]![0] as File
    expect(first.type).toBe('image/jpeg')
    expect(first.name).toMatch(/\.jpg$/i)
    expect(await readBytes(first)).toEqual(jpegBytes)
    expect(second.type).toBe('image/jpeg')
    expect(second.name).toMatch(/\.jpg$/i)
    expect(await readBytes(second)).toEqual(jpegBytes)
  })

  it('refuses HEIC with a plain share-or-export-as-JPG message and uploads nothing for it when decode fails', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new DOMException('Cannot decode HEIC')
      })
    )
    api.uploadDocument.mockResolvedValueOnce(okResult('D-PDF', 'slip.pdf', 'application/pdf'))

    renderPage()
    fireEvent.drop(screen.getByRole('region', { name: /drop files/i }), {
      dataTransfer: {
        files: [
          new File(['heic'], 'photo.heic', { type: 'image/heic' }),
          new File(['%PDF-1.4'], 'slip.pdf', { type: 'application/pdf' })
        ]
      }
    })

    expect(await screen.findByText(/share or export.*jpg/i)).toBeTruthy()
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('slip.pdf')
  })

  it('uploads an extensionless file and shows the server answer or server refusal', async () => {
    api.uploadDocument
      .mockResolvedValueOnce(okResult('D-EXT', 'IMG_0001', 'image/png'))
      .mockRejectedValueOnce(new Error('Upload a JPG, PNG, PDF or Word file.'))

    renderPage()
    pickFiles([
      new File(['png'], 'IMG_0001', { type: 'application/octet-stream' }),
      new File(['bad'], 'IMG_0002', { type: 'application/octet-stream' })
    ])

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('IMG_0001')
    expect((api.uploadDocument.mock.calls[1]![0] as File).name).toBe('IMG_0002')
    expect(await screen.findByText('Updated from IMG_0001')).toBeTruthy()
    expect(await screen.findByText('Upload a JPG, PNG, PDF or Word file.')).toBeTruthy()
  })
})

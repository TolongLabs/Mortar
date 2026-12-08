/**
 * #210: files a phone camera produces. An iPhone HEIC photo is converted to JPEG in the browser before
 * upload (createImageBitmap, a canvas, toBlob); a browser that cannot decode it refuses before upload
 * with a plain message; a name with no extension goes to the server, which sniffs the bytes.
 * jsdom has none of createImageBitmap, canvas drawing or toBlob, so each test stubs them.
 */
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

const JPEG_TEXT = 'SYNTHETIC-JPEG-BYTES'
const DOC = {
  id: 'D1',
  fileName: 'IMG_0001.jpg',
  mime: 'image/jpeg',
  size: 20,
  bookingId: null,
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z'
}
const NO_MATCH = {
  outcome: 'no_match',
  bookingId: null,
  eventId: null,
  undoUntil: null,
  message: 'We could not match this file.',
  reasons: ['No IC number could be read.']
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/documents/upload']}>
      <PersonaProvider>
        <UploadDocumentPage />
      </PersonaProvider>
    </MemoryRouter>
  )
const pick = (file: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}
const readText = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })

/** What the stubbed canvas saw when toBlob ran. */
let canvasSeen: { width: number; height: number; quality: unknown; type: unknown }[] = []
const stubDecoder = (bitmap: { width: number; height: number } = { width: 4000, height: 3000 }) => {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ ...bitmap, close }))
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback, type?: string, quality?: unknown) {
    canvasSeen.push({ width: this.width, height: this.height, quality, type })
    cb(new Blob([JPEG_TEXT], { type: 'image/jpeg' }))
  } as never
  return close
}
const heic = (name = 'IMG_0001.HEIC', type = 'image/heic') => new File(['HEIC-BYTES'], name, { type })

const REFUSAL_JPG = (el: HTMLElement) =>
  /JPG/.test(el.textContent ?? '') && /(share|export)/i.test(el.textContent ?? '')

beforeEach(() => {
  vi.clearAllMocks()
  canvasSeen = []
  api.uploadDocument.mockResolvedValue({ document: DOC, result: NO_MATCH })
})
afterEach(() => {
  vi.unstubAllGlobals()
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
})

describe('HEIC in a browser that can decode it', () => {
  it.each([
    ['IMG_0001.HEIC', 'image/heic', 'IMG_0001.jpg'],
    ['holiday.heif', 'image/heif', 'holiday.jpg'],
    ['My.Photo.heic', '', 'My.Photo.jpg'],
    ['IMG_0007', 'image/heic', 'IMG_0007.jpg']
  ])('%s (%s) uploads a JPEG named %s and never the HEIC bytes', async (name, type, expected) => {
    stubDecoder()
    renderPage()
    pick(heic(name, type))
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    const sent = api.uploadDocument.mock.calls[0]![0] as File
    expect(sent.name).toBe(expected)
    expect(sent.type).toBe('image/jpeg')
    expect(await readText(sent)).toBe(JPEG_TEXT)
    expect(canvasSeen[0]!.type).toBe('image/jpeg')
    expect(canvasSeen[0]!.quality).toBe(0.9)
  })

  it('shows the server answer for the converted picture', async () => {
    stubDecoder()
    renderPage()
    pick(heic())
    expect(await screen.findByText(/could not match/i)).toBeTruthy()
  })

  it('scales a big picture so its longer side is at most 3,000 px, keeping the proportions', async () => {
    const close = stubDecoder({ width: 6000, height: 4000 })
    renderPage()
    pick(heic())
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalled())
    expect(canvasSeen[0]).toMatchObject({ width: 3000, height: 2000 })
    expect(close).toHaveBeenCalled()
  })

  it('scales a tall picture by its height', async () => {
    stubDecoder({ width: 3000, height: 9000 })
    renderPage()
    pick(heic())
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalled())
    expect(canvasSeen[0]).toMatchObject({ width: 1000, height: 3000 })
  })

  it('does not enlarge a small picture', async () => {
    stubDecoder({ width: 2000, height: 1000 })
    renderPage()
    pick(heic())
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalled())
    expect(canvasSeen[0]).toMatchObject({ width: 2000, height: 1000 })
  })
})

describe('HEIC that cannot be converted: refused before upload, nothing sent', () => {
  const expectRefused = async () => {
    const alert = await screen.findByRole('alert')
    expect(REFUSAL_JPG(alert)).toBe(true)
    expect(api.uploadDocument).not.toHaveBeenCalled()
  }

  it('the browser has no createImageBitmap', async () => {
    vi.stubGlobal('createImageBitmap', undefined)
    renderPage()
    pick(heic())
    await expectRefused()
  })

  it('the browser has it but cannot decode HEIC (Chrome)', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new DOMException('unsupported', 'InvalidStateError')))
    renderPage()
    pick(heic())
    await expectRefused()
  })

  it('the canvas cannot give a 2d context', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 10, height: 10, close() {} }))
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
    renderPage()
    pick(heic())
    await expectRefused()
  })

  it('the canvas cannot encode (toBlob gives null)', async () => {
    stubDecoder()
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
      cb(null)
    } as never
    renderPage()
    pick(heic())
    await expectRefused()
  })

  it('the page is usable again afterwards: a PDF still uploads', async () => {
    vi.stubGlobal('createImageBitmap', undefined)
    renderPage()
    pick(heic())
    await screen.findByRole('alert')
    pick(new File(['%PDF-'], 'slip.pdf', { type: 'application/pdf' }))
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
  })
})

describe('a file name with no extension goes to the server', () => {
  it('an extensionless PDF is uploaded as it is and the answer is shown', async () => {
    renderPage()
    const file = new File(['%PDF-1.4'], 'IMG_0001', { type: 'application/pdf' })
    pick(file)
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect(api.uploadDocument.mock.calls[0]![0]).toBe(file)
    expect(await screen.findByText(/could not match/i)).toBeTruthy()
  })

  it('an extensionless file with no content type is uploaded too', async () => {
    renderPage()
    pick(new File(['x'], 'IMG_0002'))
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
  })

  it('a non-document with no extension gets the 415 refusal the server wrote', async () => {
    api.uploadDocument.mockRejectedValue(
      Object.assign(new Error('Upload a JPG, PNG, PDF or Word file.'), { status: 415 })
    )
    renderPage()
    pick(new File(['MZ'], 'IMG_0003', { type: 'application/octet-stream' }))
    expect(await screen.findByText('Upload a JPG, PNG, PDF or Word file.')).toBeTruthy()
    expect(api.uploadDocument).toHaveBeenCalledTimes(1)
  })

  it('a name with a wrong extension is still refused in the page, nothing sent', async () => {
    renderPage()
    pick(new File(['x'], 'run.exe', { type: 'application/octet-stream' }))
    expect(await screen.findByText('Upload a JPG, PNG, PDF or Word file.')).toBeTruthy()
    expect(api.uploadDocument).not.toHaveBeenCalled()
  })
})

describe('everything else is untouched', () => {
  it('a JPG or PNG is uploaded as it is and never decoded', async () => {
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    renderPage()
    const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })
    pick(file)
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect(api.uploadDocument.mock.calls[0]![0]).toBe(file)
    expect(decode).not.toHaveBeenCalled()
  })

  it('the file picker lets a phone user choose a HEIC photo', () => {
    renderPage()
    const accepts = [...document.querySelectorAll('input[type="file"]')].map((i) => i.getAttribute('accept') ?? '')
    expect(accepts.some((a) => /heic|image\/\*/i.test(a))).toBe(true)
  })

  it('the idle page does not talk about HEIC', () => {
    renderPage()
    expect(screen.queryByText(/HEIC/i)).toBeNull()
  })
})

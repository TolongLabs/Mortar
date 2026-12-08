/**
 * B5 client: the upload and undo calls (AC-B8). Contract (contracts/B.md): `uploadDocument(file)`,
 * `undoDocument(id)`, `linkDocument(id, body)`, `dismissDocument(id)`, `fetchBookingDocuments(bookingId)`,
 * `documentFileUrl(id)` in `@/lib/api`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/session', () => ({
  ensureSession: async () => {},
  activeProfileId: () => 'sales-nurul-aina',
  invalidateSession: () => {}
}))
import {
  ApiError,
  dismissDocument,
  documentFileUrl,
  fetchBookingDocuments,
  linkDocument,
  undoDocument,
  uploadDocument
} from '@/lib/api'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('documents api client', () => {
  it('uploads a file as multipart field "file" and lets the browser set the boundary', async () => {
    const fetchMock = vi.fn(async () => json(201, { document: { id: 'D1' }, result: { outcome: 'no_match' } }))
    vi.stubGlobal('fetch', fetchMock)
    const file = new File(['hello'], 'slip.pdf', { type: 'application/pdf' })
    await uploadDocument(file)

    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][]
    const [url, init] = calls[0]!
    expect(url).toBe('/api/documents')
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get('file')).toBeInstanceOf(File)
    const headers = new Headers(init.headers)
    // A JSON content-type here would break the multipart boundary and the server would refuse every upload.
    expect(headers.get('content-type')).toBeNull()
    expect(headers.get('x-mortar-profile')).toBe('sales-nurul-aina')
  })

  it('shows the server sentence when the upload is refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json(415, { error: 'Upload a JPG, PNG, PDF or Word file.' }))
    )
    const err: unknown = await uploadDocument(new File(['x'], 'a.heic')).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).message).toBe('Upload a JPG, PNG, PDF or Word file.')
    expect((err as ApiError).status).toBe(415)
  })

  it('undo posts to the document undo route and keeps the server reason on a 409', async () => {
    const fetchMock = vi.fn(async () =>
      json(409, { error: 'Undo is only open for 24 hours after the automatic update.' })
    )
    vi.stubGlobal('fetch', fetchMock)
    const err: unknown = await undoDocument('D1').catch((e) => e)
    expect((fetchMock.mock.calls as unknown as [string, RequestInit][])[0]![0]).toBe('/api/documents/D1/undo')
    expect((err as ApiError).message).toMatch(/24 hours/)
  })

  it("lists a booking's documents with GET", async () => {
    const fetchMock = vi.fn(async () => json(200, { documents: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await fetchBookingDocuments('BK-9001')
    const [url, init] = (fetchMock.mock.calls as unknown as [string, RequestInit][])[0]!
    expect(url).toBe('/api/bookings/BK-9001/documents')
    expect(init.method ?? 'GET').toBe('GET')
  })

  it('link and dismiss use their routes', async () => {
    const fetchMock = vi.fn(async () => json(200, { document: {} }))
    vi.stubGlobal('fetch', fetchMock)
    await linkDocument('D1', { bookingId: 'BK-9001', kind: 'documents_received', document: 'payslip' })
    await dismissDocument('D1')
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][]
    expect(calls[0]![0]).toBe('/api/documents/D1/link')
    expect(JSON.parse(String(calls[0]![1].body))).toMatchObject({ bookingId: 'BK-9001', kind: 'documents_received' })
    expect(calls[1]![0]).toBe('/api/documents/D1/dismiss')
  })

  it('the open link is the plain file route, so the browser sends the session cookie', () => {
    expect(documentFileUrl('D1')).toBe('/api/documents/D1/file')
  })
})

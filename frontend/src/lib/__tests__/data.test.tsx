import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import type { Snapshot } from '@mortar/core'
import { fetchSnapshot } from '../api'
import { SnapshotProvider, useSnapshot } from '../data'

vi.mock('../session', () => ({ activeProfileId: () => 'manager', ensureSession: async () => undefined }))
vi.mock('../api', async (original) => ({ ...(await original<typeof import('../api')>()), fetchSnapshot: vi.fn() }))

const wrapper = ({ children }: { children: ReactNode }) => (
  <StrictMode>
    <SnapshotProvider>{children}</SnapshotProvider>
  </StrictMode>
)

const initialSnapshot = { meta: { seed: 1 } } as Snapshot
const mockFetchSnapshot = vi.mocked(fetchSnapshot)

describe('snapshot refresh', () => {
  beforeEach(() => {
    mockFetchSnapshot.mockReset()
    mockFetchSnapshot.mockResolvedValueOnce(initialSnapshot)
  })

  it('keeps the snapshot reference and skips rendering on an equal quiet refresh', async () => {
    const renderSnapshot = vi.fn()
    const { result } = renderHook(
      () => {
        const state = useSnapshot()
        renderSnapshot()
        return state
      },
      { wrapper }
    )
    await waitFor(() => expect(result.current.snapshot).toBe(initialSnapshot))
    renderSnapshot.mockClear()

    mockFetchSnapshot.mockResolvedValueOnce({ ...initialSnapshot, meta: { ...initialSnapshot.meta } })
    let pendingRefresh: Promise<void> | undefined
    act(() => {
      pendingRefresh = result.current.refreshQuietly()
    })
    expect(result.current.loading).toBe(false)

    await act(async () => {
      await pendingRefresh
    })
    expect(mockFetchSnapshot).toHaveBeenCalledTimes(2)
    expect(result.current.snapshot).toBe(initialSnapshot)
    expect(result.current.loading).toBe(false)
    expect(renderSnapshot).not.toHaveBeenCalled()
  })

  it('exposes the new snapshot after a changed quiet refresh', async () => {
    const { result } = renderHook(() => useSnapshot(), { wrapper })
    await waitFor(() => expect(result.current.snapshot).toBe(initialSnapshot))
    const changedSnapshot = { meta: { seed: 2 } } as Snapshot
    mockFetchSnapshot.mockResolvedValueOnce(changedSnapshot)

    await act(() => result.current.refreshQuietly())

    expect(result.current.snapshot).toBe(changedSnapshot)
  })

  it('keeps the snapshot reference on an equal refresh', async () => {
    const { result } = renderHook(() => useSnapshot(), { wrapper })
    await waitFor(() => expect(result.current.snapshot).toBe(initialSnapshot))
    mockFetchSnapshot.mockResolvedValueOnce({ ...initialSnapshot, meta: { ...initialSnapshot.meta } })

    await act(() => result.current.refresh())

    expect(result.current.snapshot).toBe(initialSnapshot)
  })

  it('checks the version and downloads a snapshot only when it changes', async () => {
    const first = { ...initialSnapshot, version: 'one' }
    const next = { ...initialSnapshot, version: 'two' }
    mockFetchSnapshot.mockReset().mockResolvedValueOnce(first).mockResolvedValueOnce(next)
    const fetchVersion = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ version: 'one' }))
      .mockResolvedValueOnce(Response.json({ version: 'two' }))
    vi.stubGlobal('fetch', fetchVersion)
    try {
      const { result } = renderHook(() => useSnapshot(), { wrapper })
      await waitFor(() => expect(result.current.snapshot).toBe(first))
      await act(() => result.current.refreshQuietly())
      expect(fetchVersion).toHaveBeenCalledWith('/api/snapshot/version', expect.anything())
      expect(mockFetchSnapshot).toHaveBeenCalledTimes(1)
      await act(() => result.current.refreshQuietly())
      expect(result.current.snapshot).toBe(next)
      expect(mockFetchSnapshot).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('downloads external changes on the sixth quiet poll even with the same version', async () => {
  const first = { ...initialSnapshot, version: 'same' }
  const next = { ...first, meta: { ...first.meta, seed: 2 } }
  mockFetchSnapshot.mockReset().mockResolvedValueOnce(first).mockResolvedValueOnce(next)
  vi.stubGlobal('fetch', async () => Response.json({ version: 'same' }))
  try {
    const { result } = renderHook(() => useSnapshot(), { wrapper })
    await waitFor(() => expect(result.current.snapshot).toBe(first))
    for (let i = 0; i < 5; i++) await act(() => result.current.refreshQuietly())
    expect(mockFetchSnapshot).toHaveBeenCalledTimes(1)
    await act(() => result.current.refreshQuietly())
    expect(result.current.snapshot).toBe(next)
  } finally {
    vi.unstubAllGlobals()
  }
})

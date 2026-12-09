import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import type { Snapshot } from '@mortar/core'
import { fetchSnapshot } from '../api'
import { SnapshotProvider, useSnapshot } from '../data'

vi.mock('../api', () => ({ fetchSnapshot: vi.fn() }))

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
})

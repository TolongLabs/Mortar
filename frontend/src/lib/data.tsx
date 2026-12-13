/**
 * Snapshot plumbing for the app shell. `SnapshotProvider` holds the server
 * state; `useSnapshot()` lazily triggers the first `GET /api/snapshot` so the
 * public pages (`/`, `/sign-in`) never hit the API, and returns the snapshot,
 * loading and error state plus `refresh()` to re-fetch after a mutation.
 * `useCases()` memoizes `summarizeCases` over the snapshot.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { summarizeCases, type CaseSummary, type Snapshot } from '@mortar/core'
import { fetchSnapshot } from './api'
import { activeProfileId, ensureSession, invalidateSession } from './session'

export async function sessionJson<T>(path: string, init?: RequestInit): Promise<T> {
  const profile = activeProfileId()
  await ensureSession()
  if (profile !== activeProfileId()) throw new Error('Profile changed.')
  const response = await fetch(path, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
    headers: { 'X-Mortar-Profile': profile, 'content-type': 'application/json' }
  })
  if (response.status === 401 || response.status === 409) invalidateSession()
  if (!response.ok || profile !== activeProfileId()) throw new Error('Request failed.')
  return response.json()
}

type SnapshotContextValue = {
  snapshot: Snapshot | null
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  refreshQuietly: () => Promise<void>
  /** Starts the first fetch; idempotent so many `useSnapshot` callers share one request. */
  ensure: () => void
}

const SnapshotContext = createContext<SnapshotContextValue | undefined>(undefined)

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ snapshot: Snapshot | null; loading: boolean; error: string | null }>({
    snapshot: null,
    loading: false,
    error: null
  })
  const requested = useRef(false)
  const version = useRef<string | undefined>(undefined)
  const lastSerialized = useRef<string | undefined>(undefined)

  const hasSnapshotChanged = useCallback((snapshot: Snapshot) => {
    version.current = (snapshot as Snapshot & { version?: string }).version
    const serialized = JSON.stringify(snapshot)
    if (serialized === lastSerialized.current) return false
    lastSerialized.current = serialized
    return true
  }, [])

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const snapshot = await fetchSnapshot()
      const changed = hasSnapshotChanged(snapshot)
      setState((s) =>
        !changed && !s.loading && s.error === null
          ? s
          : { snapshot: changed ? snapshot : s.snapshot, loading: false, error: null }
      )
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : 'Failed to load the snapshot' }))
    }
  }, [hasSnapshotChanged])

  const refreshQuietly = useCallback(async () => {
    if (version.current) {
      const latest = await sessionJson<{ version: string }>('/api/snapshot/version').catch(() => null)
      if (!latest || latest.version === version.current) return
    }
    const snapshot = await fetchSnapshot().catch(() => undefined)
    if (snapshot === undefined) return
    const changed = hasSnapshotChanged(snapshot)
    setState((s) => (changed ? { ...s, snapshot } : s))
  }, [hasSnapshotChanged])

  const ensure = useCallback(() => {
    if (requested.current) return
    requested.current = true
    void refresh()
  }, [refresh])

  const value = useMemo(() => ({ ...state, refresh, refreshQuietly, ensure }), [state, refresh, refreshQuietly, ensure])
  return <SnapshotContext.Provider value={value}>{children}</SnapshotContext.Provider>
}

/** Snapshot state for a screen; fetches lazily on the first call. */
export function useSnapshot() {
  const context = useContext(SnapshotContext)
  if (!context) {
    throw new Error('useSnapshot must be used within a SnapshotProvider')
  }
  const { ensure, snapshot, loading, error, refresh, refreshQuietly } = context
  useEffect(() => {
    ensure()
  }, [ensure])
  return { snapshot, loading, error, refresh, refreshQuietly }
}

/** Derived case summaries; `[]` until the first snapshot lands. */
export function useCases(): CaseSummary[] {
  const { snapshot } = useSnapshot()
  return useMemo(
    () =>
      snapshot
        ? summarizeCases(
            {
              bookings: snapshot.bookings,
              applications: snapshot.applications,
              events: snapshot.events,
              tasks: snapshot.tasks
            },
            snapshot.meta.referenceDate
          )
        : [],
    [snapshot]
  )
}

/**
 * The booking's flow as the server sees it: the one card, what this person may do, the offers, banks and papers. It
 * asks again whenever the snapshot shows a change on this booking, and an answer older than the one on screen is
 * dropped.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { everyBankerNamed, fetchFlowView, type FlowView } from '@/lib/api'
import { useSnapshot } from '@/lib/data'

const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

/** How long a failed background load waits before it tries again. */
const RETRY_MS = 5000

export function useFlowView(id: string) {
  const { snapshot, refresh } = useSnapshot()
  const [view, setView] = useState<FlowView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [emails, setEmails] = useState(false)
  // `?email=1` is Today's Check And Send: the first load opens the email screen, if the card's button would.
  const [params, setParams] = useSearchParams()
  const wantsEmails = useRef(params.has('email'))
  useEffect(() => {
    if (!params.has('email')) return
    params.delete('email')
    setParams(params, { replace: true })
  }, [params, setParams])

  // Requests are numbered so that an answer older than the one on screen is dropped.
  const asked = useRef(0)
  const shown = useRef(0)
  /** Background loads that failed in a row; each of the first three is tried again after a short wait. */
  const [failures, setFailures] = useState(0)
  /** A quiet load is a background one: if it fails, the page stays as it was. */
  const load = useCallback(
    (quiet = false) => {
      const mine = ++asked.current
      return fetchFlowView(id).then(
        (next) => {
          if (mine < shown.current) return
          shown.current = mine
          setView(next)
          setLoaded(true)
          setFailures(0)
          if (!wantsEmails.current) return
          wantsEmails.current = false
          setEmails(next.actions.some((a) => a.id === 'review_drafts') && everyBankerNamed(next.banks))
        },
        (caught) => {
          if (mine < shown.current) return
          if (quiet) return setFailures((count) => count + 1)
          setError(plain(caught))
          setLoaded(true)
        }
      )
    },
    [id]
  )
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (failures === 0 || failures > 3) return
    const timer = setTimeout(() => void load(true), RETRY_MS)
    return () => clearTimeout(timer)
  }, [failures, load])

  // What the snapshot holds about this booking. A filed paper arrives as a new event, so it changes this.
  const about = useMemo(
    () =>
      snapshot
        ? JSON.stringify([
            snapshot.bookings.filter((entry) => entry.id === id),
            snapshot.applications.filter((entry) => entry.bookingId === id),
            snapshot.events.filter((entry) => entry.bookingId === id),
            snapshot.tasks.filter((entry) => entry.bookingId === id)
          ])
        : undefined,
    [snapshot, id]
  )
  const seen = useRef(about)
  useEffect(() => {
    const before = seen.current
    seen.current = about
    // The first snapshot counts too: it can hold a paper filed after the page asked for its view.
    if (before !== about) void load(true)
  }, [about, load])

  const run = useCallback(
    async <T>(change: () => Promise<T>): Promise<T | undefined> => {
      let result: T | undefined
      setError(null)
      try {
        result = await change()
      } catch (caught) {
        setError(plain(caught))
      }
      await Promise.all([load(), refresh()])
      return result
    },
    [load, refresh]
  )

  const fail = useCallback((caught: unknown) => setError(plain(caught)), [])
  return { view, loaded, error, emails, setEmails, load, run, fail }
}

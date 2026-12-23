import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Brief } from '@mortar/core'
import { fetchBrief } from '@/lib/api'
import { useSnapshot } from '@/lib/data'

/**
 * What changed since the person last looked: read once when the page opens, which counts as a visit,
 * and again when the records change, which does not. With `peek` no read counts. No timer and no polling.
 */
export function useBrief(peek = false) {
  const { snapshot } = useSnapshot()
  const [read, setRead] = useState<Brief | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const visit = useRef<Promise<unknown> | null>(peek ? Promise.resolve() : null)

  useEffect(() => {
    if (!snapshot) return
    let current = true
    const reading = visit.current
      ? visit.current.then(() => fetchBrief(true))
      : (visit.current = fetchBrief(false).catch((e: unknown) => {
          // Not counted, so the next read opens the visit.
          visit.current = null
          throw e
        }))
    reading.then(
      (next) => {
        if (!current) return
        setRead(next)
        setFailed(false)
      },
      () => current && setFailed(true)
    )
    return () => {
      current = false
    }
  }, [snapshot, tries])

  // A brief kept after a failed read may name a booking the person has since lost.
  const brief = useMemo(() => {
    const held = new Set(snapshot?.bookings.map((b) => b.id))
    const mine = (x: { bookingId: string }) => held.has(x.bookingId)
    return read && { ...read, ready: read.ready.filter(mine), rows: read.rows.filter(mine) }
  }, [read, snapshot])
  const retry = useCallback(() => setTries((n) => n + 1), [])
  return { brief, failed, retry }
}

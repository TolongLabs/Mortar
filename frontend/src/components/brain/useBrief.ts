import { useCallback, useEffect, useRef, useState } from 'react'
import type { Brief } from '@mortar/core'
import { fetchBrief } from '@/lib/api'
import { useSnapshot } from '@/lib/data'

/**
 * What changed since the person last looked: read once when the page opens, which counts as a visit,
 * and again when the records change, which does not. No timer and no polling.
 */
export function useBrief() {
  const { snapshot } = useSnapshot()
  const [brief, setBrief] = useState<Brief | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const visit = useRef<Promise<Brief> | null>(null)

  useEffect(() => {
    if (!snapshot) return
    let current = true
    const read = visit.current
      ? visit.current.then(() => fetchBrief(true))
      : (visit.current = fetchBrief(false).catch((e: unknown) => {
          // Not counted, so the next read opens the visit.
          visit.current = null
          throw e
        }))
    read.then(
      (next) => {
        if (!current) return
        setBrief(next)
        setFailed(false)
      },
      () => current && setFailed(true)
    )
    return () => {
      current = false
    }
  }, [snapshot, tries])

  const retry = useCallback(() => setTries((n) => n + 1), [])
  return { brief, failed, retry }
}

import { useEffect, useState } from 'react'
import type { Snapshot } from '@mortar/core'
import { fetchTellContext, type TellContext } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'

/** One read per snapshot and profile, so the sidebar and the page share it and never disagree. */
const reads = new WeakMap<Snapshot, { profileId: string; read: Promise<TellContext | null> }>()

function readTell(snapshot: Snapshot, profileId: string) {
  const known = reads.get(snapshot)
  if (known?.profileId === profileId) return known.read
  // A failed read gives no facts: the other rules still work.
  const read = Promise.resolve()
    .then(fetchTellContext)
    .catch(() => null)
  reads.set(snapshot, { profileId, read })
  return read
}

/**
 * The loan offers and bankers the queue's rules read. `settled` turns true once the first read has ended, well or not,
 * and stays true: a page that waits for it draws its queue once. A later failed read keeps the last facts.
 */
export function useTell(): { tell: TellContext | null; settled: boolean } {
  const { snapshot } = useSnapshot()
  const { profile } = usePersona()
  const wanted = profile.persona !== 'manager'
  const [state, setState] = useState<{ profileId: string; tell: TellContext | null } | null>(null)
  useEffect(() => {
    if (!wanted || !snapshot) return
    let current = true
    void readTell(snapshot, profile.id).then((tell) => {
      if (!current) return
      setState((last) => (tell || last?.profileId !== profile.id ? { profileId: profile.id, tell } : last))
    })
    return () => {
      current = false
    }
  }, [wanted, snapshot, profile.id])
  const mine = state?.profileId === profile.id ? state : null
  return { tell: mine?.tell ?? null, settled: mine !== null }
}

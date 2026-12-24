import { useEffect, useState } from 'react'
import type { Snapshot } from '@mortar/core'
import { fetchTellContext, type TellContext } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'

/** One read per snapshot and profile, so the sidebar and the page share it and never disagree. */
type Read = { profileId: string; read: Promise<TellContext | null>; done?: { tell: TellContext | null } }
const reads = new WeakMap<Snapshot, Read>()

/** The last facts read well, so a failed read after them leaves the sidebar and the page on the same ones. */
let lastGood: { profileId: string; tell: TellContext } | null = null

function readTell(snapshot: Snapshot, profileId: string) {
  const known = reads.get(snapshot)
  if (known?.profileId === profileId) return known.read
  const read = Promise.resolve()
    .then(fetchTellContext)
    .then((tell) => {
      lastGood = { profileId, tell }
      return tell
    })
    // With no earlier facts a failed read gives none: the other rules still work.
    .catch(() => (lastGood?.profileId === profileId ? lastGood.tell : null))
  const entry: Read = { profileId, read }
  reads.set(snapshot, entry)
  void read.then((tell) => (entry.done = { tell }))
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
      if (current) setState({ profileId: profile.id, tell })
    })
    return () => {
      current = false
    }
  }, [wanted, snapshot, profile.id])
  // A page that comes back finds the read already done, and draws at once with no skeleton.
  const known = snapshot ? reads.get(snapshot) : undefined
  const mine = state?.profileId === profile.id ? state : known?.profileId === profile.id ? known.done : undefined
  return { tell: mine?.tell ?? null, settled: mine !== undefined }
}

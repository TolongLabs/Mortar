/**
 * The last What Works run in this browser, and the next step it kept.
 *
 * Only the sample and the run number are stored, under `mortar.whatWorks`: the
 * same two always give the same result, so it is worked out again when read.
 * One visitor's run never changes another's screen. The last run wins, and Undo
 * clears it.
 */
import { useSyncExternalStore } from 'react'
import { runWhatWorks, type NextStepTried, type WhatWorksResult, type WhatWorksSample } from '@mortar/core'

const STORAGE_KEY = 'mortar.whatWorks'

function load(): WhatWorksResult | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { sample?: unknown; run?: unknown } | null
    const { sample, run } = saved ?? {}
    if ((sample !== 1 && sample !== 2) || !Number.isSafeInteger(run) || (run as number) < 1) return null
    return runWhatWorks(sample, run as number)
  } catch {
    return null
  }
}

let result = load()
const listeners = new Set<() => void>()

function set(next: WhatWorksResult | null) {
  result = next
  try {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify({ sample: next.sample, run: next.run }))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage is optional: the result still holds until the page is reloaded.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const runSample = (sample: WhatWorksSample, run: number) => set(runWhatWorks(sample, run))
export const undoWhatWorks = () => set(null)

/** The step Mortar kept, or null when the last run kept nothing or was undone. */
export const keptStep = (): NextStepTried | null => (result?.outcome === 'kept' ? result.step : null)

export const useWhatWorks = (): WhatWorksResult | null => useSyncExternalStore(subscribe, () => result)
export const useKeptStep = (): NextStepTried | null => useSyncExternalStore(subscribe, keptStep)

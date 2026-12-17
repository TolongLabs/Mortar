/**
 * The last What Works run in this browser, and the next step it kept.
 *
 * Only the sample, the run number and the step kept before that run are stored,
 * under `mortar.whatWorks`: the same sample and run always give the same result,
 * so it is worked out again when read.
 * One visitor's run never changes another's screen. The last run wins, and Undo
 * clears it.
 */
import { useSyncExternalStore } from 'react'
import { runWhatWorks, type NextStepTried, type WhatWorksResult, type WhatWorksSample } from '@mortar/core'

const STORAGE_KEY = 'mortar.whatWorks'

/** A run, and the step Mortar kept just before it. */
type State = { result: WhatWorksResult; before: NextStepTried | null } | null

function load(): State {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, unknown> | null
    const { sample, run, before } = saved ?? {}
    if ((sample !== 1 && sample !== 2) || !Number.isSafeInteger(run) || (run as number) < 1) return null
    const result = runWhatWorks(sample, run as number)
    return { result, before: result.past.find((p) => p.step === before)?.step ?? null }
  } catch {
    return null
  }
}

let state = load()
let practising = false
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  for (const listener of listeners) listener()
  if (practising) return
  try {
    if (next) {
      const { result, before } = next
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ sample: result.sample, run: result.run, before }))
    } else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage is optional: the result still holds until the page is reloaded.
  }
}

/** The Guided Tour runs samples from a clean start and saves none. The returned function puts this browser's own run back. */
export function practiseWhatWorks(): () => void {
  const own = state
  practising = true
  set(null)
  return () => {
    set(own)
    practising = false
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The step Mortar kept, or null when the last run kept nothing or was undone. */
export const keptStep = (): NextStepTried | null => (state?.result.outcome === 'kept' ? state.result.step : null)

export const runSample = (sample: WhatWorksSample, run: number) =>
  set({ result: runWhatWorks(sample, run), before: keptStep() })
export const undoWhatWorks = () => set(null)

export const useWhatWorks = (): State => useSyncExternalStore(subscribe, () => state)
export const useKeptStep = (): NextStepTried | null => useSyncExternalStore(subscribe, keptStep)

/**
 * What Works: runs one of two scenarios and shows, on four cards, what looked
 * good, how Mortar tested it, whether it kept the step and what was hidden in
 * the scenario. Nothing here reaches the server: the result lives in this
 * browser (`lib/whatWorks.ts`).
 */
import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import type { WhatWorksSample } from '@mortar/core'
import { ScenarioButtons } from '@/components/what-works/ScenarioButtons'
import { CARDS, WhatWorksCards } from '@/components/what-works/WhatWorksCards'
import { HeroCard } from '@/components/v2/HeroCard'
import { usePageNumeral } from '@/lib/persona'
import { runSample, undoWhatWorks, useWhatWorks } from '@/lib/whatWorks'

/** Four cards in about 3 seconds. */
const CARD_MS = 700

export function WhatWorksPage() {
  const numeral = usePageNumeral('/what-works')
  const last = useWhatWorks()
  const reduce = useReducedMotion()
  // An object, so a second click on a scenario restarts the timer even when no card has filled yet.
  const [progress, setProgress] = useState<{ filled: number } | null>(null)

  useEffect(() => {
    if (!progress) return
    const filled = progress.filled + 1
    const timer = setTimeout(() => setProgress(filled < CARDS ? { filled } : null), CARD_MS)
    return () => clearTimeout(timer)
  }, [progress])

  const run = (sample: WhatWorksSample, number: number) => {
    runSample(sample, number)
    setProgress(reduce ? null : { filled: 0 })
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 p-2 font-v2-sans text-v2-text">
      <HeroCard
        image="what-works"
        numeral={numeral}
        title="What Works"
        meta="Mortar tests which steps get SPAs signed."
        className="max-sm:[&_p]:self-start max-sm:[&_p]:text-right max-sm:[&_p]:whitespace-normal"
      />
      <div className="flex flex-col gap-4 px-2 pb-6 lg:px-6">
        <ScenarioButtons
          chosen={last?.result.sample ?? null}
          running={progress !== null}
          onRun={(sample) => run(sample, 1)}
          onRunAgain={() => last && run(last.result.sample, last.result.run + 1)}
        />
        <WhatWorksCards last={last} filled={last ? (progress?.filled ?? CARDS) : 0} onUndo={undoWhatWorks} />
      </div>
    </div>
  )
}

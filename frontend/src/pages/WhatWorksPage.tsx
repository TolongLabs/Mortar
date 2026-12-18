/**
 * What Works: runs one of two simulated samples, shows whether Mortar kept or
 * dropped the step it tested, and explains how it decided. Nothing here reaches
 * the server: the result lives in this browser (`lib/whatWorks.ts`).
 */
import { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import type { WhatWorksSample } from '@mortar/core'
import { HowMortarLearned } from '@/components/what-works/HowMortarLearned'
import { RUN_STEPS, ResultCard } from '@/components/what-works/ResultCard'
import { SampleChoices } from '@/components/what-works/SampleChoices'
import { HeroCard } from '@/components/v2/HeroCard'
import { usePageNumeral } from '@/lib/persona'
import { runSample, undoWhatWorks, useWhatWorks } from '@/lib/whatWorks'

/** Three steps in about 3 seconds. */
const STEP_MS = 700

export function WhatWorksPage() {
  const numeral = usePageNumeral('/what-works')
  const last = useWhatWorks()
  const result = last?.result ?? null
  const reduce = useReducedMotion()
  // An object, so a second click on a sample restarts the timer even when no step has ticked yet.
  const [progress, setProgress] = useState<{ ticked: number } | null>(null)

  useEffect(() => {
    if (!progress) return
    const { ticked } = progress
    const timer = setTimeout(() => setProgress(ticked < RUN_STEPS.length ? { ticked: ticked + 1 } : null), STEP_MS)
    return () => clearTimeout(timer)
  }, [progress])

  const run = (sample: WhatWorksSample, number: number) => {
    runSample(sample, number)
    setProgress(reduce ? null : { ticked: 0 })
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 p-2 font-v2-sans text-v2-text">
      <HeroCard
        image="what-works"
        numeral={numeral}
        title="What Works"
        meta="Mortar tests which next steps get more SPAs signed."
      />
      <div className="flex flex-col gap-4 px-2 pb-6 lg:px-6">
        <SampleChoices chosen={result?.sample ?? null} onRun={(sample) => run(sample, 1)} />
        <ResultCard
          result={result}
          ticked={progress?.ticked ?? null}
          onRunAgain={() => result && run(result.sample, result.run + 1)}
          onUndo={undoWhatWorks}
        />
        {last && !progress && (
          <HowMortarLearned
            key={`${last.result.sample}-${last.result.run}`}
            result={last.result}
            before={last.before}
          />
        )}
      </div>
    </div>
  )
}

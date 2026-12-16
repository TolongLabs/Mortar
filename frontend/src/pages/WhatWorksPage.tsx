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
  const result = useWhatWorks()
  const reduce = useReducedMotion()
  const [ticked, setTicked] = useState<number | null>(null)

  useEffect(() => {
    if (ticked === null) return
    const timer = setTimeout(() => setTicked(ticked < RUN_STEPS.length ? ticked + 1 : null), STEP_MS)
    return () => clearTimeout(timer)
  }, [ticked])

  const run = (sample: WhatWorksSample, number: number) => {
    runSample(sample, number)
    setTicked(reduce ? null : 0)
  }

  return (
    <div className="flex min-w-0 flex-col gap-6 p-2 font-v2-sans text-v2-text">
      <HeroCard
        image="forecast"
        numeral={numeral}
        title="What Works"
        meta="Mortar tests which next steps get more SPAs signed."
      />
      <div className="flex flex-col gap-4 px-2 pb-6 lg:px-6">
        <SampleChoices chosen={result?.sample ?? null} onRun={(sample) => run(sample, 1)} />
        <ResultCard
          result={result}
          ticked={ticked}
          onRunAgain={() => result && run(result.sample, result.run + 1)}
          onUndo={undoWhatWorks}
        />
        {result && ticked === null && <HowMortarLearned key={`${result.sample}-${result.run}`} result={result} />}
      </div>
    </div>
  )
}

import { Play } from 'lucide-react'
import type { WhatWorksSample } from '@mortar/core'
import { Button } from '@/components/ui/button'

const SCENARIOS: readonly { sample: WhatWorksSample; name: string }[] = [
  { sample: 1, name: 'Run Scenario A' },
  { sample: 2, name: 'Run Scenario B' }
]

/** The two scenarios in order. Coral marks the one to run next, and the selection tint the one on the cards. */
export function ScenarioButtons({
  chosen,
  running,
  onRun,
  onRunAgain
}: {
  chosen: WhatWorksSample | null
  running: boolean
  onRun: (sample: WhatWorksSample) => void
  onRunAgain: () => void
}) {
  const next = chosen === null ? 1 : chosen === 1 && !running ? 2 : null
  return (
    <div data-tour="what-works-samples" className="flex flex-wrap gap-2">
      {SCENARIOS.map(({ sample, name }) => (
        <Button
          key={sample}
          type="button"
          variant={sample === next ? 'accent' : 'secondary'}
          aria-pressed={chosen === sample}
          className="grow aria-pressed:border-transparent aria-pressed:bg-v2-tint-lavender sm:grow-0"
          onClick={() => onRun(sample)}
        >
          <Play aria-hidden="true" />
          {name}
        </Button>
      ))}
      {chosen !== null && (
        <Button type="button" variant="ghost" className="grow sm:grow-0" onClick={onRunAgain}>
          Run Again
        </Button>
      )}
    </div>
  )
}

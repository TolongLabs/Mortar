import { Play } from 'lucide-react'
import type { WhatWorksSample } from '@mortar/core'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const SAMPLES: readonly WhatWorksSample[] = [1, 2]

/** Two choice cards. A click runs the sample; neither says what is hidden in it. */
export function SampleChoices({
  chosen,
  onRun
}: {
  chosen: WhatWorksSample | null
  onRun: (sample: WhatWorksSample) => void
}) {
  return (
    <section aria-label="Pick A Sample" data-tour="what-works-samples" className="grid grid-cols-2 gap-4">
      {SAMPLES.map((sample) => (
        <button
          key={sample}
          type="button"
          aria-pressed={chosen === sample}
          onClick={() => onRun(sample)}
          className={cn(
            CARD,
            'flex min-w-0 flex-col items-start gap-3 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-focus motion-reduce:transition-none sm:flex-row sm:items-center',
            chosen === sample ? 'bg-v2-tint-lavender' : 'hover:bg-v2-hover/40'
          )}
        >
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-v2-sm bg-v2-surface-muted text-v2-text">
            <Play aria-hidden="true" className="size-4" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-[15px] font-medium leading-[22px] text-v2-text">Sample {sample}</span>
            <span className="text-[13px] leading-[18px] text-v2-text-secondary">3,000 simulated bookings</span>
          </span>
        </button>
      ))}
    </section>
  )
}

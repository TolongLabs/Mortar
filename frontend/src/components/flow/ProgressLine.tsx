/**
 * The seven-step progress line of the simple booking flow. The current step carries `aria-current="step"`;
 * earlier steps read as done.
 */
import { Check } from 'lucide-react'
import type { FlowStep } from '@mortar/core'
import { cn } from '@/lib/utils'

export const FLOW_STEPS: { id: FlowStep; label: string }[] = [
  { id: 'papers', label: 'Papers' },
  { id: 'banks', label: 'Banks' },
  { id: 'offer', label: 'Offer' },
  { id: 'client_yes', label: 'Client Says Yes' },
  { id: 'spa_draft', label: 'SPA Draft' },
  { id: 'signing_date', label: 'Signing Date' },
  { id: 'signed', label: 'Signed' }
]

export function ProgressLine({ step }: { step: FlowStep }) {
  const at = FLOW_STEPS.findIndex((entry) => entry.id === step)
  return (
    <>
      <p className="font-v2-sans text-[14px] text-v2-text-secondary sm:hidden">
        Step {at + 1} of {FLOW_STEPS.length}: {FLOW_STEPS[at]?.label}
      </p>
      <ol
        aria-label="Progress"
        className="grid-cols-1 gap-1 font-v2-sans max-sm:hidden sm:grid sm:grid-cols-7 sm:gap-2"
      >
        {FLOW_STEPS.map((entry, index) => {
          const done = index < at
          const current = index === at
          return (
            <li
              key={entry.id}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-2 rounded-v2-sm border-t-2 px-1 py-2 text-[13px] leading-5 sm:flex-col sm:items-start sm:gap-1',
                current
                  ? 'border-v2-text font-medium text-v2-text'
                  : done
                    ? 'border-v2-text-secondary text-v2-text-secondary'
                    : 'border-v2-hairline text-v2-text-muted'
              )}
            >
              <span className="flex items-center gap-1">
                {done && <Check aria-hidden="true" className="size-3.5" />}
                <span className="sr-only">{done ? 'Done: ' : current ? 'Now: ' : 'Later: '}</span>
                {entry.label}
              </span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

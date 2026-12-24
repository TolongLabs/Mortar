/**
 * The seven-step progress line of the simple booking flow. The current step carries `aria-current="step"`;
 * earlier steps read as done. It draws the Booking Journey's bars.
 */
import type { FlowStep } from '@mortar/core'
import { cn } from '@/lib/utils'

export const FLOW_STEPS: { id: FlowStep; label: string }[] = [
  { id: 'papers', label: 'Papers' },
  { id: 'banks', label: 'Banks' },
  { id: 'offer', label: 'Offer' },
  { id: 'client_yes', label: 'Buyer Says Yes' },
  { id: 'spa_draft', label: 'eSPA Check' },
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
      <ol aria-label="Progress" className="hidden grid-cols-7 gap-2 font-v2-sans sm:grid">
        {FLOW_STEPS.map((entry, index) => {
          const done = index < at
          const current = index === at
          // The Booking Journey's bars: ink when done, the coral selected bar now, muted later.
          return (
            <li
              key={entry.id}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex min-w-0 flex-col gap-0.5 text-[12px] leading-[14px]',
                current || done ? 'text-v2-text' : 'text-v2-text-muted'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mb-1 h-1.5 w-full rounded-full transition-colors duration-[var(--motion-base)] motion-reduce:transition-none!',
                  current ? 'bg-v2-data-coral' : done ? 'bg-v2-inverse' : 'bg-v2-surface-muted'
                )}
              />
              <span>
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

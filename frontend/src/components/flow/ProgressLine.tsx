/**
 * The progress line (eight steps, nine with Option) of the simple booking flow. The current step carries `aria-current="step"`;
 * earlier steps read as done. It draws the Booking Journey's bars.
 */
import type { FlowStep } from '@mortar/core'
import { cn } from '@/lib/utils'

const OPTION_STEP: { id: FlowStep; label: string } = { id: 'option', label: 'Option' }
export const FLOW_STEPS: { id: FlowStep; label: string }[] = [
  { id: 'papers', label: 'Papers' },
  { id: 'banks', label: 'Banks' },
  { id: 'offer', label: 'Offer' },
  { id: 'client_yes', label: 'Buyer Says Yes' },
  { id: 'spa_draft', label: 'eSPA Check' },
  { id: 'buyer_ready', label: 'Buyer Ready' },
  { id: 'signing', label: 'Signing' },
  { id: 'signed', label: 'Signed' }
]

/** `withOption`: an option record exists, so Option is the first step (nine columns, not eight). */
export function ProgressLine({ step, withOption = false }: { step: FlowStep; withOption?: boolean }) {
  const steps = withOption ? [OPTION_STEP, ...FLOW_STEPS] : FLOW_STEPS
  const at = steps.findIndex((entry) => entry.id === step)
  return (
    <>
      <p className="font-v2-sans text-[14px] text-v2-text-secondary sm:hidden">
        Step {at + 1} of {steps.length}: {steps[at]?.label}
      </p>
      <ol
        aria-label="Progress"
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
        className="hidden gap-1.5 font-v2-sans sm:grid"
      >
        {steps.map((entry, index) => {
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
                  'mb-1 h-1.5 w-full rounded-full',
                  current ? 'bg-v2-data-coral' : done ? 'bg-v2-inverse' : 'bg-v2-surface-muted'
                )}
              />
              <span className="wrap-break-word">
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

/**
 * What the Bookings list says about each row: a coloured kind chip (the kind's word always shows, decision 0022), the
 * action sentence and one why chip. `KIND_FILTERS` feeds the What To Do Next filter.
 */
import type { ActionKind, TellAction } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { StatusPill, type V2Tone } from '@/components/v2/Card'

export const KIND_LABELS: Record<ActionKind, string> = {
  call: 'Call',
  whatsapp: 'WhatsApp',
  documents: 'Documents',
  bank: 'Bank',
  signing: 'Signing',
  decide: 'Decide',
  none: 'Nothing To Do'
}

const KIND_TONES: Record<ActionKind, V2Tone> = {
  call: 'info',
  whatsapp: 'positive',
  documents: 'warning',
  bank: 'neutral',
  signing: 'signed',
  decide: 'danger',
  none: 'neutral'
}

/** The filter is by topic only: how the person is reached (call or WhatsApp) is not a topic. */
export const KIND_FILTERS: ActionKind[] = ['call', 'documents', 'bank', 'signing', 'decide']

export function BookingRowAction({ action }: { action: TellAction }) {
  // Nothing to do reads once, as the sentence alone: no chip and no why chip repeat it.
  if (action.kind === 'none') {
    return <span className="text-[14px] text-v2-text-secondary">{action.sentence || 'Nothing to do'}</span>
  }
  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <StatusPill tone={KIND_TONES[action.kind]}>{KIND_LABELS[action.kind]}</StatusPill>
      <span className="text-[14px] font-medium leading-5 text-v2-text">{action.sentence}</span>
      {action.why && (
        <span className="rounded-full bg-v2-surface-muted px-2 py-0.5 text-[12px] leading-4 text-v2-text-secondary">
          {action.why}
        </span>
      )}
    </div>
  )
}

/** The What To Do Next filter: All plus one chip per kind. */
export function BookingKindFilter({
  value,
  onChange
}: {
  value: ActionKind | 'all'
  onChange: (next: ActionKind | 'all') => void
}) {
  return (
    <div role="group" aria-label="What To Do Next" className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] text-v2-text-secondary">What To Do Next</span>
      {(['all', ...KIND_FILTERS] as const).map((kind) => (
        <Button key={kind} type="button" variant="chip" aria-pressed={value === kind} onClick={() => onChange(kind)}>
          {kind === 'all' ? 'All' : KIND_LABELS[kind]}
        </Button>
      ))}
    </div>
  )
}

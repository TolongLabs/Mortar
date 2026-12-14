/**
 * Three-card intake mode selector for `/import`: switches between `Import A Sheet`
 * and `Type One Booking`, while keeping `Paste From WhatsApp` badged as `Coming Soon`.
 */

import { FileSpreadsheet, MessageSquareText, SquarePen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { CARD, StatusPill } from '@/components/v2/Card'

export type IntakeMode = 'upload' | 'type'

interface IntakeChoicesProps {
  mode: IntakeMode
  onSelect: (next: IntakeMode) => void
}

export function IntakeChoices({ mode, onSelect }: IntakeChoicesProps) {
  return (
    <section aria-label="Choose How To Add Bookings" className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <button
        type="button"
        aria-pressed={mode === 'upload'}
        onClick={() => onSelect('upload')}
        className={cn(
          CARD,
          'flex min-w-0 flex-col gap-3 p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-focus motion-reduce:transition-none',
          mode === 'upload' ? 'bg-v2-tint-lavender' : 'hover:bg-v2-hover/40'
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-v2-sm bg-v2-surface-muted text-v2-text">
            <FileSpreadsheet aria-hidden="true" className="size-4" />
          </span>
          <span className="text-[15px] font-medium leading-[22px] text-v2-text">Import A Sheet</span>
        </div>
        <p className="text-[13px] leading-[18px] text-v2-text-secondary">Upload CSV or Excel booking sheets.</p>
      </button>

      <button
        type="button"
        aria-pressed={mode === 'type'}
        onClick={() => onSelect('type')}
        className={cn(
          CARD,
          'flex min-w-0 flex-col gap-3 p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-focus motion-reduce:transition-none',
          mode === 'type' ? 'bg-v2-tint-lavender' : 'hover:bg-v2-hover/40'
        )}
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-v2-sm bg-v2-surface-muted text-v2-text">
            <SquarePen aria-hidden="true" className="size-4" />
          </span>
          <span className="text-[15px] font-medium leading-[22px] text-v2-text">Type One Booking</span>
        </div>
        <p className="text-[13px] leading-[18px] text-v2-text-secondary">Enter one buyer and unit now.</p>
      </button>

      <button
        type="button"
        aria-disabled="true"
        onClick={() => {}}
        className={cn(
          CARD,
          'flex min-w-0 cursor-not-allowed flex-col gap-3 p-5 text-left opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-focus'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-v2-sm bg-v2-surface-muted text-v2-text-muted">
              <MessageSquareText aria-hidden="true" className="size-4" />
            </span>
            <span className="text-[15px] font-medium leading-[22px] text-v2-text">Paste From WhatsApp</span>
          </div>
          <StatusPill tone="neutral">Coming Soon</StatusPill>
        </div>
        <p className="text-[13px] leading-[18px] text-v2-text-muted">Read a sales agent&apos;s booking message.</p>
      </button>
    </section>
  )
}

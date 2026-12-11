/**
 * Status pill: the spec's single way to show state.
 * Six tones (neutral, info, positive, warning, danger, signed); the tone's
 * 6px solid dot always sits next to a word: never colour alone.
 */

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatusPillTone = 'neutral' | 'info' | 'positive' | 'warning' | 'danger' | 'signed'

const TONE_STYLES: Record<StatusPillTone, { pill: string; dot: string }> = {
  neutral: { pill: 'bg-v2-neutral-bg text-v2-neutral-fg', dot: 'bg-v2-neutral-fg' },
  info: { pill: 'bg-v2-info-bg text-v2-info-fg', dot: 'bg-v2-info-fg' },
  positive: { pill: 'bg-v2-positive-bg text-v2-positive-fg', dot: 'bg-v2-positive-fg' },
  warning: { pill: 'bg-v2-warning-bg text-v2-warning-fg', dot: 'bg-v2-warning-fg' },
  danger: { pill: 'bg-v2-danger-bg text-v2-danger-fg', dot: 'bg-v2-danger-fg' },
  // Signed is the only solid pill: its dot uses the tone's fg colour.
  signed: { pill: 'bg-v2-signed-bg text-v2-signed-fg', dot: 'bg-v2-signed-fg' }
}

type StatusPillProps = {
  tone: StatusPillTone
  children: ReactNode
  className?: string
}

export function StatusPill({ tone, children, className }: StatusPillProps) {
  const styles = TONE_STYLES[tone]
  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-xs font-medium',
        styles.pill,
        className
      )}
    >
      <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', styles.dot)} />
      {children}
    </span>
  )
}

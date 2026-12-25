/**
 * v2 cards (docs/DESIGN.md, Content Grid and Data Display): the Widget Card of
 * the Overview bento and every page's sections, the KPI Strip, the Status Pill
 * and the Suggestion Card. Values follow the Figma components.
 */

import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** The opaque white card: hairline edge, card shadow, `radius/lg`. */
export const CARD = 'rounded-v2-lg bg-v2-surface shadow-v2-card'

/**
 * A titled card. `meta` is the short chip after the title, `action` sits at the
 * right of the header. `index` staggers the first-load rise, 40 ms apart, at
 * most 6 (docs/DESIGN.md, Component Patterns).
 */
export function WidgetCard({
  title,
  meta,
  metaTone,
  action,
  children,
  index = 0,
  warm = false,
  className,
  bodyClassName,
  ...rest
}: {
  title: ReactNode
  meta?: ReactNode
  /** Colours the meta chip with a status tone; the chip's text is its word. Neutral when unset. */
  metaTone?: V2Tone
  action?: ReactNode
  children: ReactNode
  index?: number
  /** One Warm card per page at most. */
  warm?: boolean
  className?: string
  bodyClassName?: string
} & Omit<React.HTMLAttributes<HTMLElement>, 'title'>) {
  const reduce = useReducedMotion()
  return (
    <motion.section
      initial={{ opacity: 0, y: reduce ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1], delay: Math.min(index, 5) * 0.04 }}
      className={cn(
        CARD,
        'flex min-h-0 min-w-0 flex-col gap-4 p-6 font-v2-sans text-v2-text',
        warm && 'border-transparent bg-v2-tint-warm',
        className
      )}
      {...(rest as object)}
    >
      <header className="@container/head flex min-w-0 shrink-0 items-center gap-2">
        <h2 className="truncate text-[17px] font-medium leading-6 tracking-[-0.01em]">{title}</h2>
        {meta !== undefined && meta !== null && (
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium leading-4 tabular-nums @max-[240px]/head:hidden',
              metaTone ? TONES[metaTone] : 'bg-v2-surface-muted text-v2-text-secondary'
            )}
          >
            {meta}
          </span>
        )}
        <span className="min-w-0 flex-1" />
        {action}
      </header>
      <div className={cn('min-h-0 flex-1', bodyClassName)}>{children}</div>
    </motion.section>
  )
}

export type KpiCell = { label: string; value: ReactNode; tooltip?: string }

/** A figure in `v2/Figure/M` with one short label and no sentence under it. */
export function KpiStrip({ cells, className }: { cells: KpiCell[]; className?: string }) {
  return (
    <dl className={cn(CARD, 'flex min-w-0 shrink-0 font-v2-sans', className)}>
      {cells.map((cell, i) => (
        <div
          key={cell.label}
          className={cn('flex min-w-0 flex-1 flex-col-reverse gap-2 p-6', i > 0 && 'border-l border-v2-hairline')}
        >
          <dd className="truncate text-[30px] leading-[34px] tracking-[-0.04em] text-v2-text tabular-nums">
            {cell.tooltip ? (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      className="rounded-v2-xs outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
                    >
                      {cell.value}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{cell.tooltip}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ) : (
              cell.value
            )}
          </dd>
          <dt className="truncate text-[13px] leading-[18px] text-v2-text-muted">{cell.label}</dt>
        </div>
      ))}
    </dl>
  )
}

export type V2Tone = 'positive' | 'warning' | 'danger' | 'info' | 'neutral' | 'signed'

const TONES: Record<V2Tone, string> = {
  positive: 'bg-v2-positive-bg text-v2-positive-fg',
  warning: 'bg-v2-warning-bg text-v2-warning-fg',
  danger: 'bg-v2-danger-bg text-v2-danger-fg',
  info: 'bg-v2-info-bg text-v2-info-fg',
  neutral: 'bg-v2-neutral-bg text-v2-neutral-fg',
  signed: 'bg-v2-signed-bg text-v2-signed-fg'
}

/** A dot and the tone's word. Colour never travels without the word. */
export function StatusPill({ tone, children, className }: { tone: V2Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[12px] font-medium leading-4',
        TONES[tone],
        className
      )}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  )
}

/**
 * The only way a Mortar AI suggestion appears: the lavender card with the
 * Mortar AI Suggests chip, the suggestion in v2/Body/M, a reason line
 * and the actions. Nothing changes until a person confirms.
 */
export function SuggestionCard({
  suggestion,
  reason,
  actions,
  className,
  variant = 'card'
}: {
  suggestion: ReactNode
  reason?: ReactNode
  actions?: ReactNode
  className?: string
  /** `row` is one slim line (two on a phone) for a page that must stay compact. */
  variant?: 'card' | 'row'
}) {
  if (variant === 'row') {
    return (
      <div
        className={cn(
          'flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-v2-md bg-v2-tint-lavender px-4 py-2.5 font-v2-sans',
          className
        )}
      >
        <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-medium leading-4 text-v2-link">
          <Sparkles aria-hidden="true" className="size-4" />
          Mortar AI Suggests
        </span>
        <p className="min-w-0 flex-1 basis-60 text-[14px] leading-5 text-v2-text">
          {suggestion}
          {reason && <span className="ml-2 text-[12px] font-medium leading-4 text-v2-text-secondary">{reason}</span>}
        </p>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    )
  }
  return (
    <div className={cn('flex flex-col gap-3 rounded-v2-md bg-v2-tint-lavender p-4 font-v2-sans', className)}>
      <span className="flex items-center gap-1.5 text-[12px] font-medium leading-4 text-v2-link">
        <Sparkles aria-hidden="true" className="size-4" />
        Mortar AI Suggests
      </span>
      <p className="v2-body text-v2-text">{suggestion}</p>
      {reason && <p className="text-[12px] font-medium leading-4 text-v2-text-secondary">{reason}</p>}
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/** The Suggestion Card's two actions: a Secondary pill and a Ghost pill, Small size. */
export const SMALL_SECONDARY =
  'inline-flex h-8 items-center justify-center gap-2 rounded-full border border-v2-strong bg-v2-surface px-3 text-[12px] font-medium leading-4 text-v2-text outline-none transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:text-v2-text-muted'
export const SMALL_GHOST =
  'inline-flex h-8 items-center justify-center gap-2 rounded-full bg-v2-text/6 px-3 text-[12px] font-medium leading-4 text-v2-text outline-none transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] hover:bg-v2-text/10 focus-visible:ring-2 focus-visible:ring-v2-focus motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:text-v2-text-muted'

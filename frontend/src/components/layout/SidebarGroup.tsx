/**
 * Collapsible sidebar navigation group with an icon tile, description,
 * optional closed-state summary chip, and vertical guide-line tree.
 */

import { type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Briefcase, ChevronRight, Inbox, TrendingUp, UserCog, type LucideIcon } from 'lucide-react'
import type { SidebarGroupId } from '@/lib/persona'
import { cn } from '@/lib/utils'

type GroupMeta = {
  title: string
  description: string
  icon: LucideIcon
  tileClass: string
  chipClass: string
  guideClass: string
}

export const SIDEBAR_GROUP_ORDER: readonly SidebarGroupId[] = ['work', 'bringIn', 'plan', 'account']

export const SIDEBAR_GROUPS: Record<SidebarGroupId, GroupMeta> = {
  work: {
    title: 'Work',
    description: 'Bookings to chase today',
    icon: Briefcase,
    tileClass: 'bg-v2-tint-warm text-v2-text-accent',
    chipClass: 'bg-v2-tint-warm text-v2-text-accent',
    guideClass: 'border-v2-data-coral/65'
  },
  bringIn: {
    title: 'Bring In',
    description: 'Letters and WhatsApps in',
    icon: Inbox,
    tileClass: 'bg-v2-tint-lavender text-v2-info-fg',
    chipClass: 'bg-v2-tint-lavender text-v2-info-fg',
    guideClass: 'border-v2-data-purple/65'
  },
  plan: {
    title: 'Plan',
    description: 'What will sign this quarter',
    icon: TrendingUp,
    tileClass: 'bg-v2-positive-bg text-v2-positive-fg',
    chipClass: 'bg-v2-positive-bg text-v2-positive-fg',
    guideClass: 'border-v2-data-blue/65'
  },
  account: {
    title: 'Account',
    description: 'Your profile and settings',
    icon: UserCog,
    tileClass: 'bg-v2-tint-rose text-v2-text-secondary',
    chipClass: 'bg-v2-neutral-bg text-v2-neutral-fg',
    guideClass: 'border-v2-strong/65'
  }
}

const EASE_OUT_EXPO = [0.23, 1, 0.32, 1] as const

export function SidebarGroup({
  id,
  open,
  onToggle,
  summaryCount,
  children
}: {
  id: SidebarGroupId
  open: boolean
  onToggle: () => void
  summaryCount?: number
  children: ReactNode
}) {
  const reduce = useReducedMotion()
  const meta = SIDEBAR_GROUPS[id]
  const Icon = meta.icon
  const panelId = `sidebar-group-${id}`

  return (
    <div className="flex flex-col" data-group={id} data-open={open}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full items-center gap-2.5 rounded-v2-md border border-v2-hairline bg-v2-surface px-2.5 py-2 text-left shadow-v2-card outline-none transition-colors duration-[var(--motion-fast)] hover:border-v2-strong hover:bg-v2-surface-muted focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98]"
      >
        <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-v2-xs', meta.tileClass)}>
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-[17px] tracking-[-0.005em] text-v2-text">
              {meta.title}
            </span>{' '}
            {!open && summaryCount !== undefined && (
              <span
                className={cn(
                  'ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-[15px] tabular-nums',
                  meta.chipClass
                )}
              >
                {summaryCount.toLocaleString('en-MY')}
              </span>
            )}
          </span>
          <span className="line-clamp-2 text-[11px] leading-[15px] text-v2-text-muted">{meta.description}</span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0 text-v2-text-muted transition-transform duration-[220ms] ease-out',
            open && 'rotate-90'
          )}
        />
      </button>

      <motion.div
        id={panelId}
        initial={false}
        animate={open ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT_EXPO }}
        aria-hidden={!open}
        inert={!open}
        className="overflow-hidden"
      >
        <div className={cn('ml-[22px] mt-1 flex flex-col gap-0.5 border-l-[1.5px] pl-2.5', meta.guideClass)}>
          {children}
        </div>
      </motion.div>
    </div>
  )
}

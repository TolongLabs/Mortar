/**
 * One group of sidebar links under a quiet label (`v2/Nav Group Label`,
 * docs/DESIGN.md, Sidebar). The label is plain muted text: no tile, no
 * description, no fold. In the collapsed rail the label gives way to a short
 * hairline between groups.
 */

import { type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { SidebarGroupId } from '@/lib/persona'
import { cn } from '@/lib/utils'

export const SIDEBAR_GROUP_ORDER: readonly SidebarGroupId[] = ['work', 'bringIn', 'plan']

export const SIDEBAR_GROUP_TITLES: Record<SidebarGroupId, string> = {
  work: 'Work',
  bringIn: 'Bring In',
  plan: 'Plan'
}

export function SidebarGroup({
  id,
  expanded,
  first = false,
  children
}: {
  id: SidebarGroupId
  expanded: boolean
  /** The top group needs no space or rule above it. */
  first?: boolean
  children: ReactNode
}) {
  const reduce = useReducedMotion()

  return (
    <div
      role="group"
      aria-label={SIDEBAR_GROUP_TITLES[id]}
      data-group={id}
      className={cn('flex flex-col gap-0.5', !first && (expanded ? 'pt-3' : 'pt-1'))}
    >
      <div
        className={cn(
          'relative flex shrink-0 items-center',
          expanded ? 'h-6 px-2' : 'h-3 justify-center',
          !expanded && first && 'hidden'
        )}
      >
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.span
              key="label"
              aria-hidden="true"
              initial={{ opacity: 0, x: reduce ? 0 : -4 }}
              animate={{ opacity: 1, x: 0, transition: { duration: 0.12, delay: reduce ? 0 : 0.12 } }}
              exit={{ opacity: 0, x: reduce ? 0 : -4, transition: { duration: reduce ? 0.12 : 0.08 } }}
              className="truncate text-[12px] font-medium leading-4 text-v2-text-muted"
            >
              {SIDEBAR_GROUP_TITLES[id]}
            </motion.span>
          )}
        </AnimatePresence>
        {!expanded && !first && <span aria-hidden="true" className="h-px w-6 bg-v2-hairline" />}
      </div>
      {children}
    </div>
  )
}

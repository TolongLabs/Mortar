/**
 * The sidebar's theme switch: a Light and Dark segmented control, or one round
 * button in the collapsed rail (docs/DESIGN.md, Sidebar). As the sidebar collapses
 * or expands it narrows or widens with it, and the two forms crossfade from 120 to
 * 240 ms (Figma, Motion Spec · Sidebar Collapse And Expand). Reduced motion: one
 * 120 ms crossfade, no width change.
 */

import { Moon, Sun } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useTheme } from '@/hooks/useTheme'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const MODES = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon }
] as const

const EASE_OUT = [0, 0, 0.2, 1] as const

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const reduce = useReducedMotion()
  const fade = reduce ? { duration: 0.12 } : { duration: 0.12, delay: 0.12, ease: EASE_OUT }
  return (
    // A CSS transition, not framer: between 40 px and 100 % it keeps tracking the sidebar as it grows or shrinks.
    <div
      data-tour="theme-switch"
      className={cn(
        'relative shrink-0 transition-[width,height,border-radius,background-color,box-shadow] duration-[240ms] ease-out motion-reduce:transition-[background-color,box-shadow]',
        compact ? 'size-10 rounded-full bg-v2-surface shadow-v2-raised' : 'h-9 w-full rounded-v2-sm bg-v2-hover'
      )}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={compact ? 'round' : 'segments'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={fade}
          className="absolute inset-0"
        >
          {compact ? <RoundSwitch /> : <Segments />}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function RoundSwitch() {
  const { resolved, toggle } = useTheme()
  const Icon = resolved === 'light' ? Moon : Sun
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={toggle}
            aria-label={resolved === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            className="flex size-full items-center justify-center rounded-full text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            <Icon aria-hidden="true" className="size-5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">{resolved === 'light' ? 'Dark Theme' : 'Light Theme'}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function Segments() {
  const { resolved, setTheme } = useTheme()
  return (
    <div role="radiogroup" aria-label="Theme" className="flex size-full gap-1 p-1">
      {MODES.map(({ id, label, icon: Icon }) => {
        const active = resolved === id
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(id)}
            className={cn(
              'relative flex flex-1 items-center justify-center gap-1.5 rounded-v2-xs text-[12px] font-medium leading-4 outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
              active ? 'text-v2-text' : 'text-v2-text-muted hover:text-v2-text'
            )}
          >
            {active && (
              <motion.span
                layoutId="theme-pill"
                transition={{ duration: 0.12, ease: [0.4, 0, 0.2, 1] }}
                className="absolute inset-0 rounded-v2-xs bg-v2-surface shadow-v2-raised"
              />
            )}
            <Icon aria-hidden="true" className="relative size-3.5" />
            <span className="relative">{label}</span>
          </button>
        )
      })}
    </div>
  )
}

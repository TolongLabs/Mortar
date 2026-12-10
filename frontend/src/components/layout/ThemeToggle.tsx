/**
 * The sidebar's theme switch: a Light and Dark segmented control, or one round
 * button in the collapsed rail (docs/DESIGN.md, Sidebar).
 */

import { Moon, Sun } from 'lucide-react'
import { motion } from 'framer-motion'
import { useTheme } from '@/hooks/useTheme'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const MODES = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon }
] as const

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolved, setTheme, toggle } = useTheme()

  if (compact) {
    const Icon = resolved === 'light' ? Moon : Sun
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={toggle}
              aria-label={resolved === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className="flex size-10 items-center justify-center rounded-full bg-v2-surface text-v2-text shadow-v2-raised outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              <Icon aria-hidden="true" className="size-5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{resolved === 'light' ? 'Dark Theme' : 'Light Theme'}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="flex h-9 w-full gap-1 rounded-v2-sm bg-v2-hover p-1">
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

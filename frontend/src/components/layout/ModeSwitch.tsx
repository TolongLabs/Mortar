/** The one switch between Mortar AI and the dashboard, in the same place in both shells. */
import { Link, useLocation } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { useChatStore } from '@/components/brain/chatStore'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { canPersonaOpen, usePersonaSafe } from '@/lib/persona'
import { cn } from '@/lib/utils'

export function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const { pathname } = useLocation()
  const { persona } = usePersonaSafe()
  const left = useChatStore()?.dashboard ?? '/chase'
  const dashboard = canPersonaOpen(persona, left.split('?')[0]!) ? left : '/chase'
  const ai = pathname === '/ai'

  // The collapsed rail has room for one tile: the way to Mortar AI.
  if (compact)
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to="/ai"
              aria-label="Mortar AI"
              className="flex size-9 shrink-0 items-center justify-center self-center rounded-v2-sm bg-v2-hover text-v2-text outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              <Sparkles aria-hidden="true" className="size-4" />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">Mortar AI</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )

  const segment = (active: boolean) =>
    cn(
      'flex flex-1 items-center justify-center whitespace-nowrap rounded-v2-xs px-2 text-[12px] font-medium leading-4 no-underline outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
      active ? 'bg-v2-surface text-v2-text shadow-v2-raised' : 'text-v2-text-secondary hover:text-v2-text'
    )
  return (
    <nav aria-label="Switch view" className="flex h-9 shrink-0 gap-1 rounded-v2-sm bg-v2-hover p-1">
      <Link to="/ai" aria-current={ai ? 'page' : undefined} className={segment(ai)}>
        Mortar AI
      </Link>
      <Link to={dashboard} aria-current={ai ? undefined : 'true'} className={segment(!ai)}>
        Dashboard
      </Link>
    </nav>
  )
}

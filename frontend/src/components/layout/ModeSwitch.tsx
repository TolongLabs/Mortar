/**
 * The one switch between Mortar AI and the dashboard, in the sidebar and in the top bar below `lg`. Open, it is the two
 * words, with a pill that slides to the one in view. In the collapsed rail it narrows to one button whose icon shows
 * where a click goes, within the sidebar's 240 ms.
 */
import { startTransition, useOptimistic, type MouseEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LayoutDashboard } from 'lucide-react'
import { useChatStore } from '@/components/brain/chatStore'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { canPersonaOpen, usePersonaSafe } from '@/lib/persona'
import { cn } from '@/lib/utils'

const EASE = 'ease-[cubic-bezier(0.4,0,0.2,1)] motion-reduce:transition-none'
/** A layer of the rail's switch leaves in the first 80 ms and arrives in the last 120 ms. */
const layer = (shown: boolean) =>
  cn('transition-[opacity,transform]', EASE, shown ? 'delay-[120ms] duration-[120ms]' : 'opacity-0 duration-[80ms]')

/** Whether Mortar AI is the view, from the moment the switch is pressed: the page itself may take longer to draw. */
export function useAiView() {
  const { pathname } = useLocation()
  const [ai, setAi] = useOptimistic(pathname === '/ai')
  // It ends with the navigation the same press starts, so the address has the last word.
  return [ai, (next: boolean) => startTransition(() => setAi(next))] as const
}

/** `compact` is the rail's collapsed state; the top bar, which never collapses, leaves it out. */
export function ModeSwitch({
  ai,
  onSwitch,
  compact
}: {
  ai: boolean
  onSwitch: (ai: boolean) => void
  compact?: boolean
}) {
  const { persona } = usePersonaSafe()
  const left = useChatStore()?.dashboard ?? '/chase'
  const dashboard = canPersonaOpen(persona, left.split('?')[0]!) ? left : '/chase'
  const rail = compact !== undefined
  const go = ai ? 'Go To Dashboard' : 'Go To Mortar AI'
  const press = (next: boolean) => (e: MouseEvent) => {
    // With a key held the browser opens another tab, and this one stays.
    if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) onSwitch(next)
  }

  const segment = (active: boolean) =>
    cn(
      'relative flex items-center justify-center whitespace-nowrap rounded-v2-xs px-2 text-[12px] font-medium leading-4 no-underline outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
      active ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text'
    )
  return (
    <div
      className={cn(
        'relative h-9 shrink-0 overflow-hidden rounded-v2-sm bg-v2-hover',
        rail && cn('transition-[width,margin] duration-[240ms]', EASE, compact ? 'ml-1.5 w-9' : 'w-full')
      )}
    >
      <nav
        aria-label="Switch view"
        inert={compact}
        className={cn(
          'grid h-9 grid-cols-2 gap-1 p-1',
          // The words keep the open width, so the narrowing box clips them instead of squeezing them.
          rail && cn('absolute left-0 top-0 w-[208px]', layer(!compact), compact && '-translate-x-1')
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            // One of the two equal halves, inside the 4 px around and between them.
            'absolute inset-y-1 left-1 w-[calc(50%-6px)] rounded-v2-xs bg-v2-surface shadow-v2-raised transition-transform duration-[var(--motion-fast)]',
            EASE,
            !ai && 'translate-x-[calc(100%+4px)]'
          )}
        />
        <Link to="/ai" onClick={press(true)} aria-current={ai ? 'page' : undefined} className={segment(ai)}>
          Mortar AI
        </Link>
        <Link to={dashboard} onClick={press(false)} aria-current={ai ? undefined : 'true'} className={segment(!ai)}>
          Dashboard
        </Link>
      </nav>
      {rail && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to={ai ? dashboard : '/ai'}
                onClick={press(!ai)}
                aria-label={go}
                inert={!compact}
                className={cn(
                  'absolute left-0 top-0 flex size-9 items-center justify-center rounded-v2-sm text-v2-text outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus active:scale-[0.96] motion-reduce:active:scale-100',
                  layer(compact)
                )}
              >
                {ai ? (
                  <LayoutDashboard aria-hidden="true" className="size-[18px]" />
                ) : (
                  <img src="/ai-mascot-avatar.png" alt="" className="size-[22px] rounded-v2-xs" />
                )}
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right">{go}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  )
}

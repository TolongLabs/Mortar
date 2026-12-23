/**
 * The slim top bar on small screens, below `lg`, where the sidebar is a drawer.
 * Shows the menu button, the view switch, breadcrumbs and Ask Mortar AI; the profile menu, the
 * theme switch and the Add menu live in the drawer. Mortar AI has no breadcrumbs and is itself where to ask.
 */

import { useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { AskTrigger } from '@/components/brain/AskTrigger'
import { ModeSwitch, useAiView } from './ModeSwitch'
import { usePersona } from '@/lib/persona'
import { ChevronRight, Home, Menu } from 'lucide-react'

type Crumb = { label: string; to?: string; icon?: React.ReactNode; short?: string }

const ROUTE_LABELS: Record<string, string> = {
  '/team': 'Team',
  '/sales-chart': 'Sales Chart',
  '/bookings': 'Bookings',
  '/chase': 'Overview',
  '/legal': 'Legal',
  '/forecast': 'Forecast',
  '/what-works': 'What Works',
  '/documents/upload': 'Upload A Document',
  '/import': 'Add Bookings',
  '/settings': 'Settings'
}

function useBreadcrumbs(): Crumb[] {
  const { pathname } = useLocation()
  const { id } = useParams()
  const { home } = usePersona()

  const crumbs: Crumb[] = [{ label: 'Home', to: home, icon: <Home className="h-3.5 w-3.5" /> }]

  if (id && pathname.startsWith('/bookings/')) {
    crumbs.push({ label: 'Bookings', to: '/bookings' })
    crumbs.push({ label: `Booking ${id}`, short: id })
    return crumbs
  }

  const label = ROUTE_LABELS[pathname]
  if (label) crumbs.push({ label })
  return crumbs
}

/**
 * Renders the sticky top nav with route-aware breadcrumbs and workspace controls.
 * @param props - Optional minimal mode plus mobile sidebar menu callback from the app shell.
 */
export function AppNav({ minimal, onMenuClick }: { minimal?: boolean; onMenuClick?: () => void } = {}) {
  const crumbs = useBreadcrumbs()
  const onAi = useLocation().pathname === '/ai'
  const [ai, onSwitch] = useAiView()
  const opened = useRef(false)

  // Show only the last (current) crumb on mobile to save horizontal space
  const lastCrumb = crumbs[crumbs.length - 1]

  return (
    <nav className="z-50 shrink-0 border-b border-v2-hairline bg-v2-sidebar">
      <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-6">
        {/* Left: Hamburger (mobile) + Breadcrumbs */}
        <div className="flex min-w-0 items-center gap-2">
          {!minimal && onMenuClick && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open menu"
                    // Focus the drawer hands back is not a wish to read the tooltip.
                    onFocus={(e) => {
                      if (opened.current) e.preventDefault()
                      opened.current = false
                    }}
                    onClick={(e) => {
                      // Safari leaves a pressed button without focus, and the drawer gives focus back to what had it.
                      e.currentTarget.focus()
                      opened.current = true
                      onMenuClick()
                    }}
                    className="flex size-9 shrink-0 items-center justify-center rounded-v2-sm text-v2-text-secondary transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Open Menu</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {!minimal && onMenuClick && <ModeSwitch ai={ai} onSwitch={onSwitch} />}
          {!minimal && !onAi && (
            <>
              {/* Full breadcrumbs at sm+ */}
              <div className="hidden min-w-0 items-center gap-1 text-sm sm:flex">
                {crumbs.map((crumb, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-v2-text-muted" />}
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        className="flex items-center gap-1.5 text-v2-text-secondary transition-colors hover:text-v2-text"
                      >
                        {crumb.icon}
                        <span className="truncate">{crumb.label}</span>
                      </Link>
                    ) : (
                      <span className="flex items-center gap-1.5 font-medium text-v2-text">
                        {crumb.icon}
                        <span className="truncate">{crumb.label}</span>
                      </span>
                    )}
                  </span>
                ))}
              </div>
              {/* Current page only on mobile; `short` keeps long labels readable */}
              <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium text-v2-text sm:hidden">
                {lastCrumb?.icon}
                {lastCrumb?.short ?? lastCrumb?.label}
              </span>
            </>
          )}
        </div>

        {/* Right: Ask + Notifications */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {!onAi && <AskTrigger />}
          <NotificationPopover />
        </div>
      </div>
    </nav>
  )
}

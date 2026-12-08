/**
 * Top navigation bar for app pages.
 * Shows breadcrumbs, the persona switch, notifications, and the theme toggle.
 */

import { Link, useLocation, useParams } from 'react-router-dom'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { ProfileMenu } from '@/components/layout/ProfileMenu'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { AskTrigger } from '@/components/brain/AskTrigger'
import { usePersona } from '@/lib/persona'
import { ChevronRight, Home, Menu } from 'lucide-react'

type Crumb = { label: string; to?: string; icon?: React.ReactNode; short?: string }

const ROUTE_LABELS: Record<string, string> = {
  '/team': 'Team',
  '/sales-chart': 'Sales Chart',
  '/bookings': 'Bookings',
  '/chase': 'Today',
  '/legal': 'Legal',
  '/forecast': 'Forecast',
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

  // Show only the last (current) crumb on mobile to save horizontal space
  const lastCrumb = crumbs[crumbs.length - 1]

  return (
    <nav className="fixed inset-x-0 top-0 z-50 border-b border-border bg-sidebar">
      <div className="flex h-14 items-center justify-between gap-2 px-3 sm:px-6 lg:ml-16">
        {/* Left — Hamburger (mobile) + Breadcrumbs */}
        <div className="flex min-w-0 items-center gap-2">
          {!minimal && onMenuClick && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open menu"
                    onClick={onMenuClick}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
                  >
                    <Menu className="h-5 w-5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Open Menu</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
          {!minimal && (
            <>
              {/* Full breadcrumbs at sm+ */}
              <div className="hidden min-w-0 items-center gap-1 text-sm sm:flex">
                {crumbs.map((crumb, i) => (
                  <span key={i} className="flex items-center gap-1">
                    {i > 0 && <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/50" />}
                    {crumb.to ? (
                      <Link
                        to={crumb.to}
                        className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {crumb.icon}
                        <span className="truncate">{crumb.label}</span>
                      </Link>
                    ) : (
                      <span className="flex items-center gap-1.5 font-medium text-foreground">
                        {crumb.icon}
                        <span className="truncate">{crumb.label}</span>
                      </span>
                    )}
                  </span>
                ))}
              </div>
              {/* Current page only on mobile; `short` keeps long labels readable */}
              <span className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium text-foreground sm:hidden">
                {lastCrumb?.icon}
                {lastCrumb?.short ?? lastCrumb?.label}
              </span>
            </>
          )}
        </div>

        {/* Right — Ask + Notifications + Theme + Persona */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <AskTrigger />
          <NotificationPopover />
          <ThemeToggle />
          <ProfileMenu />
        </div>
      </div>
    </nav>
  )
}

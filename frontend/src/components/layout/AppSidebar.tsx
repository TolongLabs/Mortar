/**
 * The v2 sidebar, one for the dashboard and Mortar AI (docs/DESIGN.md, Sidebar). It stays on the page when the view
 * changes, and only the part under Search differs between the two (`SidebarViews`).
 *
 * Expanded (232 px), top to bottom: the brand row with the bell, the view switch and slash search, then the view's own
 * part, then the profile trigger and the Light and Dark switch. On the dashboard that part is Add and Ask over the page
 * links, with their hero thumbnails, labels and counts under the quiet group labels Work, Bring In and Plan; on
 * Mortar AI it is Today and its threads (`ThreadRail`). Collapsed, it is a 72 px rail of the logo, the page tiles or
 * Today, the avatar and a round theme button; hovering the logo shows the toggle in the same tile. Below `lg` the same
 * body opens as a drawer from the top bar's menu button.
 *
 * The links come from `PERSONA_PAGES`, the same map `PersonaRoute` guards, so
 * a role can never be shown a page it cannot open.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, matchPath, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { PanelLeft, Plus, Sparkles, X } from 'lucide-react'
import { MortarMark } from '@/components/brand/MortarMark'
import { AskTrigger } from '@/components/brain/AskTrigger'
import { useChatStore } from '@/components/brain/chatStore'
import { ThreadRail } from '@/components/brain/ThreadRail'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { managerQueue } from '@/components/manager/managerQueue'
import { isActiveBooking } from '@/components/bookings/bookingHolders'
import { deskQueue } from '@/components/overview/queue'
import { useTheme } from '@/hooks/useTheme'
import { useCases, useSnapshot } from '@/lib/data'
import { sidebarGroupsFor, usePersona, type PersonaPage } from '@/lib/persona'
import { useTell } from '@/lib/useTell'
import { cn } from '@/lib/utils'
import { AddMenu } from './AddMenu'
import { ModeSwitch, useAiView } from './ModeSwitch'
import { ProfileMenu } from './ProfileMenu'
import { Reveal } from './Reveal'
import { SidebarGroup } from './SidebarGroup'
import { SidebarSearch } from './SidebarSearch'
import { SidebarViews } from './SidebarViews'
import { ThemeToggle } from './ThemeToggle'

const SIDEBAR_EXPANDED = 232
const SIDEBAR_COLLAPSED = 72
/** How long the drawer slides, `--motion-slow`. */
const DRAWER_MS = 250
const COLLAPSED_KEY = 'mortar.sidebar.collapsed'
const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const

/** The hero image each page's link shows as its thumbnail. */
const THUMBNAILS: Record<string, string> = {
  '/chase': 'overview',
  '/team': 'team',
  '/forecast': 'forecast',
  '/what-works': 'what-works',
  '/legal': 'legal',
  '/sales-chart': 'sales-chart',
  '/bookings': 'bookings',
  '/documents/upload': 'intake',
  '/import': 'add-bookings',
  '/settings': 'settings'
}

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    // Storage is optional: the rail still toggles for this visit.
  }
}

/** Whether the sidebar is collapsed, as this browser last left it. */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const toggle = useCallback(() => {
    setCollapsed((was) => {
      writeCollapsed(!was)
      return !was
    })
  }, [])
  return [collapsed, toggle] as const
}

/** Whether the window is at least `lg` wide, where the sidebar is a shell rather than a drawer. */
export function useIsDesktop() {
  const query = '(min-width: 1024px)'
  const [desktop, setDesktop] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return
    const change = () => setDesktop(list.matches)
    list.addEventListener('change', change)
    return () => list.removeEventListener('change', change)
  }, [])
  return desktop
}

/** The count beside a link: the desk's queue (the Manager's Decisions For You) on Overview, its bookings on Bookings. */
function useNavCounts(): Record<string, number | undefined> {
  const { snapshot } = useSnapshot()
  const cases = useCases()
  const { persona } = usePersona()
  const { tell, settled } = useTell()
  const queue = useMemo(() => {
    if (!snapshot) return undefined
    if (persona === 'manager') return managerQueue(snapshot, cases).decisions.length
    return settled ? deskQueue({ snapshot, cases, persona, tell }).length : undefined
  }, [snapshot, cases, persona, tell, settled])
  const bookings = useMemo(() => {
    if (!snapshot) return undefined
    const active = cases.filter(isActiveBooking).length
    return active > 0 ? active : undefined
  }, [snapshot, cases])
  return { '/chase': queue, '/bookings': bookings }
}

/** A row that closes to no height when the rail collapses: search, and Add with Ask. */
function Collapsible({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <motion.div
      initial={false}
      animate={show ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
      transition={{ duration: 0.12, ease: EASE_IN_OUT }}
      inert={!show}
      aria-hidden={!show}
      className="w-full shrink-0 overflow-hidden"
    >
      {children}
    </motion.div>
  )
}

function NavLink({
  page,
  active,
  count,
  expanded,
  index,
  onNavigate
}: {
  page: PersonaPage
  active: boolean
  count?: number
  expanded: boolean
  index: number
  onNavigate?: () => void
}) {
  const { resolved } = useTheme()
  const thumb = THUMBNAILS[page.to]
  const link = (
    <Link
      to={page.to}
      data-tour={
        page.to === '/bookings'
          ? 'sidebar-bookings'
          : page.to === '/sales-chart'
            ? 'sidebar-sales-chart'
            : page.to === '/forecast'
              ? 'sidebar-forecast'
              : page.to === '/legal'
                ? 'sidebar-legal'
                : page.to === '/team'
                  ? 'sidebar-team'
                  : undefined
      }
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      aria-label={expanded ? undefined : page.label}
      className={cn(
        'flex h-9 shrink-0 items-center gap-3 rounded-v2-sm px-2 py-1.5 outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus',
        expanded ? 'w-full' : 'w-12 justify-center',
        active ? 'bg-v2-nav-active shadow-v2-raised' : 'hover:bg-v2-hover'
      )}
    >
      <span className="relative size-[22px] shrink-0 overflow-hidden rounded-v2-xs bg-v2-hover">
        {thumb && (
          <img
            src={`/heroes/${thumb}${resolved === 'dark' ? '-dark' : ''}.webp`}
            alt=""
            draggable={false}
            className="size-full object-cover"
          />
        )}
      </span>
      <Reveal
        show={expanded}
        index={index}
        className={cn(
          'min-w-0 flex-1 truncate',
          active
            ? 'text-[14px] font-medium leading-5 tracking-[-0.005em] text-v2-text'
            : 'text-[14px] leading-5 tracking-[-0.005em] text-v2-text-secondary'
        )}
      >
        {page.label}
      </Reveal>
      {count !== undefined && (
        <Reveal
          show={expanded}
          index={index}
          className="shrink-0 text-[12px] leading-4 tabular-nums text-v2-text-muted"
        >
          {count.toLocaleString('en-MY')}
        </Reveal>
      )}
    </Link>
  )
  if (expanded) return link
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{page.label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** The logo, the wordmark and the bell. Hovering or focusing the logo shows the collapse toggle in its tile. */
function BrandRow({
  expanded,
  onToggle,
  onClose,
  onNavigate
}: {
  expanded: boolean
  /** Desktop: collapses or expands the rail. */
  onToggle?: () => void
  /** Drawer: closes it. */
  onClose?: () => void
  onNavigate?: () => void
}) {
  const { home } = usePersona()
  return (
    <div className="flex shrink-0 items-center gap-3 px-1 py-2">
      <div className="group/logo relative size-9 shrink-0 overflow-hidden rounded-v2-sm bg-v2-surface">
        <Link
          to={home}
          onClick={onNavigate}
          aria-label="Mortar home"
          className="flex size-full items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          <MortarMark size={22} title="" />
        </Link>
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={expanded}
            className="absolute inset-0 flex items-center justify-center rounded-v2-sm bg-v2-surface text-v2-text opacity-0 outline-none transition-opacity duration-[var(--motion-fast)] focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-v2-focus group-hover/logo:opacity-100"
          >
            <PanelLeft aria-hidden="true" className="size-[18px]" />
          </button>
        )}
      </div>
      <Reveal
        show={expanded}
        className="min-w-0 flex-1 text-[17px] font-bold leading-[22px] tracking-[-0.01em] text-v2-text"
      >
        Mortar
      </Reveal>
      {expanded && (
        <span className="shrink-0">
          <NotificationPopover />
        </span>
      )}
      {onClose && (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Close menu"
                onClick={onClose}
                className="flex size-8 shrink-0 items-center justify-center rounded-v2-sm text-v2-text-muted transition-colors hover:bg-v2-hover hover:text-v2-text"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Close Menu</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
    </div>
  )
}

/** The desktop shell, 232 px open and 72 px collapsed. */
function SidebarShell({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
  const reduce = useReducedMotion()
  const width = collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED
  return (
    <motion.aside
      data-sidebar
      data-state={collapsed ? 'collapsed' : 'expanded'}
      aria-label="Sidebar"
      initial={false}
      animate={{ width }}
      transition={{ duration: reduce ? 0 : 0.24, ease: EASE_IN_OUT }}
      style={{ width }}
      className="h-full shrink-0 overflow-hidden rounded-v2-xl bg-v2-sidebar shadow-v2-shell"
    >
      {children}
    </motion.aside>
  )
}

const QUICK =
  'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-v2-sm bg-v2-surface p-2 text-[12px] font-medium leading-4 text-v2-text outline-none transition-[background-color,border-color,color,scale] duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus motion-safe:active:scale-[0.98]'

function SidebarBody({
  expanded,
  onToggle,
  onClose,
  onNavigate,
  withAsk = true
}: {
  expanded: boolean
  /** The drawer leaves Ask to the top bar, which keeps it mounted on small screens. */
  withAsk?: boolean
  /** Desktop: collapses or expands the rail. */
  onToggle?: () => void
  /** Drawer: closes it. */
  onClose?: () => void
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()
  const { persona } = usePersona()
  const [ai, onSwitch] = useAiView()
  const reduce = useReducedMotion()
  // The page to come back to, so its link is lit while the links leave for Mortar AI and as they return.
  const left = useChatStore()?.dashboard.split('?')[0]
  const here = pathname === '/ai' && left ? left : pathname
  const bookingId = matchPath('/bookings/:id', here)?.params.id
  const counts = useNavCounts()
  const groups = useMemo(() => sidebarGroupsFor(persona), [persona])
  // A case keeps Bookings highlighted.
  const isActive = ({ to }: PersonaPage) => here === to || here.startsWith(`${to}/`)

  return (
    <div className="flex h-full flex-col gap-1 p-3 font-v2-sans">
      <BrandRow expanded={expanded} onToggle={onToggle} onClose={onClose} onNavigate={onNavigate} />

      {onToggle && (
        <div className="flex w-full shrink-0 flex-col">
          <ModeSwitch ai={ai} onSwitch={onSwitch} compact={!expanded} />
        </div>
      )}

      {/* Over the part below it: Add and Ask come out from behind the search bar. */}
      <div className="relative z-10 shrink-0">
        <Collapsible show={expanded}>
          <div className="pt-2.5">
            <SidebarSearch onNavigate={onNavigate} />
          </div>
        </Collapsible>
      </div>

      <SidebarViews
        ai={ai}
        still={!onToggle || !expanded || !!reduce}
        threads={<ThreadRail expanded={expanded} onNavigate={onNavigate} />}
        pages={
          <>
            <Collapsible show={expanded}>
              <div className="flex gap-2 pb-1">
                <AddMenu persona={persona} bookingId={bookingId}>
                  <button type="button" data-tour="add-menu" className={QUICK}>
                    <Plus aria-hidden="true" className="size-3.5" />
                    Add
                  </button>
                </AddMenu>
                {withAsk && (
                  <AskTrigger>
                    <button type="button" data-tour="ask-mortar" aria-label="Ask Mortar AI" className={QUICK}>
                      <Sparkles aria-hidden="true" className="size-3.5" />
                      Ask
                    </button>
                  </AskTrigger>
                )}
              </div>
            </Collapsible>

            <div aria-hidden="true" className="h-3 shrink-0" />

            <nav
              aria-label="Pages"
              data-tour="sidebar-nav"
              className={cn(
                'flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden',
                expanded ? 'pr-0.5' : 'items-center'
              )}
            >
              {groups.map((group, g) => (
                <SidebarGroup key={group.id} id={group.id} expanded={expanded} first={g === 0}>
                  {group.pages.map((page, i) => (
                    <NavLink
                      key={page.to}
                      page={page}
                      index={i}
                      expanded={expanded}
                      count={counts[page.to]}
                      onNavigate={onNavigate}
                      active={isActive(page)}
                    />
                  ))}
                </SidebarGroup>
              ))}
            </nav>
          </>
        }
      />

      <ProfileMenu compact={!expanded} />
      <div className="mt-1 flex w-full shrink-0 justify-center">
        <ThemeToggle compact={!expanded} />
      </div>
    </div>
  )
}

type AppSidebarProps = {
  /** Whether the mobile drawer is open (below `lg` only). */
  mobileOpen?: boolean
  onMobileClose?: () => void
}

export function AppSidebar({ mobileOpen = false, onMobileClose }: AppSidebarProps = {}) {
  const desktop = useIsDesktop()
  const { pathname } = useLocation()
  const [collapsed, toggle] = useSidebarCollapsed()
  const drawerRef = useRef<HTMLElement>(null)
  // What is in the drawer stays until it has slid away.
  const [drawn, setDrawn] = useState(mobileOpen)
  if (mobileOpen && !drawn) setDrawn(true)
  useEffect(() => {
    if (mobileOpen) return
    const timer = setTimeout(() => setDrawn(false), DRAWER_MS)
    return () => clearTimeout(timer)
  }, [mobileOpen])

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    if (!mobileOpen) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [mobileOpen])

  // Open drawer: Escape closes it, Tab stays inside it, and focus goes back to the menu button on close.
  useEffect(() => {
    if (!mobileOpen) return
    const returnTo = document.activeElement as HTMLElement | null
    const items = () => [...(drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])]
    items()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      // A menu or dialog inside the drawer takes its own Escape first.
      if (e.key === 'Escape' && !e.defaultPrevented) onMobileClose?.()
      if (e.key !== 'Tab') return
      const list = items()
      const first = list[0]
      const last = list[list.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      returnTo?.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mobileOpen])

  // Close the drawer on route change.
  useEffect(() => {
    if (mobileOpen && onMobileClose) onMobileClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  if (desktop)
    return (
      <SidebarShell collapsed={collapsed}>
        <SidebarBody expanded={!collapsed} onToggle={toggle} />
      </SidebarShell>
    )

  return (
    <>
      {!drawn && <SidebarSearch keyOnly />}
      <div
        className={`fixed inset-0 z-[70] ${mobileOpen ? '' : 'pointer-events-none'}`}
        aria-hidden={!mobileOpen}
        inert={!mobileOpen}
      >
        <div onClick={onMobileClose} className="sidebar-scrim drawer-scrim" data-open={mobileOpen} />
        <aside
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          className={`relative h-full w-[264px] max-w-[85vw] overflow-hidden bg-v2-sidebar shadow-v2-overlay transition-transform duration-[var(--motion-slow)] ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {drawn && <SidebarBody expanded withAsk={false} onClose={onMobileClose} onNavigate={onMobileClose} />}
        </aside>
      </div>
    </>
  )
}

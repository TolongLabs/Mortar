/**
 * The v2 sidebar, the app's only navigation (docs/DESIGN.md, Sidebar).
 *
 * Expanded (232 px), top to bottom: the brand row with the bell, slash search,
 * Add and Ask AI, the page links with their hero thumbnails, labels and counts,
 * then the profile trigger and the Light and Dark switch. Collapsed, it is a
 * 72 px rail of the logo, the page tiles, the avatar and a round theme button;
 * hovering the logo shows the toggle in the same tile. Below `lg` the same body
 * opens as a drawer from the top bar's menu button.
 *
 * The links come from `PERSONA_PAGES`, the same map `PersonaRoute` guards, so
 * a role can never be shown a page it cannot open.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { PanelLeft, Plus, Search, Sparkles, Upload, X } from 'lucide-react'
import { MortarMark } from '@/components/brand/MortarMark'
import { AskTrigger } from '@/components/brain/AskTrigger'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { managerQueue } from '@/components/manager/managerQueue'
import { isActiveBooking } from '@/components/bookings/bookingHolders'
import { myQueueItems } from '@/components/overview/queue'
import { useTheme } from '@/hooks/useTheme'
import { useCases, useSnapshot } from '@/lib/data'
import { PERSONA_PAGES, canPersonaOpen, usePersona, type PersonaPage, type SidebarGroupId } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { AddMenu } from './AddMenu'
import { FindBooking } from './FindBooking'
import { ProfileMenu } from './ProfileMenu'
import { SIDEBAR_GROUP_ORDER, SidebarGroup } from './SidebarGroup'
import { ThemeToggle } from './ThemeToggle'

export const SIDEBAR_EXPANDED = 232
export const SIDEBAR_COLLAPSED = 72
const COLLAPSED_KEY = 'mortar.sidebar.collapsed'
const GROUPS_STORAGE_KEY = 'mortar.sidebar.groups'
const EASE_IN_OUT = [0.4, 0, 0.2, 1] as const

type GroupOpenState = Record<SidebarGroupId, boolean>

const DEFAULT_GROUP_OPEN: GroupOpenState = {
  work: true,
  bringIn: false,
  plan: false,
  account: false
}

/** The hero image each page's link shows as its thumbnail. */
const THUMBNAILS: Record<string, string> = {
  '/chase': 'overview',
  '/team': 'team',
  '/forecast': 'forecast',
  '/legal': 'legal',
  '/sales-chart': 'sales-chart',
  '/bookings': 'bookings',
  '/documents/upload': 'intake',
  '/import': 'intake',
  '/settings': 'settings'
}

function readGroups(): GroupOpenState {
  try {
    const raw = window.localStorage.getItem(GROUPS_STORAGE_KEY)
    if (!raw) return DEFAULT_GROUP_OPEN
    const parsed = JSON.parse(raw) as Partial<Record<SidebarGroupId, unknown>>
    return {
      work: typeof parsed.work === 'boolean' ? parsed.work : DEFAULT_GROUP_OPEN.work,
      bringIn: typeof parsed.bringIn === 'boolean' ? parsed.bringIn : DEFAULT_GROUP_OPEN.bringIn,
      plan: typeof parsed.plan === 'boolean' ? parsed.plan : DEFAULT_GROUP_OPEN.plan,
      account: typeof parsed.account === 'boolean' ? parsed.account : DEFAULT_GROUP_OPEN.account
    }
  } catch {
    return DEFAULT_GROUP_OPEN
  }
}

function writeGroups(groups: GroupOpenState) {
  try {
    window.localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(groups))
  } catch {
    // Storage is optional: group toggles still work for this visit.
  }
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

/** The count beside a link: the persona's My Queue (the Manager's Decisions For You) on Overview, its bookings on Bookings. */
function useNavCounts(): Record<string, number | undefined> {
  const { snapshot } = useSnapshot()
  const cases = useCases()
  const { profile } = usePersona()
  const queue = useMemo(() => {
    if (!snapshot) return undefined
    if (profile.persona === 'manager') return managerQueue(snapshot, cases).decisions.length
    const suggestions = new Map(snapshot.nextActions.map((s) => [s.bookingId, s]))
    return myQueueItems({ snapshot, cases, profile, suggestions }).length
  }, [snapshot, cases, profile])
  const bookings = useMemo(() => {
    if (!snapshot) return undefined
    const active = cases.filter(isActiveBooking).length
    return active > 0 ? active : undefined
  }, [snapshot, cases])
  return { '/chase': queue, '/bookings': bookings }
}

/** Fades a label in from 4 px left, `index` steps of 40 ms after the width starts to open. */
function Reveal({
  show,
  index = 0,
  children,
  className
}: {
  show: boolean
  index?: number
  children: ReactNode
  className?: string
}) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.span
          className={className}
          initial={{ opacity: 0, x: reduce ? 0 : -4 }}
          animate={{
            opacity: 1,
            x: 0,
            transition: { duration: 0.12, delay: reduce ? 0 : 0.12 + index * 0.04 }
          }}
          exit={{ opacity: 0, x: reduce ? 0 : -4, transition: { duration: reduce ? 0.12 : 0.08 } }}
        >
          {children}
        </motion.span>
      )}
    </AnimatePresence>
  )
}

/** A row that closes to no height when the rail collapses: search, and Add with Ask AI. */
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

const QUICK =
  'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-v2-sm bg-v2-surface p-2 text-[12px] font-medium leading-4 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98]'

function SidebarBody({
  expanded,
  onToggle,
  onClose,
  onNavigate,
  withAsk = true
}: {
  expanded: boolean
  /** The drawer leaves Ask AI to the top bar, which keeps it mounted on small screens. */
  withAsk?: boolean
  /** Desktop: collapses or expands the rail. */
  onToggle?: () => void
  /** Drawer: closes it. */
  onClose?: () => void
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { persona } = usePersona()
  const caseMatch = useMatch('/bookings/:id')
  const counts = useNavCounts()
  const [finding, setFinding] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [openGroups, setOpenGroups] = useState<GroupOpenState>(readGroups)
  const searchButton = useRef<HTMLButtonElement>(null)
  const canUpload = canPersonaOpen(persona, '/documents/upload')

  const allowedPages = useMemo(() => PERSONA_PAGES.filter((page) => page.personas.includes(persona)), [persona])

  const groupedPages = useMemo(() => {
    const groups: Record<SidebarGroupId, PersonaPage[]> = {
      work: [],
      bringIn: [],
      plan: [],
      account: []
    }
    for (const page of allowedPages) {
      groups[page.navGroup].push(page)
    }
    for (const id of SIDEBAR_GROUP_ORDER) {
      groups[id].sort(
        (a, b) => (a.sidebar?.[persona] ?? Number.MAX_SAFE_INTEGER) - (b.sidebar?.[persona] ?? Number.MAX_SAFE_INTEGER)
      )
    }
    return groups
  }, [allowedPages, persona])

  const toggleGroup = useCallback((id: SidebarGroupId) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      writeGroups(next)
      return next
    })
  }, [])

  // `/` opens search from anywhere but a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')
      )
        return
      e.preventDefault()
      setFinding(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-full flex-col gap-1 p-3 font-v2-sans">
      {/* Brand row */}
      <div className="flex shrink-0 items-center gap-3 px-1 py-2">
        <div className="group/logo relative size-9 shrink-0 overflow-hidden rounded-v2-sm bg-v2-surface">
          <Link
            to="/app"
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

      <Collapsible show={expanded}>
        <div className="flex flex-col gap-1 pt-2.5">
          <button
            ref={searchButton}
            type="button"
            data-tour="header-search"
            onClick={() => setFinding(true)}
            aria-label="Search bookings"
            aria-keyshortcuts="/"
            className="flex h-9 w-full items-center gap-2 rounded-v2-sm bg-v2-hover px-3 text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-surface-muted focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            <Search aria-hidden="true" className="size-3.5 text-v2-text-muted" />
            <span className="flex-1 text-[13px] leading-[18px] text-v2-text-muted">Search</span>
            <span
              aria-hidden="true"
              className="rounded-v2-xs bg-v2-surface px-1.5 py-0.5 font-v2-mono text-[12px] leading-4 text-v2-text-muted"
            >
              /
            </span>
          </button>
          <div className="flex gap-2">
            <AddMenu persona={persona} bookingId={caseMatch?.params.id}>
              <button type="button" data-tour="add-menu" className={QUICK}>
                <Plus aria-hidden="true" className="size-3.5" />
                Add
              </button>
            </AddMenu>
            {withAsk && (
              <AskTrigger>
                <button type="button" data-tour="ask-mortar" aria-label="Ask Mortar AI" className={QUICK}>
                  <Sparkles aria-hidden="true" className="size-3.5" />
                  Ask AI
                </button>
              </AskTrigger>
            )}
          </div>
        </div>
      </Collapsible>

      {canUpload && (
        <Collapsible show={expanded}>
          <div className="pt-1.5">
            <button
              type="button"
              onClick={() => {
                navigate('/documents/upload')
                onNavigate?.()
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                const files = [...(e.dataTransfer?.files ?? [])]
                navigate('/documents/upload', { state: { bringIn: { files } } })
                onNavigate?.()
              }}
              className={cn(
                'group/slot flex w-full items-center gap-2.5 rounded-v2-md border-[1.5px] border-dashed px-2.5 py-2 text-left outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98]',
                dragOver
                  ? 'border-v2-accent bg-v2-tint-warm'
                  : 'border-v2-strong bg-v2-surface hover:border-v2-accent hover:bg-v2-tint-warm'
              )}
            >
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-v2-xs transition-colors duration-[var(--motion-fast)]',
                  dragOver
                    ? 'bg-v2-accent text-v2-on-accent'
                    : 'bg-v2-tint-lavender text-v2-info-fg group-hover/slot:bg-v2-accent group-hover/slot:text-v2-on-accent'
                )}
              >
                <Upload aria-hidden="true" className="size-4" />
              </span>
              <span className="min-w-0 flex-1 line-clamp-2 text-[12px] font-semibold leading-4 text-v2-text">
                Drop A File Or Paste A Message
              </span>
            </button>
          </div>
        </Collapsible>
      )}

      <div aria-hidden="true" className="h-2 shrink-0" />

      <nav
        aria-label="Pages"
        data-tour="sidebar-nav"
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden',
          expanded ? 'gap-2 pr-0.5' : 'gap-0.5'
        )}
      >
        {expanded
          ? SIDEBAR_GROUP_ORDER.filter((groupId) => groupedPages[groupId].length > 0).map((groupId) => (
              <SidebarGroup
                key={groupId}
                id={groupId}
                open={openGroups[groupId]}
                onToggle={() => toggleGroup(groupId)}
                summaryCount={groupId === 'work' ? counts['/chase'] : undefined}
              >
                {groupedPages[groupId].map((page, i) => (
                  <NavLink
                    key={page.to}
                    page={page}
                    index={i}
                    expanded
                    count={counts[page.to]}
                    onNavigate={onNavigate}
                    active={
                      pathname === page.to ||
                      pathname.startsWith(`${page.to}/`) ||
                      // A case keeps Bookings highlighted.
                      (page.to === '/bookings' && !!caseMatch)
                    }
                  />
                ))}
              </SidebarGroup>
            ))
          : allowedPages.map((page, i) => (
              <NavLink
                key={page.to}
                page={page}
                index={i}
                expanded={false}
                count={counts[page.to]}
                onNavigate={onNavigate}
                active={
                  pathname === page.to ||
                  pathname.startsWith(`${page.to}/`) ||
                  // A case keeps Bookings highlighted.
                  (page.to === '/bookings' && !!caseMatch)
                }
              />
            ))}
      </nav>

      <ProfileMenu compact={!expanded} />
      <div className="mt-1 flex w-full shrink-0 justify-center">
        <ThemeToggle compact={!expanded} />
      </div>

      <FindBooking
        open={finding}
        onOpenChange={setFinding}
        title="Find A Booking"
        returnFocusTo={() => searchButton.current}
        onPick={(id) => {
          onNavigate?.()
          navigate(`/bookings/${encodeURIComponent(id)}`)
        }}
      />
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
  const reduce = useReducedMotion()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const drawerRef = useRef<HTMLElement>(null)

  const toggle = useCallback(() => {
    setCollapsed((was) => {
      writeCollapsed(!was)
      return !was
    })
  }, [])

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

  if (desktop) {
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
        <SidebarBody expanded={!collapsed} onToggle={toggle} />
      </motion.aside>
    )
  }

  return (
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
        {mobileOpen && <SidebarBody expanded withAsk={false} onClose={onMobileClose} onNavigate={onMobileClose} />}
      </aside>
    </div>
  )
}

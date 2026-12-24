/**
 * Profile menu: the sidebar's profile trigger and the role switcher it opens,
 * on a Focus Scrim (docs/DESIGN.md, Profile Menu).
 *
 * Top to bottom: the Signed In As card (Avatar Photo, name, Role Badge and the
 * persona's two Overview figures), Switch Profile with the five demo profiles
 * (the current one is a grey row with no tick), then More: the pages this
 * persona reaches from the account menu (`group: 'account'` in
 * `PERSONA_PAGES`), and Sign Out. Picking a profile keeps the page on screen
 * when that person may open it, and opens their Overview otherwise.
 */

import { startTransition, useState } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import {
  Building2,
  ChevronsUpDown,
  ClipboardList,
  LayoutGrid,
  LogOut,
  Scale,
  Settings,
  TrendingUp,
  UsersRound
} from 'lucide-react'
import { canAccessBooking, createAssignmentAccessContext, DEMO_PROFILES, type StaffProfile } from '@mortar/core'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/DropdownMenu'
import { DESK_LABELS, DESK_OF_PERSONA } from '@/components/people/RoleLabel'
import { AvatarPhoto, RoleBadge } from '@/components/people/StaffIdentity'
import { useTodayFigures } from '@/components/chase/today'
import { notify } from '@/components/ui/toastConfig'
import { notificationStore, useNotifications } from '@/lib/notificationStore'
import { useSnapshot } from '@/lib/data'
import { canPersonaOpen, profileMenuPagesFor, usePersona } from '@/lib/persona'
import { signOut } from '@/lib/session'
import { useChatStore } from '@/components/brain/chatStore'
import { cn } from '@/lib/utils'
import { FocusScrim } from './FocusScrim'

/** Icon per page reached from More. */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  '/chase': LayoutGrid,
  '/team': UsersRound,
  '/forecast': TrendingUp,
  '/legal': Scale,
  '/sales-chart': Building2,
  '/bookings': ClipboardList,
  '/settings': Settings
}

const ITEM =
  'flex h-10 cursor-default gap-3 rounded-v2-sm px-3 py-2 text-[14px] font-medium leading-5 tracking-[-0.005em] text-v2-text focus:bg-v2-hover focus:text-v2-text'
const GROUP_LABEL = 'px-3 pb-1 pt-2 text-[12px] font-normal leading-4 text-v2-text-muted'

/** "Nurul Aina, Sales Admin": the name and role the trigger stands for. */
function who(profile: StaffProfile) {
  return `${profile.name}, ${DESK_LABELS[DESK_OF_PERSONA[profile.persona]]}`
}

/** The trigger the Focus Scrim leaves in focus. */
const profileTrigger = () => document.querySelector('[data-tour="profile-menu"]')

export function ProfileMenu({ compact = false }: { compact?: boolean }) {
  const { profile, setProfile, persona } = usePersona()
  const navigate = useNavigate()
  const { pathname, search, hash } = useLocation()
  const { snapshot } = useSnapshot()
  const chats = useChatStore()
  const figures = useTodayFigures()
  const [open, setOpen] = useState(false)
  const hasUnread = useNotifications().some((notification) => !notification.read)
  const unreadFor = (candidate: StaffProfile) =>
    candidate.id === profile.id ? hasUnread : notificationStore.hasUnreadFor(candidate.id)
  const desk = DESK_OF_PERSONA[profile.persona]
  const more = profileMenuPagesFor(persona)

  /** Whether `next` may open the page on screen: a booking by the server's own rule, on the records shown here. */
  const mayStay = (next: StaffProfile) => {
    const id = matchPath('/bookings/:id/*', pathname)?.params.id
    if (!id) return canPersonaOpen(next.persona, pathname)
    const booking = snapshot?.bookings.find((b) => b.id === id)
    return (
      !!booking &&
      canAccessBooking(booking, next, createAssignmentAccessContext(snapshot!, snapshot!.meta.referenceDate))
    )
  }
  const switchTo = (next: StaffProfile) => {
    if (next.id === profile.id) return
    const to = mayStay(next) ? pathname + search + hash : '/chase'
    // One change on screen, so the new person is never drawn on the last one's page.
    startTransition(() => {
      notify.clear()
      setProfile(next)
      navigate(to, { replace: true })
    })
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-tour="profile-menu"
            aria-label={`${who(profile)}. ${open ? 'Close' : 'Open'} profile menu${hasUnread ? ', New notifications' : ''}`}
            className={cn(
              'flex h-10 shrink-0 items-center gap-3 rounded-v2-sm text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-offset-2 focus-visible:ring-offset-v2-sidebar',
              compact ? 'w-12 justify-center' : 'w-full p-2'
            )}
          >
            <span className="relative inline-flex shrink-0">
              <AvatarPhoto profile={profile} size={32} />
              {hasUnread && (
                <span
                  aria-hidden="true"
                  className="absolute right-0 top-0 size-2 rounded-full bg-v2-accent ring-2 ring-v2-sidebar"
                />
              )}
            </span>
            {!compact && (
              <>
                <span aria-hidden="true" className="flex min-w-0 grow flex-col">
                  <span className="truncate text-[14px] font-medium leading-5 tracking-[-0.005em] text-v2-text">
                    {profile.name}
                  </span>
                  <span className="truncate text-[12px] leading-4 text-v2-text-muted">{DESK_LABELS[desk]}</span>
                </span>
                <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          sideOffset={8}
          aria-label="Profile"
          className="flex w-[336px] flex-col gap-3 rounded-v2-lg border-v2-hairline bg-v2-surface p-3 font-v2-sans text-v2-text shadow-v2-overlay [--menu-from:0.96]"
        >
          <div className="flex flex-col gap-2">
            <p className="text-[12px] leading-4 text-v2-text-muted">Signed In As</p>
            <div
              data-testid="signed-in-card"
              className="flex flex-col gap-3 rounded-v2-md border border-v2-strong bg-v2-surface p-4"
            >
              <div className="flex items-center gap-3">
                <AvatarPhoto profile={profile} size={48} />
                <div className="flex min-w-0 grow flex-col items-start gap-1">
                  <span className="truncate text-[17px] font-medium leading-6 tracking-[-0.01em]">{profile.name}</span>
                  <RoleBadge desk={desk} />
                </div>
              </div>
              <span aria-hidden="true" className="h-px w-full bg-v2-hairline" />
              <div className="flex gap-6">
                {(figures ?? [null, null]).map((figure, i) => (
                  <div key={i} className="flex flex-col gap-0.5">
                    <span className="text-[12px] leading-4 text-v2-text-muted">
                      {figure?.label ?? (i === 0 ? 'Stalled Bookings' : 'Due Or Overdue')}
                    </span>
                    <span className="text-[30px] leading-[34px] tracking-[-0.04em] tabular-nums">
                      {figure ? figure.value : '–'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DropdownMenuGroup>
            <DropdownMenuLabel className={GROUP_LABEL}>Switch Profile</DropdownMenuLabel>
            {DEMO_PROFILES.map((p) => {
              const current = p.id === profile.id
              const unread = unreadFor(p)
              return (
                <DropdownMenuItem
                  key={p.id}
                  aria-label={unread ? `${who(p)}, New notifications` : undefined}
                  aria-current={current ? 'true' : undefined}
                  onSelect={() => switchTo(p)}
                  className={cn(ITEM, 'gap-2', current && 'bg-v2-hover')}
                >
                  <span className="relative inline-flex shrink-0">
                    <AvatarPhoto profile={p} size={24} />
                    {unread && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 top-0 size-2 rounded-full bg-v2-accent ring-2 ring-v2-surface"
                      />
                    )}
                  </span>
                  <span className="grow truncate">{p.name}</span>
                  <RoleBadge desk={DESK_OF_PERSONA[p.persona]} />
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuGroup>

          <DropdownMenuSeparator className="-mx-0 my-0 bg-v2-hairline" />

          <DropdownMenuGroup>
            <DropdownMenuLabel className={GROUP_LABEL}>More</DropdownMenuLabel>
            {more.map((page) => {
              const Icon = PAGE_ICONS[page.to] ?? Settings
              return (
                <DropdownMenuItem key={page.to} onSelect={() => navigate(page.to)} className={ITEM}>
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  {page.label}
                </DropdownMenuItem>
              )
            })}
            <DropdownMenuItem
              onSelect={() => {
                chats?.close()
                void signOut().finally(() => navigate('/sign-in'))
              }}
              className={cn(ITEM, 'text-v2-danger-fg focus:text-v2-danger-fg')}
            >
              <LogOut aria-hidden="true" className="size-5 shrink-0" />
              Sign Out
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <FocusScrim open={open} around={profileTrigger} />
    </>
  )
}

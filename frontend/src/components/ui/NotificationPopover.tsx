/**
 * Notification bell + panel for the app sidebar (docs/DESIGN.md, Notifications).
 *
 * Reads from `notificationStore` (localStorage-backed). The panel is a Radix
 * popover portalled to the body above the same Focus Scrim as the Add menu.
 * Tab reaches the rows. Escape closes the panel and returns focus to the bell.
 * An outside click also closes it. Clicking a notification marks it read,
 * the X button dismisses it, and "Clear All" empties the list.
 *
 * Notifications come from `lib/notificationStore.ts` and are pushed by
 * `notify.success` (toastConfig) and any other producer that wants a
 * persistent record.
 */

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { formatDate } from '@/components/case/format'
import { FocusScrim } from '@/components/layout/FocusScrim'
import { SMALL_GHOST } from '@/components/v2/Card'
import { Fold, FoldItem } from '@/components/ui/fold'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isAppPath, notificationStore, useNotifications } from '@/lib/notificationStore'
import { cn } from '@/lib/utils'

/** A single stored notification rendered in the panel. */
export type Notification = {
  id: string
  title: string
  description: string
  /** Simulated time (`simNow`): the reference date with the wall-clock time. */
  timestamp: string
  /** `false` until the user opens the panel and clicks this notification. */
  read: boolean
  /** App path to open on click; absent on older entries. */
  href?: string
}

/** The trigger the Focus Scrim leaves in focus. */
const bellTrigger = () => document.querySelector('[data-tour="notifications"]')

const ROW = 'min-w-0 flex-1 text-left'

/** Title, date and second line of one notification. */
const rowContent = (notification: Notification) => (
  <>
    <span className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 text-[15px] font-medium leading-[22px] tracking-[-0.005em] text-v2-text [overflow-wrap:anywhere]">
        {!notification.read && <span className="sr-only">Unread · </span>}
        {notification.title}
      </span>
      <span className="shrink-0 text-[12px] leading-4 text-v2-text-muted tabular-nums">
        {formatDate(notification.timestamp)}
      </span>
    </span>
    <span className="mt-0.5 block text-[13px] leading-[18px] text-v2-text-muted">{notification.description}</span>
  </>
)

/**
 * Bell button + notifications panel. Shows the unread count as a badge on
 * the bell. The panel is a v2 overlay surface (docs/DESIGN.md, Menus And
 * Overlays): 17 px Medium heading, 15 px titles, 13 px second lines and the
 * 12 px date on the right of each row.
 */
export function NotificationPopover() {
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const notifications = useNotifications()
  const unreadCount = notifications.filter((n) => !n.read).length
  // An entry with no link cannot be clicked, so seeing it in the panel is what reads it.
  const handleOpenChange = (next: boolean) => {
    if (next) for (const n of notifications) if (!n.read && !isAppPath(n.href)) notificationStore.markAsRead(n.id)
    setOpen(next)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-tour="notifications"
          aria-label="Notifications"
          className="relative flex size-9 shrink-0 items-center justify-center rounded-full text-v2-text-secondary outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <Bell aria-hidden="true" className="size-[18px]" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              data-scrim-keep
              className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-v2-accent px-1 text-[10px] font-medium leading-4 text-v2-on-accent tabular-nums"
            >
              {unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="bottom"
        sideOffset={8}
        collisionPadding={16}
        role="dialog"
        aria-label="Notifications"
        className="max-h-[400px] w-[380px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-v2-lg border-v2-hairline bg-v2-surface p-5 font-v2-sans text-v2-text shadow-v2-overlay duration-200"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">Notifications</h3>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={() => notificationStore.clearAll()}
              className={cn(SMALL_GHOST, '-mr-2 shrink-0 motion-reduce:transition-none motion-reduce:active:scale-100')}
            >
              Clear All
            </button>
          )}
        </div>

        <AnimatePresence initial={false}>
          {notifications.map((notification, index) => (
            <FoldItem key={notification.id}>
              <motion.div
                initial={{ opacity: 0, y: reduce ? 0 : 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduce ? 0.12 : 0.2,
                  ease: [0.2, 0.7, 0.3, 1],
                  delay: Math.min(index, 5) * 0.04
                }}
                className="group flex items-start gap-3 pt-4"
              >
                <span
                  aria-hidden="true"
                  className={cn('mt-[7px] size-2 shrink-0 rounded-full', !notification.read && 'bg-v2-accent')}
                />
                {isAppPath(notification.href) ? (
                  <button
                    type="button"
                    onClick={() => {
                      notificationStore.markAsRead(notification.id)
                      setOpen(false)
                      navigate(notification.href!)
                    }}
                    className={cn(ROW, 'rounded-v2-sm outline-none focus-visible:ring-2 focus-visible:ring-v2-focus')}
                  >
                    {rowContent(notification)}
                  </button>
                ) : (
                  // An older entry with no link has nowhere to go, so it is plain text, not a button that does nothing.
                  <div className={ROW}>{rowContent(notification)}</div>
                )}
                <button
                  type="button"
                  aria-label={`Dismiss ${notification.title}`}
                  className="flex size-6 shrink-0 items-center justify-center rounded-full text-v2-text-muted outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-v2-focus group-focus-within:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  onClick={() => notificationStore.dismiss(notification.id)}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </motion.div>
            </FoldItem>
          ))}
        </AnimatePresence>
        <Fold open={notifications.length === 0}>
          <p className="pt-4 text-[13px] leading-[18px] text-v2-text-muted">No Notifications</p>
        </Fold>
      </PopoverContent>
      <FocusScrim open={open} around={bellTrigger} />
    </Popover>
  )
}

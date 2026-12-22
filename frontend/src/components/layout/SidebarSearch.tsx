/**
 * The sidebar's search, for the dashboard and Mortar AI's rail: the button, the `/` key,
 * and Find A Booking, which opens the picked case.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { FindBooking } from './FindBooking'

/** `keyOnly` draws no button: below `lg` it keeps `/` working while the drawer, and the button in it, is closed. */
export function SidebarSearch({ onNavigate, keyOnly }: { onNavigate?: () => void; keyOnly?: boolean }) {
  const navigate = useNavigate()
  const [finding, setFinding] = useState(false)
  /** What had focus when search opened. In a collapsed rail that is never the button. */
  const opener = useRef<HTMLElement | null>(null)

  // `/` opens search from anywhere but a text field, an open dialog or a menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      if (
        (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) ||
        // The dashboard's closed drawer stays in the page, inert.
        [...document.querySelectorAll('[role="dialog"], [role="menu"]')].some((open) => !open.closest('[inert]'))
      )
        return
      e.preventDefault()
      opener.current = document.activeElement as HTMLElement
      setFinding(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      {!keyOnly && (
        <button
          type="button"
          data-tour="header-search"
          onClick={(e) => {
            opener.current = e.currentTarget
            setFinding(true)
          }}
          aria-label="Search bookings"
          aria-keyshortcuts="/"
          className="flex h-9 w-full items-center gap-2 rounded-v2-sm bg-v2-hover px-3 text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-surface-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus"
        >
          <Search aria-hidden="true" className="size-3.5 text-v2-text-muted" />
          <span className="flex-1 text-[13px] leading-[18px] text-v2-text-muted">Search</span>
          <span
            aria-hidden="true"
            // The drawer is closed when the key is pressed, so it has no key to show.
            className="rounded-v2-xs bg-v2-surface px-1.5 max-lg:hidden py-0.5 font-v2-mono text-[12px] leading-4 text-v2-text-muted"
          >
            /
          </span>
        </button>
      )}
      <FindBooking
        open={finding}
        onOpenChange={setFinding}
        title="Find A Booking"
        returnFocusTo={() => opener.current}
        onPick={(id) => {
          onNavigate?.()
          navigate(`/bookings/${encodeURIComponent(id)}`)
        }}
      />
    </>
  )
}

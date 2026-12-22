/**
 * Find A Booking: a dialog that searches the bookings the signed-in person may
 * open, by unit, booking ID or buyer, and hands the pick back to its caller.
 *
 * The sidebar search opens it to go to a case, and the Add menu opens it to
 * ask which booking a pasted message belongs to.
 */

import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useSnapshot } from '@/lib/data'
import { searchBookings } from './searchBookings'

export function FindBooking({
  open,
  onOpenChange,
  title,
  onPick,
  returnFocusTo
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  onPick: (bookingId: string) => void
  /** Where focus goes when the dialog closes without a pick: the control that opened it. */
  returnFocusTo: () => HTMLElement | null
}) {
  const { snapshot } = useSnapshot()
  const [query, setQuery] = useState('')
  const matches = useMemo(() => searchBookings(snapshot?.bookings ?? [], query), [query, snapshot])

  const change = (next: boolean) => {
    if (!next) setQuery('')
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        // Above Mortar AI's drawer (z-[71]), so below `lg` it dims too.
        overlayClassName="z-[72]"
        className="z-[73] max-w-[480px] grid-cols-[minmax(0,1fr)] gap-3 rounded-v2-lg border-v2-hairline bg-v2-surface p-4 font-v2-sans text-v2-text shadow-v2-overlay [&>button]:right-2.5 [&>button]:top-2.5"
        onCloseAutoFocus={(e) => {
          const target = returnFocusTo()
          if (!target) return
          e.preventDefault()
          target.focus()
        }}
      >
        <DialogTitle className="text-[17px] font-medium leading-6 tracking-[-0.01em]">{title}</DialogTitle>
        <DialogDescription className="sr-only">Search by unit, booking ID or buyer.</DialogDescription>
        <label className="flex h-9 items-center gap-2 rounded-v2-sm bg-v2-hover px-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-v2-focus has-[input:focus-visible]:outline-solid">
          <Search aria-hidden="true" className="size-3.5 text-v2-text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && query.trim() && matches[0]) {
                e.preventDefault()
                change(false)
                onPick(matches[0].id)
              }
            }}
            placeholder="Unit, booking ID or buyer"
            aria-label="Unit, booking ID or buyer"
            className="w-full bg-transparent text-[13px] leading-[18px] text-v2-text outline-none placeholder:text-v2-text-muted"
          />
        </label>
        {matches.length === 0 ? (
          <p className="px-1 py-2 text-[13px] text-v2-text-muted">No Booking Matches</p>
        ) : (
          <ul className="flex flex-col" aria-label="Bookings">
            {matches.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => {
                    change(false)
                    onPick(b.id)
                  }}
                  className="flex h-10 w-full items-center gap-3 rounded-v2-sm px-3 text-left outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:bg-v2-hover"
                >
                  <span className="w-20 shrink-0 font-v2-mono text-[13px] font-medium">{b.unit}</span>
                  <span className="min-w-0 grow truncate text-[14px] font-medium tracking-[-0.005em]">
                    {b.buyer.name}
                  </span>
                  <span className="shrink-0 font-v2-mono text-[12px] text-v2-text-muted">{b.id}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}

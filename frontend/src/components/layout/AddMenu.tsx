/**
 * The Add menu: everything coming in enters here (the Add Menu contract in
 * `.claude/specs/finals-track-a.md`).
 *
 * Entries: Paste A Message, Upload Document, New Booking and Import A Sheet. An
 * entry the persona may not use is absent, not disabled. With a `bookingId`,
 * Paste A Message opens that booking's message form; without one it first asks
 * which booking. `onRecord` adds Record An Update, on a case that still takes
 * updates. Upload Document opens the Upload Document page, which matches
 * the file to its booking itself.
 */

import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { ClipboardPaste, FilePlus, FileSpreadsheet, SquarePen, Upload } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { pagesForPersona, type Persona } from '@/lib/persona'
import { FindBooking } from './FindBooking'
import { FocusScrim } from './FocusScrim'

type Entry = { label: string; icon: LucideIcon; run: () => void }

/** The case page opens its message form for `?add=message`. */
export function messageFormPath(bookingId: string) {
  return `/bookings/${encodeURIComponent(bookingId)}?add=message`
}

export function AddMenu({
  persona,
  bookingId,
  onRecord,
  children,
  align = 'start'
}: {
  persona: Persona
  bookingId?: string
  onRecord?: () => void
  /** The trigger button. */
  children: ReactNode
  align?: 'start' | 'end'
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const trigger = useRef<HTMLSpanElement>(null)
  const findTrigger = useCallback(() => trigger.current?.querySelector('button'), [])
  // The pages this persona reaches from here, from the same map the guard reads.
  const pages = pagesForPersona(persona, 'add').map((page) => page.to)

  const entries: Entry[] = [
    {
      label: 'Paste A Message',
      icon: ClipboardPaste,
      run: () => (bookingId ? navigate(messageFormPath(bookingId)) : setAsking(true))
    }
  ]
  if (onRecord) entries.push({ label: 'Record An Update', icon: SquarePen, run: onRecord })
  if (pages.includes('/documents/upload')) {
    entries.push({ label: 'Upload Document', icon: Upload, run: () => navigate('/documents/upload') })
  }
  if (pages.includes('/import')) {
    entries.push(
      { label: 'New Booking', icon: FilePlus, run: () => navigate('/import?tab=type') },
      { label: 'Import A Sheet', icon: FileSpreadsheet, run: () => navigate('/import') }
    )
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <span ref={trigger} className="contents">
          <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        </span>
        <DropdownMenuContent
          align={align}
          sideOffset={8}
          aria-label="Add"
          className="w-[280px] rounded-v2-lg border-v2-hairline bg-v2-surface p-2 font-v2-sans text-v2-text shadow-v2-overlay [--menu-from:0.96]"
        >
          {entries.map(({ label, icon: Icon, run }) => (
            <DropdownMenuItem
              key={label}
              onSelect={run}
              className="flex h-10 gap-3 rounded-v2-sm px-3 py-2 text-[14px] font-medium leading-5 tracking-[-0.005em] text-v2-text focus:bg-v2-hover focus:text-v2-text"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <FocusScrim open={open} around={findTrigger} />
      <FindBooking
        open={asking}
        onOpenChange={setAsking}
        title="Which Booking Is The Message About?"
        returnFocusTo={() => trigger.current?.querySelector('button') ?? null}
        onPick={(id) => navigate(messageFormPath(id))}
      />
    </>
  )
}

/**
 * The Add menu: everything coming in enters here (the Add Menu contract in
 * `.claude/specs/finals-track-a.md`).
 *
 * Entries: Paste A Message, Upload Document, New Booking and Import A Sheet. An
 * entry the persona may not use is absent, not disabled. With a `bookingId`,
 * Paste A Message opens that booking's message form; without one it first asks
 * which booking. Upload Document opens the Upload Document page, which matches
 * the file to its booking itself.
 */

import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { ClipboardPaste, FilePlus, FileSpreadsheet, Upload } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { canPersonaOpen, type Persona } from '@/lib/persona'
import { FindBooking } from './FindBooking'
import { FocusScrim } from './FocusScrim'

type Entry = { label: string; icon: LucideIcon; run: () => void }

/** The case page opens its message form for `?add=message`. */
export function caseFormPath(bookingId: string, form: 'message' | 'record') {
  return `/bookings/${encodeURIComponent(bookingId)}?add=${form}`
}

export function AddMenu({
  persona,
  bookingId,
  children,
  align = 'start'
}: {
  persona: Persona
  bookingId?: string
  /** The trigger button. */
  children: ReactNode
  align?: 'start' | 'end'
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)

  const entries: Entry[] = [
    {
      label: 'Paste A Message',
      icon: ClipboardPaste,
      run: () => (bookingId ? navigate(caseFormPath(bookingId, 'message')) : setAsking(true))
    }
  ]
  if (canPersonaOpen(persona, '/documents/upload')) {
    entries.push({ label: 'Upload Document', icon: Upload, run: () => navigate('/documents/upload') })
  }
  if (canPersonaOpen(persona, '/import')) {
    entries.push(
      { label: 'New Booking', icon: FilePlus, run: () => navigate('/import?tab=type') },
      { label: 'Import A Sheet', icon: FileSpreadsheet, run: () => navigate('/import') }
    )
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent
          align={align}
          sideOffset={8}
          aria-label="Add"
          className="w-[280px] rounded-v2-lg border-v2-hairline bg-v2-surface p-2 font-v2-sans text-v2-text shadow-v2-overlay duration-200"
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
      <FocusScrim open={open} />
      <FindBooking
        open={asking}
        onOpenChange={setAsking}
        title="Which Booking Is The Message About?"
        onPick={(id) => navigate(caseFormPath(id, 'message'))}
      />
    </>
  )
}

import { useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { compareNearby, comparisonDraft, type Booking, type FollowUpLanguage } from '@mortar/core'
import { formatDate, formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { notify } from '@/components/ui/toastConfig'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useProjectSettings } from '@/lib/projectSettings'
import { MessageLanguage } from './MessageLanguage'

const sqft = new Intl.NumberFormat('en-MY')
const monthOf = (readyOn: string) => formatDate(`${readyOn}-01`).replace(/^\d+ /, '')

// On a phone each project is two lines, its name and price above the rest, so no figure sits off the screen.
const ROW = 'max-sm:flex max-sm:h-auto max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-2 max-sm:px-3 max-sm:py-2.5'
const CELL = 'px-3 tabular-nums max-sm:p-0'
const DETAIL = 'max-sm:text-[12px] max-sm:leading-4 max-sm:text-v2-text-secondary'

/** Says where the figures come from, on hover, keyboard focus and tap. */
function SimulatedNote() {
  const [open, setOpen] = useState(false)
  return (
    <p className="flex items-center gap-1 text-[12px] leading-4 text-v2-text-muted">
      Simulated projects
      <TooltipProvider>
        <Tooltip open={open} onOpenChange={setOpen}>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Where This Data Comes From"
              // A press closes a tooltip by default, so a tap would never show it.
              onPointerDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.preventDefault()
                setOpen(true)
              }}
            >
              <Info aria-hidden="true" className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Made-up projects for this demo. With permission, this could use the housing ministry’s public project
            records.
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </p>
  )
}

/** The booking's project beside the ones nearby, and a message about it for staff to copy. Mortar sends nothing. */
export function CompareNearbyDialog({
  booking,
  open,
  onOpenChange
}: {
  booking: Booking
  /** Set both to open it from somewhere else as well; alone, its own button opens it. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const { settings, loading, error } = useProjectSettings()
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const content = useRef<HTMLDivElement>(null)
  // Without this project's own settings no size is known, and the comparison falls back to price.
  const known = loading || error ? null : settings
  const { rows, sentence } = compareNearby(booking, known)
  const message = comparisonDraft(booking, known, language)

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      notify.success('Message copied.', { href: `/bookings/${booking.id}` })
    } catch {
      notify.error('Could not copy the message. Try again.')
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setLanguage('en')
        onOpenChange?.(next)
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="secondary" size="sm" data-tour="case-compare">
          Compare Nearby Projects
        </Button>
      </DialogTrigger>
      <DialogContent
        ref={content}
        data-tour="compare-nearby"
        className="max-w-[720px] grid-cols-1 gap-4 outline-none"
        // Focus the dialog, not its first control: that is the info icon, whose tooltip would open by itself.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          content.current?.focus()
        }}
      >
        <DialogHeader className="pr-10 text-left">
          <DialogTitle>Compare Nearby Projects</DialogTitle>
          <DialogDescription className="v2-lead text-v2-text">{sentence}</DialogDescription>
        </DialogHeader>
        <div className="min-w-0">
          <Table aria-label="Nearby Projects" className="max-sm:block">
            <TableHeader className="max-sm:sr-only">
              <TableRow>
                {['Project', 'Distance', 'Price', 'Per Sq Ft', 'Ready', 'Furniture'].map((head) => (
                  <TableHead key={head} scope="col" className="px-3">
                    {head}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody className="max-sm:block">
              {rows.map((row) => {
                const own = row.distanceKm === null
                return (
                  <TableRow key={row.name} data-state={own ? 'selected' : undefined} className={ROW}>
                    <TableCell className={`${CELL} font-medium max-sm:basis-1/2 max-sm:grow`}>{row.name}</TableCell>
                    <TableCell className={`${CELL} ${DETAIL} max-sm:order-1`}>
                      {own ? 'Here' : `${row.distanceKm} km`}
                    </TableCell>
                    <TableCell className={`${CELL} max-sm:basis-2/5 max-sm:text-right`}>
                      {formatRm(row.priceRm)}
                      {row.builtUpSqft !== null && (
                        <span className="block text-[12px] leading-4 text-v2-text-muted">
                          {own && 'About '}
                          {sqft.format(row.builtUpSqft)} sq ft
                        </span>
                      )}
                    </TableCell>

                    <TableCell className={`${CELL} ${DETAIL} max-sm:order-2`}>
                      {formatRm(row.perSqftRm)}
                      {row.perSqftRm !== null && <span className="sm:hidden"> / sq ft</span>}
                    </TableCell>
                    <TableCell className={`${CELL} ${DETAIL} max-sm:order-3`}>{monthOf(row.readyOn)}</TableCell>
                    <TableCell className={`${CELL} ${DETAIL} max-sm:order-4`}>
                      <span className="max-sm:hidden">{row.furnished ? 'Yes' : 'No'}</span>
                      <span className="sm:hidden">{row.furnished ? 'Furniture' : 'No Furniture'}</span>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <SimulatedNote />
        </div>
        <div className="space-y-3 rounded-v2-md bg-v2-surface-muted p-3">
          <p className="px-1 text-[12px] leading-4 text-v2-text-muted">Example message</p>
          <MessageLanguage value={language} onChange={setLanguage} />
          <p aria-label="Message" lang={language} className="px-1 text-[13px] leading-[18px] text-v2-text-secondary">
            {message}
          </p>
        </div>
        <Button type="button" variant="accent" className="justify-self-end" onClick={() => void copy()}>
          Copy Message
        </Button>
      </DialogContent>
    </Dialog>
  )
}

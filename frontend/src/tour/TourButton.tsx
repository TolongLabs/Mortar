import { useEffect, useRef, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useTour } from './TourProvider'
import { Button } from '@/components/ui/button'
import { TOUR_TOP_Z_CLASS } from './tourLayer'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'

export function TourButton() {
  const { active, leftAt, ended, start, settle } = useTour()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  // The app has just opened again after a tour, so the keyboard carries on from here.
  useEffect(() => {
    if (!ended || !button.current) return
    button.current.focus({ preventScroll: true })
    settle()
  }, [ended, settle])
  if (active) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          ref={button}
          type="button"
          variant="raised"
          size="icon"
          aria-label="Take A Guided Tour"
          data-tour-button=""
          // Above every overlay, menu, panel and toast (react-hot-toast sits at 9999), pinned to the window's corner.
          // An open Radix modal sets pointer-events: none on <body>; this keeps the button clickable over it.
          className={`pointer-events-auto fixed right-4 bottom-4 ${TOUR_TOP_Z_CLASS} rounded-v2-md lg:right-8 lg:bottom-8`}
        >
          <CircleHelp aria-hidden="true" className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-overlay">
        <DialogHeader>
          <DialogTitle>Take A Guided Tour?</DialogTitle>
          <DialogDescription className="text-v2-text-secondary">
            Follow one booking from the first doubt to the signed contract, across all four desks. It takes about 6
            minutes. It runs on a practice copy that resets itself, so your own work stays as it is.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {leftAt === null ? (
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Not Now
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={() => start(leftAt)}>
              Carry On
            </Button>
          )}
          <Button type="button" onClick={() => start()}>
            {leftAt === null ? 'Start Tour' : 'Start Again'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

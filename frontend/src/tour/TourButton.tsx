import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useTour } from './TourProvider'
import { PERSONAS, usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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
  const { active, start } = useTour()
  const { persona } = usePersona()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(persona)
  if (active) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="raised"
          size="icon"
          aria-label="Take A Guided Tour"
          data-tour-button=""
          onClick={() => setSelected(persona)}
          // Above every overlay, menu, panel and toast (react-hot-toast sits at 9999), pinned to the window's corner.
          // An open Radix modal sets pointer-events: none on <body>; this keeps the button clickable over it.
          className="pointer-events-auto fixed right-4 bottom-4 z-[10000] rounded-v2-md lg:right-8 lg:bottom-8"
        >
          <CircleHelp aria-hidden="true" className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-overlay">
        <DialogHeader>
          <DialogTitle>Take A Guided Tour?</DialogTitle>
          <DialogDescription className="text-v2-text-secondary">
            A short walk through the pages. Your profile is restored when it ends, and you can leave with Escape.
          </DialogDescription>
        </DialogHeader>
        <label className="text-sm font-medium" htmlFor="tour-persona">
          Choose A Persona
        </label>
        <Select value={selected} onValueChange={(value) => setSelected(value as typeof persona)}>
          <SelectTrigger id="tour-persona" aria-label="Tour Persona">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERSONAS.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(false)}>
            Not Now
          </Button>
          <Button
            type="button"
            onClick={() => {
              start(selected)
              setOpen(false)
            }}
          >
            Start Tour
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

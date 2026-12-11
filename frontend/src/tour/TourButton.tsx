import { useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useTour } from './TourProvider'
import { PERSONAS, usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { SMALL_SECONDARY } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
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
          variant={null}
          size="icon"
          aria-label="Take A Guided Tour"
          data-tour-button=""
          onClick={() => setSelected(persona)}
          // Above every overlay, menu, panel and toast (react-hot-toast sits at 9999), pinned to the window's corner.
          className={cn(
            SMALL_SECONDARY,
            'fixed right-4 bottom-4 z-[10000] size-9 rounded-v2-md px-0 shadow-v2-raised lg:right-8 lg:bottom-8'
          )}
        >
          <CircleHelp aria-hidden="true" className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-overlay">
        <DialogHeader>
          <DialogTitle>Take A Guided Tour?</DialogTitle>
          <DialogDescription className="text-v2-text-secondary">
            A short walk through the pages. Nothing is changed, and you can leave any time with Escape.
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
          <Button type="button" variant={null} size={null} className={SMALL_SECONDARY} onClick={() => setOpen(false)}>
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

import { useEffect, useRef, useState } from 'react'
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
  const trigger = useRef<HTMLButtonElement>(null)
  const [corner, setCorner] = useState<{ left: number; top: number }>()

  useEffect(() => {
    const shell = trigger.current?.parentElement?.querySelector('[data-content-shell]')
    if (!shell) return

    let island: Element | null = null
    const place = () => {
      const selection = shell.querySelector('[aria-label="Clear Selection"]')?.closest('[role="region"]') ?? null
      if (selection !== island) {
        if (island) sizes?.unobserve(island)
        if (selection) sizes?.observe(selection)
        island = selection
      }
      const bounds = shell.getBoundingClientRect()
      const left = bounds.right - 16
      const top = Math.min(bounds.bottom, island?.getBoundingClientRect().top ?? bounds.bottom) - 16
      setCorner((current) => (current?.left === left && current.top === top ? current : { left, top }))
    }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    const mutations = new MutationObserver(place)
    sizes?.observe(shell)
    mutations.observe(shell, { childList: true, subtree: true })
    window.addEventListener('resize', place)
    place()
    return () => {
      sizes?.disconnect()
      mutations.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [active])

  if (active) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant={null}
          size="icon"
          aria-label="Take A Guided Tour"
          data-tour-button=""
          onClick={() => setSelected(persona)}
          style={corner}
          className={cn(
            SMALL_SECONDARY,
            'fixed z-40 size-9 rounded-v2-md px-0 shadow-v2-raised',
            corner ? '-translate-x-full -translate-y-full' : 'right-4 bottom-4 lg:right-8 lg:bottom-8'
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

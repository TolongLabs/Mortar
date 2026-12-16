import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button } from './button'

export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="rounded-v2-md border border-v2-hairline bg-v2-surface p-4 text-v2-text">
      <Button
        variant="ghost"
        className="h-auto w-full justify-start whitespace-normal text-left"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        {title}
      </Button>
      {open && (
        <div id={id} className="mt-4">
          {children}
        </div>
      )}
    </div>
  )
}

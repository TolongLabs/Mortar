/** Copies a plain message asking the buyer for the missing papers (no IC or account numbers). */
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { missingMessage, type Booking, type DocumentKind } from '@mortar/core'
import { Button } from '@/components/ui/button'

export function CopyMissing({ booking, missing }: { booking: Booking; missing: DocumentKind[] }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-10"
        onClick={() => {
          // `navigator.clipboard` is undefined outside HTTPS, so `writeText` would throw before any `.catch`.
          if (!navigator.clipboard) return setState('failed')
          navigator.clipboard
            .writeText(missingMessage(booking, missing))
            .then(() => setState('copied'))
            .catch(() => setState('failed'))
        }}
      >
        <Copy aria-hidden="true" /> {state === 'copied' ? 'Copied' : `Copy Message To Ask ${booking.buyer.name}`}
      </Button>
      {state === 'failed' && (
        <p className="text-[13px] text-v2-danger-fg">Could Not Copy. Select The Text And Copy It.</p>
      )}
    </div>
  )
}

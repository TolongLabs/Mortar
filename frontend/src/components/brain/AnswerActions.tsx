/** Copy and Try Again under an answer, with the line that says how far to trust it. */
import { useEffect, useState } from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toastConfig'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/** How long the tick stands in for the copy icon. */
const COPIED_MS = 2000

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
          className="size-[30px] rounded-v2-sm text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function AnswerActions({
  text,
  onCopied,
  onRetry,
  notes
}: {
  /** What Copy takes; empty leaves no Copy button. */
  text: string
  /** True when the words are taken, false once the tick has gone. */
  onCopied: (copied: boolean) => void
  /** Given for the last answer only. */
  onRetry?: () => void
  notes: string[]
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => {
      setCopied(false)
      onCopied(false)
    }, COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied, onCopied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      onCopied(true)
    } catch {
      // Refused, or a browser with no clipboard to write to.
      notify.error('Could Not Copy. Select The Text Instead.')
    }
  }

  if (!text && !onRetry && !notes.length) return null
  return (
    <TooltipProvider>
      <div className="flex flex-wrap items-center">
        {/* Pulled out by the button's own padding, so the icon lines up with the words. */}
        {(text || onRetry) && (
          <div className="-ml-[7px] mr-2 flex">
            {text && (
              <IconButton label={copied ? 'Copied' : 'Copy'} onClick={() => void copy()}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              </IconButton>
            )}
            {onRetry && (
              <IconButton label="Try Again" onClick={onRetry}>
                <RefreshCw aria-hidden="true" />
              </IconButton>
            )}
          </div>
        )}
        {notes.map((note, i) => (
          <span key={note} className="text-[12px] leading-4 text-v2-text-secondary">
            {i > 0 && (
              <span aria-hidden="true" className="px-1.5">
                ·
              </span>
            )}
            <span>{note}</span>
          </span>
        ))}
      </div>
    </TooltipProvider>
  )
}

import { useEffect, useState } from 'react'
import { Copy, MessageCircle, Sparkles } from 'lucide-react'
import { copyMessageText } from '@/components/case-v2/CopyMessageDialog'
import { Placeholder } from '@/components/overview/Overview'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fetchSay } from '@/lib/api'

/**
 * The message to send, behind a button. Mortar AI words it in the background from the moment the page is drawn, so it is
 * usually ready when the panel opens; until then the panel waits, and never shows one wording and then another.
 */
export function WhatToSay({
  bookingId,
  rule,
  ask,
  sendHref,
  lead
}: {
  bookingId: string
  rule: string
  ask: boolean
  /** The server's WhatsApp link, which always carries the rule's wording. */
  sendHref: string | null
  /** The only button of the card, so it is the ink one. */
  lead: boolean
}) {
  const [said, setSaid] = useState<{ say: string; source: 'ai' | 'rules' | 'page' } | null>(
    ask ? null : { say: rule, source: 'page' }
  )
  useEffect(() => {
    if (!ask) return
    let live = true
    fetchSay(bookingId)
      .then(({ say, source }) => live && setSaid(say ? { say, source } : { say: rule, source: 'page' }))
      .catch(() => live && setSaid({ say: rule, source: 'page' }))
    return () => {
      live = false
    }
  }, [ask, bookingId, rule])
  // Only the server's own rule line is sure to be what its WhatsApp link opens with.
  const send = said?.source === 'rules' ? sendHref : null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant={lead ? 'primary' : 'ghost'}>
          <Sparkles aria-hidden="true" />
          What To Say
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        role="dialog"
        aria-label="What To Say"
        aria-busy={!said}
        className="grid w-100 max-w-[calc(100vw-2rem)] gap-4 rounded-v2-lg border-0 bg-v2-surface p-5 font-v2-sans text-v2-text shadow-v2-overlay"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[17px] leading-6 font-medium tracking-[-0.01em]">What To Say</h3>
          {said?.source === 'ai' && (
            <span className="flex items-center gap-1.5 text-[12px] leading-4 font-medium text-v2-link">
              <Sparkles aria-hidden="true" className="size-3.5" />
              Mortar AI wrote this
            </span>
          )}
        </div>
        {said ? (
          <q className="text-[15px] leading-[22px] [overflow-wrap:anywhere] [quotes:none]">{said.say}</q>
        ) : (
          <div role="status" className="space-y-2.5 py-1">
            <span className="sr-only">Writing the message.</span>
            <Placeholder className="h-3 w-full" />
            <Placeholder className="h-3 w-11/12" />
            <Placeholder className="h-3 w-1/2" />
          </div>
        )}
        <div className="flex gap-2">
          {send && (
            <Button asChild size="sm">
              <a href={send} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                Send On WhatsApp
              </a>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant={send ? 'secondary' : 'primary'}
            disabled={!said}
            onClick={() => said && void copyMessageText(said.say, bookingId)}
          >
            <Copy aria-hidden="true" />
            Copy
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

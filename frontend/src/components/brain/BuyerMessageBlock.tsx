/** Finished message to a buyer, ready to copy after refreshing current records. */
import { useEffect, useRef, useState } from 'react'
import { summarizeCases, usualPapers, type FollowUpLanguage } from '@mortar/core'
import { copyMessageText, papersMessageDrafts } from '@/components/case-v2/CopyMessageDialog'
import { MessageLanguage } from '@/components/case-v2/MessageLanguage'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toastConfig'
import type { BuyerMessageBlock as BuyerMessageBlockData } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { BlockFrame } from './DrawingBlock'

export function BuyerMessageBlock({ block }: { block: BuyerMessageBlockData }) {
  const { refreshAndGet } = useSnapshot()
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [drafts, setDrafts] = useState<{ en: string; ms: string }>({ en: block.en, ms: block.ms })
  const [allIn, setAllIn] = useState(false)
  const [copying, setCopying] = useState(false)
  const doneRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (allIn) doneRef.current?.focus()
  }, [allIn])

  /** The message for the papers missing now, read again from the records. `null` when there is none to copy. */
  async function readAgain(): Promise<string | null> {
    const fresh = await refreshAndGet()
    const booking = fresh?.bookings.find((b) => b.id === block.bookingId)
    const summary =
      fresh && booking && summarizeCases(fresh, fresh.meta.referenceDate).find((c) => c.bookingId === booking.id)
    if (!fresh || !booking || !summary) {
      notify.error('Could not check the booking. Try again.')
      return null
    }
    const events = fresh.events.filter((e) => e.bookingId === booking.id)
    const needed = usualPapers(booking, summary, events)
      .filter((p) => p.state === 'needed')
      .map((p) => p.document)
    const next = papersMessageDrafts(booking, needed)
    if (!next) {
      setAllIn(true)
      return null
    }
    setDrafts({ en: next.en, ms: next.ms })
    return next[language]
  }

  async function handleCopy() {
    if (copying) return
    setCopying(true)
    await copyMessageText(readAgain(), block.bookingId)
    setCopying(false)
  }

  return (
    <BlockFrame kind="buyer_message" label="Message To Buyer">
      {allIn ? (
        <p
          ref={doneRef}
          tabIndex={-1}
          className="rounded-v2-xs text-[14px] font-medium leading-5 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          All Papers Are In
        </p>
      ) : (
        <>
          <MessageLanguage value={language} onChange={setLanguage} />
          <p lang={language} className="v2-body whitespace-pre-wrap text-v2-text [overflow-wrap:anywhere]">
            {drafts[language]}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              aria-label="Copy Message To Buyer"
              aria-disabled={copying}
              onClick={() => void handleCopy()}
            >
              Copy
            </Button>
          </div>
        </>
      )}
    </BlockFrame>
  )
}

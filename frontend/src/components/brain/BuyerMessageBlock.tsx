/** Finished message to a buyer, ready to copy after refreshing current records. */
import { useEffect, useRef, useState } from 'react'
import { summarizeCases, usualPapers, type FollowUpLanguage } from '@mortar/core'
import { copyMessageText, papersMessageDrafts } from '@/components/case-v2/CopyMessageDialog'
import { MessageLanguage } from '@/components/case-v2/MessageLanguage'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toastConfig'
import type { BuyerMessageBlock as BuyerMessageBlockData } from '@/lib/api'
import { useSnapshot } from '@/lib/data'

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

  async function handleCopy() {
    setCopying(true)
    try {
      const fresh = await refreshAndGet()
      if (!fresh) {
        notify.error('Could not check the booking. Try again.')
        return
      }
      const booking = fresh.bookings.find((b) => b.id === block.bookingId)
      const summary = booking
        ? summarizeCases(
            {
              bookings: fresh.bookings,
              applications: fresh.applications,
              events: fresh.events,
              tasks: fresh.tasks
            },
            fresh.meta.referenceDate
          ).find((c) => c.bookingId === booking.id)
        : undefined
      if (!booking || !summary) {
        notify.error('Could not check the booking. Try again.')
        return
      }
      const needed = usualPapers(
        booking,
        summary,
        fresh.events.filter((e) => e.bookingId === booking.id)
      )
        .filter((p) => p.state === 'needed')
        .map((p) => p.document)
      const next = papersMessageDrafts(booking, needed)
      if (!next) {
        setAllIn(true)
        return
      }
      setDrafts({ en: next.en, ms: next.ms })
      await copyMessageText(next[language], booking.id)
    } finally {
      setCopying(false)
    }
  }

  return (
    <div
      data-block="buyer_message"
      role="region"
      aria-label="Message To Buyer"
      className="flex flex-col gap-3 rounded-v2-lg border border-v2-hairline bg-v2-surface px-5 py-[18px] text-v2-text"
    >
      {allIn ? (
        <p ref={doneRef} role="status" tabIndex={-1} className="text-[14px] font-medium leading-5 outline-none">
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
              className="rounded-full"
              disabled={copying}
              onClick={() => void handleCopy()}
            >
              Copy
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

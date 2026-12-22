import { useMemo, useState } from 'react'
import {
  callName,
  followUpDraft,
  followUpRecipient,
  papersRequestDraft,
  type Booking,
  type DocumentKind,
  type FollowUpInput,
  type FollowUpLanguage
} from '@mortar/core'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { notify } from '@/components/ui/toastConfig'
import { MessageLanguage } from './MessageLanguage'
import { returnFocus } from './returnFocus'

export function papersMessageDrafts(booking: Booking, papers: readonly DocumentKind[]) {
  const english = papersRequestDraft(booking, papers, 'en')
  const malay = papersRequestDraft(booking, papers, 'ms')
  if (!english || !malay) return null
  return {
    en: english.text,
    ms: malay.text,
    recipient: { to: 'buyer' as const, name: callName(booking.buyer.name) || 'the buyer' }
  }
}

/**
 * Copies `text`, which may still be on its way: Safari only lets a page copy inside the tap, so the write starts at
 * once and waits for it. `null` means there is nothing to copy, and says nothing.
 */
export async function copyMessageText(text: string | Promise<string | null>, bookingId: string): Promise<boolean> {
  try {
    if (typeof text === 'string') await navigator.clipboard.writeText(text)
    else if (typeof ClipboardItem === 'undefined') {
      const ready = await text
      if (ready === null) return false
      await navigator.clipboard.writeText(ready)
    } else {
      const blob = text.then((ready) => {
        if (ready === null) throw new Error('nothing to copy')
        return new Blob([ready], { type: 'text/plain' })
      })
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })])
    }
    notify.success('Message copied.', { href: `/bookings/${bookingId}` })
    return true
  } catch {
    if ((await text) !== null) notify.error('Could not copy the message. Try again.')
    return false
  }
}

export function CopyMessageDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...input
}: FollowUpInput & {
  /** The papers to ask the buyer for; without them the dialog drafts the usual follow-up. */
  papers?: DocumentKind[]
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Takes focus when the dialog closes, since the menu item that opened it is gone. */
  returnFocusTo?: () => HTMLElement | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md rounded-v2-lg border-v2-hairline bg-v2-surface text-v2-text"
        onCloseAutoFocus={returnFocus(returnFocusTo)}
      >
        <CopyMessageForm {...input} />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted with the dialog, so each opening starts from a fresh English draft. */
function CopyMessageForm({ booking, summary, applications, papers }: FollowUpInput & { papers?: DocumentKind[] }) {
  const { drafts, recipient } = useMemo(() => {
    const input = { booking, summary, applications }
    if (papers) {
      const built = papersMessageDrafts(booking, papers)
      return built
        ? { drafts: { en: built.en, ms: built.ms }, recipient: built.recipient }
        : { drafts: null, recipient: null }
    }
    const english = followUpDraft(input, 'en')
    const malay = followUpDraft(input, 'ms')
    const to = followUpRecipient(input)
    return english && malay && to
      ? { drafts: { en: english.text, ms: malay.text }, recipient: to }
      : { drafts: null, recipient: null }
  }, [booking, summary, applications, papers])
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [edits, setEdits] = useState<Partial<Record<FollowUpLanguage, string>>>({})
  if (!drafts || !recipient) return null

  const text = edits[language] ?? drafts[language]

  // The server writes the WhatsApp message itself, so an edited one can only be copied.
  const edited = text !== drafts[language]

  async function copy() {
    await copyMessageText(text, booking.id)
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{papers ? 'Ask For All Missing' : 'Copy Message'}</DialogTitle>
        <DialogDescription className="text-v2-text-secondary">
          To the {recipient.to}, {recipient.name}
        </DialogDescription>
      </DialogHeader>
      <MessageLanguage value={language} onChange={setLanguage} />
      <textarea
        aria-label="Message"
        lang={language}
        value={text}
        onChange={(event) => {
          const value = event.target.value
          setEdits((current) => ({ ...current, [language]: value }))
        }}
        rows={papers ? 10 : 5}
        className="v2-body w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 text-v2-text outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)]"
      />
      <DialogFooter className="gap-2 sm:items-center sm:space-x-0">
        {recipient.to === 'buyer' && edited && (
          <span className="text-sm text-v2-text-secondary sm:mr-auto">Copy Your Edited Message</span>
        )}
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            Cancel
          </Button>
        </DialogClose>
        {recipient.to === 'buyer' && !edited && (
          <Button asChild variant="secondary">
            <a
              href={`/api/bookings/${encodeURIComponent(booking.id)}/whatsapp?kind=${papers ? 'papers' : 'followup'}&lang=${language}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open WhatsApp
            </a>
          </Button>
        )}
        <Button
          type="button"
          className="bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
          onClick={() => void copy()}
          disabled={!text.trim()}
        >
          Copy
        </Button>
      </DialogFooter>
    </>
  )
}

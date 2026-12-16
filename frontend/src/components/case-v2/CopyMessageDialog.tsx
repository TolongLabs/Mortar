import { useMemo, useState } from 'react'
import {
  followUpDraft,
  followUpRecipient,
  papersRequestDraft,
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
  const { english, malay, recipient } = useMemo(() => {
    const input = { booking, summary, applications }
    if (papers)
      return {
        english: papersRequestDraft(booking, papers, 'en'),
        malay: papersRequestDraft(booking, papers, 'ms'),
        recipient: { to: 'buyer', name: booking.buyer.name.trim().split(/\s+/)[0] }
      }
    return {
      english: followUpDraft(input, 'en'),
      malay: followUpDraft(input, 'ms'),
      recipient: followUpRecipient(input)
    }
  }, [booking, summary, applications, papers])
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [edits, setEdits] = useState<Partial<Record<FollowUpLanguage, string>>>({})
  if (!english || !malay || !recipient) return null

  const drafts = { en: english.text, ms: malay.text }
  const text = edits[language] ?? drafts[language]

  // Each digit but the last four is a dot in the masked phone. The server accepts 9 to 15 digits.
  const digits = booking.buyer.phone.match(/[\d•]/g)?.length ?? 0
  // The server writes the WhatsApp message itself, so an edited one can only be copied.
  const blocked =
    digits < 9 || digits > 15 ? 'Check The Phone Number' : text !== drafts[language] ? 'Copy Your Edited Message' : null

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify.success('Message copied.')
    } catch {
      notify.error('Could not copy the message. Try again.')
    }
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
        {recipient.to === 'buyer' && blocked && (
          <span className="text-sm text-v2-text-secondary sm:mr-auto">{blocked}</span>
        )}
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            Cancel
          </Button>
        </DialogClose>
        {recipient.to === 'buyer' && !blocked && (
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

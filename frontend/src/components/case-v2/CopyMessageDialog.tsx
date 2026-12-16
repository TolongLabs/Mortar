import { useMemo, useState } from 'react'
import { followUpDraft, followUpRecipient, type FollowUpInput, type FollowUpLanguage } from '@mortar/core'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { notify } from '@/components/ui/toastConfig'
import { MessageLanguage } from './MessageLanguage'

type Props = FollowUpInput & {
  /** One text per language; replaces the stall follow-up draft. */
  drafts?: Record<FollowUpLanguage, string>
  recipient?: { to: 'buyer' | 'banker' | 'solicitor'; name: string }
  triggerLabel?: string
  /** The one main button of the page: the accent fill. */
  primary?: boolean
  /** Carries the Guided Tour anchor `case-copy-message`; off for a second dialog on the same page. */
  tour?: boolean
  /** For the Open WhatsApp link (Task 8). */
  whatsApp?: { bookingId: string; kind: 'papers' | 'followup'; maskedPhone: string }
}

export function CopyMessageDialog({
  booking,
  summary,
  applications,
  drafts: given,
  recipient: givenRecipient,
  triggerLabel = 'Copy Message',
  whatsApp,
  primary = false,
  tour = true
}: Props) {
  const { english, malay, recipient } = useMemo(() => {
    if (given && givenRecipient) return { english: given.en, malay: given.ms, recipient: givenRecipient }
    const input = { booking, summary, applications }
    return {
      english: followUpDraft(input, 'en')?.text,
      malay: followUpDraft(input, 'ms')?.text,
      recipient: followUpRecipient(input)
    }
  }, [booking, summary, applications, given, givenRecipient])
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [edits, setEdits] = useState<Partial<Record<FollowUpLanguage, string>>>({})
  if (!english || !malay || !recipient) return null

  const drafts = { en: english, ms: malay }
  const text = edits[language] ?? drafts[language]

  // The browser sees only a masked phone: each digit but the last four is a dot, so count digits and dots.
  // The server accepts 9 to 15 digits, so the link shows only for the same count.
  const phoneDigits = whatsApp ? (whatsApp.maskedPhone.match(/[\d•]/g)?.length ?? 0) : 0
  const phoneOk = phoneDigits >= 9 && phoneDigits <= 15
  const edited = text !== drafts[language]
  const whatsAppNote =
    whatsApp && recipient.to === 'buyer' ? (
      !phoneOk ? (
        'Check The Phone Number'
      ) : edited ? (
        'Copy Your Edited Message'
      ) : (
        <a
          href={`/api/bookings/${encodeURIComponent(whatsApp.bookingId)}/whatsapp?kind=${whatsApp.kind}&lang=${language}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-v2-link underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
        >
          Open WhatsApp
        </a>
      )
    ) : null

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify.success('Message copied.')
    } catch {
      notify.error('Could not copy the message. Try again.')
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) return
        setLanguage('en')
        setEdits({})
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant={primary ? 'default' : 'ghost'}
          size="sm"
          className={primary ? 'bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover' : undefined}
          data-tour={tour ? 'case-copy-message' : undefined}
        >
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md rounded-v2-lg border-v2-hairline bg-v2-surface text-v2-text">
        <DialogHeader>
          <DialogTitle>{triggerLabel}</DialogTitle>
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
          rows={5}
          className="v2-body w-full rounded-v2-sm border border-v2-strong bg-v2-surface px-3 py-2 text-v2-text outline-none focus-visible:border-v2-focus focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)] motion-safe:transition-colors motion-safe:duration-[var(--motion-fast)]"
        />
        <DialogFooter className="items-center gap-2 sm:space-x-0">
          {whatsAppNote && <span className="text-sm text-v2-text-secondary sm:mr-auto">{whatsAppNote}</span>}
          <DialogClose asChild>
            <Button type="button" variant="secondary">
              Cancel
            </Button>
          </DialogClose>
          <Button
            type="button"
            className="bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
            onClick={() => void copy()}
            disabled={!text.trim()}
          >
            Copy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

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
  DialogTitle
} from '@/components/ui/dialog'
import { notify } from '@/components/ui/toastConfig'
import { MessageLanguage } from './MessageLanguage'

export function CopyMessageDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...input
}: FollowUpInput & {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Takes focus when the dialog closes, since the menu item that opened it is gone. */
  returnFocusTo?: () => HTMLElement | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md rounded-v2-lg border-v2-hairline bg-v2-surface text-v2-text"
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo?.()
          if (!target) return
          event.preventDefault()
          target.focus()
        }}
      >
        <CopyMessageForm {...input} />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted with the dialog, so each opening starts from a fresh English draft. */
function CopyMessageForm({ booking, summary, applications }: FollowUpInput) {
  const { english, malay, recipient } = useMemo(() => {
    const input = { booking, summary, applications }
    return {
      english: followUpDraft(input, 'en'),
      malay: followUpDraft(input, 'ms'),
      recipient: followUpRecipient(input)
    }
  }, [booking, summary, applications])
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [edits, setEdits] = useState<Partial<Record<FollowUpLanguage, string>>>({})
  if (!english || !malay || !recipient) return null

  const drafts = { en: english.text, ms: malay.text }
  const text = edits[language] ?? drafts[language]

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
        <DialogTitle>Copy Message</DialogTitle>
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
      <DialogFooter className="gap-2 sm:space-x-0">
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
    </>
  )
}

import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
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
import { SMALL_GHOST } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'ms', label: 'Bahasa Malaysia' }
] as const

export function CopyMessageDialog(input: FollowUpInput) {
  const english = followUpDraft(input, 'en')
  const malay = followUpDraft(input, 'ms')
  const recipient = followUpRecipient(input)
  const [language, setLanguage] = useState<FollowUpLanguage>('en')
  const [text, setText] = useState('')
  const pillId = useId()
  const reduce = useReducedMotion()
  if (!english || !malay || !recipient) return null

  const drafts = { en: english.text, ms: malay.text }
  const chooseLanguage = (id: FollowUpLanguage) => {
    setLanguage(id)
    setText(drafts[id])
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      notify.success('Message copied.')
    } catch {
      notify.error('Could not copy the message. Try again.')
    }
  }

  return (
    <Dialog onOpenChange={(open) => open && chooseLanguage('en')}>
      <DialogTrigger asChild>
        <button type="button" className={SMALL_GHOST}>
          Copy Message
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md rounded-v2-lg border-v2-hairline bg-v2-surface text-v2-text">
        <DialogHeader>
          <DialogTitle>Copy Message</DialogTitle>
          <DialogDescription className="text-v2-text-secondary">
            To the {recipient.to}, {recipient.name}
          </DialogDescription>
        </DialogHeader>
        <div role="group" aria-label="Message Language" className="flex gap-1 rounded-v2-sm bg-v2-hover p-1">
          {LANGUAGES.map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={language === id}
              onClick={() => {
                if (language !== id) chooseLanguage(id)
              }}
              className={cn(
                'relative flex-1 rounded-v2-xs outline-none hover:bg-transparent focus-visible:ring-2 focus-visible:ring-v2-focus',
                language === id ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text'
              )}
            >
              {language === id && (
                <motion.span
                  aria-hidden="true"
                  layoutId={reduce ? undefined : pillId}
                  initial={reduce ? { opacity: 0 } : false}
                  animate={{ opacity: 1 }}
                  transition={{ duration: reduce ? 0.12 : 0.2 }}
                  className="absolute inset-0 rounded-v2-xs bg-v2-surface shadow-v2-raised"
                />
              )}
              <span className="relative">{label}</span>
            </Button>
          ))}
        </div>
        <textarea
          aria-label="Message"
          lang={language}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={5}
          className="w-full rounded-v2-sm border border-v2-hairline bg-v2-surface px-3 py-2 text-sm text-v2-text outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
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
      </DialogContent>
    </Dialog>
  )
}

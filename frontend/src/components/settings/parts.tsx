/**
 * The one layout every Settings connection card follows: title and status,
 * one line on what it does, set up, actions in one row with Turn Off last,
 * then lists (docs/DESIGN.md, Components).
 */
import { type ReactNode, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { CARD, StatusPill, type V2Tone } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle
} from '@/components/ui/dialog'

export const NOTE = 'text-[13px] leading-[18px] text-v2-text-secondary'
export const ACTIONS = 'flex flex-wrap items-center gap-2'

export function CardShell({
  title,
  status,
  about,
  children
}: {
  title: string
  status?: { tone: V2Tone; word: string }
  about: string
  children: ReactNode
}) {
  return (
    <article className={`${CARD} flex min-w-0 flex-col gap-4 p-6 font-v2-sans text-v2-text`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">{title}</h3>
        {status && <StatusPill tone={status.tone}>{status.word}</StatusPill>}
      </header>
      <p className="v2-body text-v2-text-secondary">{about}</p>
      {children}
    </article>
  )
}

export function Field({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-2">{children}</div>
}

/** Numbered setup steps. A card that opens already connected folds them; saving never folds them mid-setup. */
export function Steps({ folded, children }: { folded: boolean; children: ReactNode }) {
  const [fold] = useState(folded)
  const list = <ol className={`${NOTE} list-decimal space-y-1 pl-5`}>{children}</ol>
  return fold ? <Fold title="Setup Steps">{list}</Fold> : list
}

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group min-w-0">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-v2-xs text-[14px] font-medium leading-5 text-v2-text outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-4 text-v2-text-muted group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-[var(--motion-fast)]"
        />
        {title}
      </summary>
      <div className="mt-3 flex min-w-0 flex-col gap-4">{children}</div>
    </details>
  )
}

/** A titled list under a hairline. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 border-t border-v2-hairline pt-4">
      <h4 className="text-[14px] font-medium leading-5">{title}</h4>
      {children}
    </section>
  )
}

export const ROWS = 'divide-y divide-v2-hairline'
export const ROW = 'flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2'

export function Code({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <pre
      className={`wrap-anywhere whitespace-pre-wrap rounded-v2-md bg-v2-surface-muted p-3 font-v2-mono text-[12px] leading-4 ${className}`}
    >
      <code>{children}</code>
    </pre>
  )
}

export function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [notice, announce] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      announce('Copied')
    } catch {
      announce('Select the text and copy it by hand.')
    }
  }
  return (
    <div className={ACTIONS}>
      <Button variant="secondary" onClick={copy}>
        {label}
      </Button>
      <span aria-live="polite" className={`${NOTE} empty:-ml-2`}>
        {notice}
      </span>
    </div>
  )
}

/** Asks before a change that takes access away. The dialog focuses Cancel first. */
export function ConfirmDialog({
  action,
  children,
  destructive = true,
  onClose,
  onConfirm
}: {
  /** Null keeps the dialog shut. */
  action: string | null
  children: ReactNode
  destructive?: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      open={!!action}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent>
        <DialogTitle>{action}</DialogTitle>
        <DialogDescription>{children}</DialogDescription>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button variant={destructive ? 'destructive' : 'primary'} onClick={onConfirm}>
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

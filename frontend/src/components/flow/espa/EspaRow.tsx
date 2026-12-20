import { useState, type ReactNode } from 'react'
import { Copy, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import type { EspaItemView } from './types'
import { cn } from '@/lib/utils'

const chipClass = 'inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[12px] font-medium leading-4'

export function EspaRow({
  item,
  canEdit,
  canType,
  busy,
  onTick,
  onUntick,
  onValue,
  onAskDelete,
  copied,
  onCopy,
  onEye,
  footer
}: {
  item: EspaItemView
  canEdit: boolean
  canType: boolean
  busy: boolean
  onTick: () => void
  onUntick: () => void
  onValue: (value: string) => Promise<boolean>
  onAskDelete: () => void
  copied: boolean
  onCopy: () => void
  onEye: () => void
  /** The Undo bar, shown inside this row right after a change. */
  footer?: ReactNode
}) {
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const ticked = item.state === 'ticked'
  const hasValue = item.value !== null && item.value.trim() !== ''
  // Witness IC and mobile arrive masked to the last 4, so there is nothing true to copy.
  const masked = /[*•]/.test(item.value ?? '')
  const showDelete = canType && item.requestable && item.state !== 'requested'

  return (
    <li
      data-state={item.state}
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-3.5 py-3 text-[14px]',
        !ticked && 'bg-v2-warning-bg'
      )}
    >
      <Checkbox
        aria-label={`${item.label} Ticked`}
        checked={ticked}
        disabled={!canEdit || busy || (!ticked && !hasValue)}
        onCheckedChange={() => (ticked ? onUntick() : onTick())}
        className="mt-0.5"
      />
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] text-v2-text-secondary">{item.label}</p>
        <p className="min-w-0 wrap-anywhere font-v2-mono text-[13px] text-v2-text">
          {hasValue ? item.value : <span className="font-v2-sans text-v2-text-muted">Not Found Yet</span>}
        </p>
        <p className="flex min-w-0 items-center gap-1.5">
          {item.state === 'requested' ? (
            <span className={cn(chipClass, 'bg-v2-warning-bg text-v2-warning-fg')}>New Document Requested</span>
          ) : ticked ? (
            <>
              <span
                className={cn(
                  chipClass,
                  'shrink-0 whitespace-nowrap',
                  item.by === 'mortar'
                    ? 'bg-v2-tint-lavender text-v2-text'
                    : 'bg-v2-surface-muted text-v2-text-secondary'
                )}
              >
                {item.by === 'mortar' ? 'Ticked By Mortar' : item.documentId ? 'Checked By Staff' : 'Hand Entry'}
              </span>
              {item.documentName && (
                <span className="min-w-0 truncate text-[12px] leading-4 text-v2-text-muted">{item.documentName}</span>
              )}
            </>
          ) : (
            <span className={cn(chipClass, 'bg-v2-warning-bg text-v2-warning-fg')}>To Do</span>
          )}
        </p>
        {typing && (
          <form
            className="flex flex-wrap items-center gap-2 pt-1"
            onSubmit={(event) => {
              event.preventDefault()
              if (draft.trim() === '') return
              // Keep the box and the text open until the save works, so a refusal loses nothing.
              void onValue(draft.trim()).then((saved) => {
                if (!saved) return
                setTyping(false)
                setDraft('')
              })
            }}
          >
            <Input
              aria-label={`${item.label} Value`}
              value={draft}
              maxLength={200}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="sm" disabled={busy || draft.trim() === ''}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setTyping(false)}>
              Cancel
            </Button>
          </form>
        )}
        {!ticked && !typing && (canEdit || canType) && (
          <div className="flex flex-wrap gap-2 pt-1">
            {hasValue && canEdit && (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onTick}>
                Check And Tick
              </Button>
            )}
            {canType && (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setTyping(true)}>
                Type It In
              </Button>
            )}
            {showDelete && (
              <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onAskDelete}>
                Delete And Request A New Document
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {hasValue && !masked && (
          <Button type="button" size="sm" variant="secondary" onClick={onCopy}>
            <Copy aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}
          </Button>
        )}
        {item.documentId && (
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Inspect ${item.label}`} onClick={onEye}>
            <Eye aria-hidden="true" />
          </Button>
        )}
      </div>
      {footer && <div className="col-span-full -mx-3.5 -mb-3 mt-1">{footer}</div>}
    </li>
  )
}

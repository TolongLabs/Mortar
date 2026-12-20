import { useState } from 'react'
import { Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import type { EspaItemView } from '@/lib/api'
import { cn } from '@/lib/utils'
import { HAND_ONLY_KEYS } from './keys'

const chipClass = 'inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[12px] font-medium leading-4'

export function EspaRow({
  item,
  canEdit,
  canRequest,
  busy,
  onTick,
  onUntick,
  onValue,
  onAskDelete,
  onEye
}: {
  item: EspaItemView
  canEdit: boolean
  canRequest: boolean
  busy: boolean
  onTick: () => void
  onUntick: () => void
  onValue: (value: string) => void
  onAskDelete: () => void
  onEye: () => void
}) {
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const ticked = item.state === 'ticked'
  const hasValue = item.value !== null && item.value.trim() !== ''
  const showDelete = canRequest && !HAND_ONLY_KEYS.has(item.key) && item.documentId !== null && hasValue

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
        <p className="flex flex-wrap items-center gap-1.5">
          {item.state === 'requested' ? (
            <span className={cn(chipClass, 'bg-v2-warning-bg text-v2-warning-fg')}>New Document Requested</span>
          ) : ticked && item.by === 'mortar' ? (
            <span className={cn(chipClass, 'bg-v2-tint-lavender text-v2-text')}>
              Ticked By Mortar{item.documentName ? ` · ${item.documentName}` : ''}
            </span>
          ) : ticked ? (
            <span className={cn(chipClass, 'bg-v2-surface-muted text-v2-text-secondary')}>Hand Entry</span>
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
              onValue(draft.trim())
              setTyping(false)
              setDraft('')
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
        {!ticked && canEdit && !typing && (
          <div className="flex flex-wrap gap-2 pt-1">
            {hasValue && (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onTick}>
                Check And Tick
              </Button>
            )}
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => setTyping(true)}>
              Type It In
            </Button>
            {showDelete && (
              <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={onAskDelete}>
                Delete And Request A New Document
              </Button>
            )}
          </div>
        )}
      </div>
      {item.documentId ? (
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Inspect ${item.label}`} onClick={onEye}>
          <Eye aria-hidden="true" />
        </Button>
      ) : (
        <span />
      )}
    </li>
  )
}

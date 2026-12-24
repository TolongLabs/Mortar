import { useState } from 'react'
import { usePersona } from '@/lib/persona'
import type { Snapshot } from '@mortar/core'
import { notify } from '@/components/ui/toastConfig'
import { clearUnitLayoutCache } from '@/components/sales-chart/interior/layoutLookup'
import { addDemoData, deleteDemoData } from '@/lib/api'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CardContent } from '@/components/ui/card'
import { CARD } from '@/components/v2/Card'
import { useChatStore } from '@/components/brain/chatStore'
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

const MOTION = 'motion-reduce:transition-none motion-reduce:active:scale-100'

export function DemoDataCard({
  snapshot,
  referenceDate,
  jevAnswers,
  onChange
}: {
  snapshot: Snapshot
  referenceDate: string
  jevAnswers: number | null
  onChange: () => Promise<void>
}) {
  const { persona } = usePersona()
  const chats = useChatStore()
  const canManage = persona === 'manager'
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [includeAdded, setIncludeAdded] = useState(false)
  const [busy, setBusy] = useState(false)
  const hasDemoData = snapshot.meta.seed !== 0

  const run = async (action: 'add' | 'delete') => {
    if (!canManage || busy) return
    setBusy(true)
    try {
      await (action === 'add' ? addDemoData() : deleteDemoData(includeAdded))
      // Adding can bring the floor plans.
      clearUnitLayoutCache()
      // Mortar AI's threads are about the records just removed.
      if (action === 'delete') chats?.clear()
      notify.success(action === 'add' ? 'Demo Data Added.' : 'Demo Data Deleted.', { href: '/settings' })
      setConfirmDelete(false)
      await onChange()
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Could Not Update Demo Data. Try Again.')
    } finally {
      setBusy(false)
    }
  }

  const counts: [string, number | null][] = [
    ['Bookings', snapshot.bookings.length],
    ['Applications', snapshot.applications.length],
    ['Events', snapshot.events.length],
    ['Messages', snapshot.messages.length],
    ['Tasks', snapshot.tasks.length],
    ['Playbooks', snapshot.playbooks.length],
    ['Mortar AI Answers', jevAnswers]
  ]

  return (
    <div className={CARD}>
      <CardContent className="flex min-w-0 flex-col gap-5 p-6">
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <dt className="text-xs leading-4 text-v2-text-secondary">Demo Version</dt>
            <dd className="font-v2-mono text-[13px] leading-[18px]">{hasDemoData ? snapshot.meta.seed : 'None'}</dd>
          </div>
          <div>
            <dt className="text-xs leading-4 text-v2-text-secondary">Reference Date</dt>
            <dd className="font-v2-mono text-[13px] leading-[18px]">{referenceDate}</dd>
          </div>
          {snapshot.meta.demoDatedTo && (
            <div>
              <dt className="text-xs leading-4 text-v2-text-secondary">Demo Data Dated To</dt>
              <dd className="font-v2-mono text-[13px] leading-[18px]">{formatDate(snapshot.meta.demoDatedTo)}</dd>
            </div>
          )}
        </dl>
        <div>
          <h3 className="text-xs leading-4 text-v2-text-secondary">Records</h3>
          <dl className="mt-1 grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-3">
            {counts.map(([label, n]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 border-b border-v2-hairline py-1.5">
                <dt className="text-[13px] text-v2-text-muted">{label}</dt>
                <dd className="text-[13px] tabular-nums">{n === null ? 'Unavailable' : n.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div hidden={!canManage} className="flex flex-wrap gap-2 [&[hidden]]:hidden">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className={MOTION}
            disabled={!canManage || hasDemoData || busy}
            onClick={() => void run('add')}
          >
            Add Demo Data
          </Button>
          <Dialog
            open={confirmDelete}
            onOpenChange={(open) => {
              // Every opening starts with the bookings people added kept.
              if (open) setIncludeAdded(false)
              setConfirmDelete(open)
            }}
          >
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className={MOTION}
                disabled={!canManage || !hasDemoData || busy}
              >
                Delete Demo Data
              </Button>
            </DialogTrigger>
            <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-card motion-reduce:animate-none">
              <DialogHeader>
                <DialogTitle>Delete Demo Data?</DialogTitle>
                <DialogDescription className="text-v2-text-secondary">
                  Every booking added by Add Demo Data is removed with everything on it, and so is every saved Mortar AI
                  thread, for every profile.{' '}
                  {includeAdded
                    ? 'Every booking people added is removed too. This cannot be undone.'
                    : 'Bookings you created yourself are kept.'}
                </DialogDescription>
              </DialogHeader>
              <label className="flex min-h-10 items-center gap-2 text-[13px]">
                <Checkbox
                  checked={includeAdded}
                  disabled={busy}
                  onCheckedChange={(checked) => setIncludeAdded(checked === true)}
                />
                Also Remove Bookings People Added
              </label>
              <DialogFooter className="gap-2">
                <DialogClose asChild>
                  <Button type="button" variant="secondary" size="sm" className={MOTION} autoFocus>
                    Cancel
                  </Button>
                </DialogClose>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className={MOTION}
                  disabled={busy}
                  onClick={() => void run('delete')}
                >
                  {busy ? 'Deleting…' : 'Delete Demo Data'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </CardContent>
    </div>
  )
}

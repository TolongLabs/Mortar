/**
 * The Bring In results: one summary line and one row per item, sorted by outcome group
 * (Updated, Needs Your Check, Could Not Match). A finished item keeps the existing result card
 * and its actions (Undo, review, attach); an item that failed before matching shows its reason.
 */
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { ARRIVE, arriveDelay } from '@/components/ui/arrive'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PreviewSampleLink, type SampleFile } from '@/components/samples/samples'
import { UploadResultCard } from '@/components/documents/UploadResult'
import { CARD, StatusPill } from '@/components/v2/Card'
import type { UploadedDocument, UploadResult } from '@/lib/api'

export type BringInItem = {
  id: string
  name: string
  state: 'waiting' | 'reading' | 'done' | 'failed'
  document?: UploadedDocument
  result?: UploadResult
  error?: string
  /** The short danger label on a failed row, such as Wrong File Type. */
  pill?: string
  /** Set only when the file came from Fill An Example; it adds the preview link. */
  sample?: SampleFile
}

type Group = 'updated' | 'saved' | 'check' | 'linked' | 'none'

export const groupOf = (item: BringInItem): Group =>
  item.state === 'done' && item.result?.outcome === 'auto'
    ? 'updated'
    : item.state === 'done' && item.result?.outcome === 'proposal'
      ? 'check'
      : item.state === 'done' && item.result?.outcome === 'linked'
        ? 'linked'
        : item.state === 'done' && item.result?.outcome === 'waiting'
          ? 'saved'
          : 'none'

const GROUPS: { key: Group; title: string; tone: 'positive' | 'warning' | 'neutral' | 'danger' }[] = [
  { key: 'updated', title: 'Updated', tone: 'positive' },
  { key: 'saved', title: 'Saved For Later', tone: 'positive' },
  { key: 'check', title: 'Needs Your Check', tone: 'warning' },
  { key: 'linked', title: 'Already Linked', tone: 'neutral' },
  { key: 'none', title: 'Could Not Match', tone: 'danger' }
]

type Props = {
  items: BringInItem[]
  bookings: Booking[]
  applications: LoanApplication[]
  cases: CaseSummary[]
  today: string
  reviewer: string
  onRemove: (id: string) => void
  onChanged: () => void | Promise<void>
}

export function BringInList({ items, bookings, applications, cases, today, reviewer, onRemove, onChanged }: Props) {
  const finished = items.filter((i) => i.state === 'done' || i.state === 'failed')
  const count = (g: Group) => finished.filter((i) => groupOf(i) === g).length
  const pending = items.filter((i) => i.state === 'waiting' || i.state === 'reading')
  return (
    <div data-tour="upload-result" className="flex min-w-0 flex-col gap-4">
      <p role="status" className="text-[13px] leading-[18px] text-v2-text-secondary">
        {items.length} In: {count('updated')} Updated, {count('saved') > 0 ? `${count('saved')} Saved For Later, ` : ''}
        {count('check')} Need Your Check, {count('linked')} Already Linked, {count('none')} Could Not Match
        {pending.length > 0 ? ` (${pending.length} still reading)` : ''}
      </p>
      {pending.map((i, index) => (
        <p
          key={i.id}
          style={arriveDelay(index)}
          className={cn(CARD, ARRIVE, 'px-4 py-3 text-[13px] text-v2-text-muted wrap-anywhere')}
        >
          {i.state === 'reading' ? 'Reading' : 'Waiting For'} {i.name}…
        </p>
      ))}
      {GROUPS.map(({ key, title, tone }) => {
        const rows = finished.filter((i) => groupOf(i) === key)
        if (rows.length === 0) return null
        return (
          <section key={key} aria-label={title} className="flex min-w-0 flex-col gap-3">
            <h2 className="flex items-center gap-2 text-[14px] font-medium">
              <StatusPill tone={tone}>{title}</StatusPill>
              {rows.length}
            </h2>
            {rows.map((i, index) =>
              i.document && i.result ? (
                <div key={i.id} style={arriveDelay(index)} className={cn(ARRIVE, 'min-w-0')}>
                  <UploadResultCard
                    document={i.document}
                    result={i.result}
                    bookings={bookings}
                    applications={applications}
                    cases={cases}
                    today={today}
                    reviewer={reviewer}
                    filePreview={i.sample ? <PreviewSampleLink sample={i.sample} /> : undefined}
                    onAnother={() => onRemove(i.id)}
                    onChanged={onChanged}
                  />
                </div>
              ) : (
                <div
                  key={i.id}
                  style={arriveDelay(index)}
                  className={cn(CARD, ARRIVE, 'flex flex-col gap-2 px-4 py-3')}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-1">
                      <p className="min-w-0 text-[13px] font-medium wrap-anywhere">{i.name}</p>
                      {i.sample ? <PreviewSampleLink sample={i.sample} /> : null}
                    </div>
                    <StatusPill tone="danger">{i.pill ?? 'Could Not Read'}</StatusPill>
                  </div>
                  <p role="alert" className="text-[13px] text-v2-text-secondary wrap-anywhere">
                    {i.error}
                  </p>
                  <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => onRemove(i.id)}>
                    Remove
                  </Button>
                </div>
              )
            )}
          </section>
        )
      })}
    </div>
  )
}

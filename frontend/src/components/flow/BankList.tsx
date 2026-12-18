/** The banks on the simple booking page, one row each with its status as a pill (a tone always carries its word). */
import { StatusPill, type V2Tone } from '@/components/v2/Card'
import type { FlowView } from '@/lib/api'

const STATUS: Record<string, { label: string; tone: V2Tone }> = {
  Deciding: { label: 'Deciding', tone: 'neutral' },
  'Wants more papers': { label: 'Wants More Papers', tone: 'warning' },
  Approved: { label: 'Approved', tone: 'positive' },
  'Said no': { label: 'Said No', tone: 'danger' },
  Withdrawn: { label: 'Withdrawn', tone: 'neutral' },
  draft_saved: { label: 'Draft Saved', tone: 'neutral' },
  candidate: { label: 'Not Sent', tone: 'neutral' }
}

export function BankList({ banks }: { banks: FlowView['banks'] }) {
  if (banks.length === 0) return <p className="text-[14px] text-v2-text-secondary">No Bank Yet</p>
  return (
    <ul aria-label="Banks" className="space-y-2 text-[14px]">
      {banks.map((entry) => {
        const status = STATUS[entry.status] ?? { label: entry.status, tone: 'neutral' as const }
        return (
          <li key={entry.bank} className="flex min-w-0 items-center justify-between gap-3">
            <span className="min-w-0 break-words">{entry.bank}</span>
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </li>
        )
      })}
    </ul>
  )
}

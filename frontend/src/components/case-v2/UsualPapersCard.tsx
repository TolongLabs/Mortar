import type { UsualPaper } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { SMALL_GHOST, StatusPill, WidgetCard, type V2Tone } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const STATE_PILL: Record<UsualPaper['state'], [V2Tone, string]> = {
  needed: ['warning', 'Needed'],
  to_send: ['info', 'To Send'],
  on_file: ['positive', 'On File']
}

/** The six usual papers, needed first. */
export function UsualPapersCard({ papers, onAsk }: { papers: UsualPaper[]; onAsk?: () => void }) {
  if (papers.length === 0) return null
  return (
    <WidgetCard
      title="Usual Papers"
      aria-label="Usual Papers"
      index={3}
      action={
        onAsk &&
        papers.some((paper) => paper.state === 'needed') && (
          <button type="button" className={cn(SMALL_GHOST, '-mr-3 shrink-0')} onClick={onAsk}>
            Ask For All Missing
          </button>
        )
      }
    >
      <ul className="space-y-2 text-sm">
        {papers.map((paper) => {
          const [tone, label] = STATE_PILL[paper.state]
          return (
            <li key={paper.document} className="flex items-center justify-between gap-3">
              <span className="min-w-0">
                {DOCUMENT_LABELS[paper.document]}
                {paper.state === 'to_send' && (
                  <span className="block text-[13px] leading-[18px] text-v2-text-muted">{paper.banks.join(', ')}</span>
                )}
              </span>
              <StatusPill tone={tone}>{label}</StatusPill>
            </li>
          )
        })}
      </ul>
    </WidgetCard>
  )
}

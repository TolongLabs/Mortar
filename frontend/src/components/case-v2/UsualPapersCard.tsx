import type { UsualPaper } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { SMALL_GHOST } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

/** The six usual papers, needed first, with Ask For All Missing while any is needed. */
export function UsualPapersCard({ papers, onAsk }: { papers: UsualPaper[]; onAsk?: () => void }) {
  return (
    <PapersStatusBar
      title="Usual Papers"
      index={3}
      papers={papers.map((paper) => ({
        document: paper.document,
        label: DOCUMENT_LABELS[paper.document],
        state: paper.state,
        note: paper.state === 'to_send' ? paper.banks.join(', ') : undefined
      }))}
      action={
        onAsk && (
          <button type="button" className={cn(SMALL_GHOST, '-mr-3 shrink-0')} onClick={onAsk}>
            Ask For All Missing
          </button>
        )
      }
    />
  )
}

import type { UsualPaper } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { PapersStatusBar, type PaperItem } from '@/components/case-v2/PapersStatusBar'
import { SMALL_GHOST } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

/** The usual papers as the papers bar shows them, on the case page and the flow page alike. */
export const paperItems = (papers: UsualPaper[]): PaperItem[] =>
  papers.map((paper) => ({
    document: paper.document,
    label: DOCUMENT_LABELS[paper.document],
    state: paper.state,
    note: paper.state === 'to_send' ? paper.banks.join(', ') : undefined
  }))

/** The six usual papers, needed first, with Ask For All Missing while any is needed. */
export function UsualPapersCard({ papers, onAsk }: { papers: UsualPaper[]; onAsk?: () => void }) {
  return (
    <PapersStatusBar
      title="Usual Papers"
      index={3}
      papers={paperItems(papers)}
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

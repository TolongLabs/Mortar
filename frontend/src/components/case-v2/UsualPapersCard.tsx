import type { UsualPaper } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

/** The six usual papers, needed first, as one folded status bar. A paper waiting to go to a bank is on file. */
export function UsualPapersCard({ papers, onAsk }: { papers: UsualPaper[]; onAsk?: () => void }) {
  if (papers.length === 0) return null
  return (
    <PapersStatusBar
      className={cn(CARD, 'p-4')}
      papers={papers.map((paper) => ({
        document: paper.document,
        label: DOCUMENT_LABELS[paper.document],
        onFile: paper.state !== 'needed',
        note: paper.state === 'to_send' ? `To send: ${paper.banks.join(', ')}` : undefined
      }))}
      footer={
        onAsk &&
        papers.some((paper) => paper.state === 'needed') && (
          <Button type="button" variant="secondary" size="sm" className="min-h-10" onClick={onAsk}>
            Ask For All Missing
          </Button>
        )
      }
    />
  )
}

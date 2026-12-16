import type { UsualPaper } from '@mortar/core'
import { Send } from 'lucide-react'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { Disclosure } from '@/components/ui/Disclosure'
import { CARD, StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const STATE_PILL = {
  needed: { tone: 'warning', label: 'Needed' },
  to_send: { tone: 'info', label: 'To Send' },
  on_file: { tone: 'positive', label: 'On File' }
} as const

function Row({ paper }: { paper: UsualPaper }) {
  const pill = STATE_PILL[paper.state]
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className="min-w-0 flex-1">{DOCUMENT_LABELS[paper.document]}</span>
      {paper.state === 'to_send' && (
        <span className="inline-flex items-center gap-1 text-[13px] text-v2-text-secondary">
          <Send aria-hidden="true" className="size-3.5" />
          Send To {paper.banks.join(', ')}
        </span>
      )}
      <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
    </li>
  )
}

const List = ({ papers }: { papers: UsualPaper[] }) => (
  <ul aria-label="Usual Papers" className="divide-y divide-v2-hairline">
    {papers.map((paper) => (
      <Row key={paper.document} paper={paper} />
    ))}
  </ul>
)

/**
 * The six usual papers. Sales and Loan see what is needed and what is still to send, with the papers on file
 * folded under a count. A Manager or Legal Admin sees one folded line with the counts.
 */
export function UsualPapersCard({ papers, compact }: { papers: UsualPaper[]; compact: boolean }) {
  if (papers.length === 0) return null
  const open = papers.filter((paper) => paper.state !== 'on_file')
  const onFile = papers.filter((paper) => paper.state === 'on_file')

  if (compact) {
    const label = [
      open.filter((p) => p.state === 'needed').length && `${open.filter((p) => p.state === 'needed').length} Needed`,
      open.filter((p) => p.state === 'to_send').length && `${open.filter((p) => p.state === 'to_send').length} To Send`,
      onFile.length && `${onFile.length} On File`
    ]
      .filter(Boolean)
      .join(', ')
    return (
      <section aria-label="Usual Papers" className={cn(CARD, 'px-6 py-1')}>
        <Disclosure title={`Papers: ${label}`}>
          <List papers={papers} />
        </Disclosure>
      </section>
    )
  }

  return (
    <section aria-label="Usual Papers" className={cn(CARD, 'flex min-w-0 flex-col gap-2 p-6')}>
      <h2 className="text-[17px] font-medium leading-6 tracking-[-0.01em]">Usual Papers</h2>
      {open.length > 0 && <List papers={open} />}
      {onFile.length > 0 && (
        <Disclosure title="On File" count={onFile.length} className="-mx-1 border-b-0 px-1">
          <List papers={onFile} />
        </Disclosure>
      )}
    </section>
  )
}

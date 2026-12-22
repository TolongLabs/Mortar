/**
 * The usual papers as one card, on the case page (Usual Papers) and the flow page (Papers): the "N of M" count
 * beside the title, a segment bar coloured by each paper's own state, and one pill per paper (a tone always carries
 * its word, decision 0022). It stays open while any paper is needed, and folds once every paper is in.
 */
import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { SMALL_GHOST, StatusPill, WidgetCard, type V2Tone } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

export type PaperState = 'needed' | 'to_send' | 'on_file'
export type PaperItem = { document: string; label: string; state: PaperState; note?: string }

const PILL: Record<PaperState, [V2Tone, string]> = {
  needed: ['warning', 'Needed'],
  to_send: ['info', 'To Send'],
  on_file: ['positive', 'On File']
}
const SEGMENT: Record<PaperState, string> = {
  needed: 'bg-v2-surface-muted',
  to_send: 'bg-v2-info-fg',
  on_file: 'bg-v2-positive-fg'
}

export function PapersStatusBar({
  title,
  papers,
  action,
  footer,
  index,
  embedded = false,
  className
}: {
  title: string
  papers: PaperItem[]
  /** Beside the title while a paper is needed, such as Ask For All Missing. */
  action?: ReactNode
  /** Under the pills while a paper is needed, such as Copy Message. */
  footer?: ReactNode
  index?: number
  /** Omit the outer card wrapper and keep every paper row visible (inside a drawing block). */
  embedded?: boolean
  className?: string
}) {
  const needed = papers.some((paper) => paper.state === 'needed')
  // A paper still to send is on file but still work, so the list stays open for it too.
  const pending = papers.some((paper) => paper.state !== 'on_file')
  const [open, setOpen] = useState(false)
  const id = useId()
  if (papers.length === 0) return null
  const have = papers.filter((paper) => paper.state !== 'needed').length
  const shown = embedded || pending || open
  const meta = `${have} of ${papers.length}`
  const metaTone: V2Tone = needed ? 'warning' : pending ? 'info' : 'positive'
  const body = (
    <div className={embedded ? 'space-y-3' : 'space-y-4'}>
      <div
        aria-hidden="true"
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${papers.length}, minmax(0, 1fr))` }}
      >
        {papers.map((paper) => (
          <i key={paper.document} className={cn('h-1.5 rounded-full', SEGMENT[paper.state])} />
        ))}
      </div>
      {/* Always in the page, so the toggle's aria-controls names a real element; hidden while folded. */}
      <div id={id} hidden={!shown} className={embedded ? 'space-y-2' : 'space-y-4'}>
        <ul
          aria-label="Papers on file"
          className={cn('space-y-2', embedded ? 'text-[13px] leading-[18px]' : 'text-sm')}
        >
          {papers.map((paper) => {
            const [tone, label] = PILL[paper.state]
            return (
              <li key={paper.document} className="flex items-center justify-between gap-3">
                <span className="min-w-0">
                  {paper.label}
                  {paper.note && (
                    <span className="block text-[13px] leading-[18px] text-v2-text-muted">{paper.note}</span>
                  )}
                </span>
                <StatusPill tone={tone}>{label}</StatusPill>
              </li>
            )
          })}
        </ul>
        {needed && footer}
      </div>
    </div>
  )
  if (embedded) {
    return (
      <div className={cn('space-y-3 border-t border-v2-hairline pt-3', className)}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium leading-4 text-v2-text-muted uppercase">{title}</span>
          <StatusPill tone={metaTone}>{meta}</StatusPill>
        </div>
        {body}
      </div>
    )
  }
  return (
    <WidgetCard
      title={title}
      aria-label={title}
      meta={meta}
      metaTone={metaTone}
      index={index}
      className={className}
      action={
        pending ? (
          needed && action
        ) : (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            className={cn(SMALL_GHOST, '-mr-3 shrink-0')}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide' : 'Show'}
            <ChevronDown aria-hidden="true" className={cn('size-4', open && 'rotate-180')} />
          </button>
        )
      }
    >
      {body}
    </WidgetCard>
  )
}

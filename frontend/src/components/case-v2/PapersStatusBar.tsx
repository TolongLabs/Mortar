/**
 * The Papers fold: closed it shows the name and one "N of M" chip (warning while any paper is missing, green when all
 * are in); open it shows a segment bar and one pill per paper ("On file" or "Missing", a tone always carries its word,
 * decision 0022). Used on the case page (Usual Papers) and the flow page. `footer` sits inside the open fold.
 */
import { useId, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

export type PaperItem = { document: string; label: string; onFile: boolean; note?: string }

export function PapersStatusBar({
  papers,
  footer,
  className
}: {
  papers: PaperItem[]
  footer?: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const total = papers.length
  const have = papers.filter((paper) => paper.onFile).length
  if (total === 0) return null
  const allIn = have === total
  return (
    <section
      aria-label="Papers"
      className={cn(
        '@container rounded-v2-md border border-v2-hairline bg-v2-surface p-4 font-v2-sans text-v2-text',
        className
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex w-full min-h-10 items-center gap-2 rounded-v2-sm text-left text-[15px] font-medium outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)]"
      >
        {open ? (
          <ChevronDown aria-hidden="true" className="size-4" />
        ) : (
          <ChevronRight aria-hidden="true" className="size-4" />
        )}
        Papers
        <StatusPill tone={allIn ? 'positive' : 'warning'}>
          {have} of {total}
          <span className="sr-only">{allIn ? ' papers on file' : ' papers on file, some missing'}</span>
        </StatusPill>
      </button>
      {open && (
        <div id={id} className="mt-4 space-y-4">
          <div
            aria-hidden="true"
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
          >
            {papers.map((paper, index) => (
              <i
                key={paper.document}
                className={cn('h-2 rounded-full', index < have ? 'bg-v2-positive-fg' : 'bg-v2-hairline')}
              />
            ))}
          </div>
          <ul aria-label="Papers on file" className="grid grid-cols-1 gap-2 @min-[30rem]:grid-cols-2">
            {papers.map((paper) => (
              <li
                key={paper.document}
                className="flex min-w-0 items-center justify-between gap-3 rounded-full border border-v2-hairline px-3 py-1.5 text-[14px]"
              >
                <span className="min-w-0">
                  {paper.label}
                  {paper.note && <span className="block text-[12px] leading-4 text-v2-text-muted">{paper.note}</span>}
                </span>
                {paper.onFile ? (
                  <StatusPill tone="positive">On file</StatusPill>
                ) : (
                  <span className="inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-v2-warning-fg px-2 text-[12px] font-medium leading-4 text-v2-warning-fg">
                    <span aria-hidden="true" className="size-1.5 rounded-full border border-current" />
                    Missing
                  </span>
                )}
              </li>
            ))}
          </ul>
          {footer}
        </div>
      )}
    </section>
  )
}

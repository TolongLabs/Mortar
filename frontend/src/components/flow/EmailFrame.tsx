/** A finished email in its frame, as the flow's email screen and Today's Ready To Send show it. */
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function EmailFrame({
  draft,
  notAttached,
  label,
  className,
  bodyClassName
}: {
  draft: { to: string; subject: string; body: string; attachments: string[] }
  /** Papers on file with no stored file. */
  notAttached: string[]
  label?: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <div className={cn('rounded-v2-md border border-v2-hairline bg-v2-surface-muted p-4', className)}>
      {label}
      <p className="mt-2 break-words text-[14px]">
        <span className="mr-2 text-v2-text-secondary">To</span>
        {draft.to || 'No email address yet. Add it in your mail app.'}
      </p>
      <p className="break-words text-[14px]">
        <span className="mr-2 text-v2-text-secondary">Subject</span>
        <strong className="font-medium">{draft.subject}</strong>
      </p>
      <pre
        tabIndex={bodyClassName ? 0 : undefined}
        className={cn(
          'mt-3 whitespace-pre-wrap break-words font-v2-sans text-[14px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus',
          bodyClassName
        )}
      >
        {draft.body}
      </pre>
      <ul aria-label="Attachments" className="mt-3 flex flex-wrap gap-2 text-[13px] text-v2-text-secondary">
        {draft.attachments.map((name) => (
          <li key={name} className="rounded-full bg-v2-surface px-2 py-0.5">
            {name}
          </li>
        ))}
      </ul>
      {notAttached.length > 0 && (
        <p className="mt-2 text-[13px] text-v2-text-secondary">
          Not Attached: {notAttached.join(', ')}. Attach them yourself.
        </p>
      )}
    </div>
  )
}

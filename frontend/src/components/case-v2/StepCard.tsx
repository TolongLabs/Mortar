/**
 * The frame of Do This Now, the same for every state of a booking: whose step it is, one headline, one line why, what
 * the step needs, then its buttons. When the window is too short the middle scrolls inside the card, and the headline
 * and buttons stay in sight. The middle never shrinks to nothing: nobody confirms words they cannot see, so past that
 * point the whole card scrolls.
 */
import type { ReactNode, Ref } from 'react'
import { Upload } from 'lucide-react'
import { DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { StaffAvatar } from './AssignedTeam'

export type StepOwner = { name: string; role: keyof typeof DESK_OF_ROLE; mine: boolean }

export function StepCard({
  title,
  owner,
  more,
  headline,
  sub,
  hint,
  actions,
  children,
  className,
  ref,
  ...props
}: {
  title?: string
  owner?: StepOwner | null
  /** The More menu: Pass To, Copy Message, Close Case. */
  more?: ReactNode
  headline: string
  sub?: ReactNode
  /** Says a file can be dropped anywhere on the page, when one can. */
  hint?: string
  actions?: ReactNode
  children?: ReactNode
  className?: string
  ref?: Ref<HTMLElement>
  'data-testid'?: string
}) {
  const heading = title ?? (owner?.mine ? 'Do This Now' : 'Next Step')
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Do This Now"
      data-tour="case-status"
      className={cn(
        CARD,
        'flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto px-4 py-4 font-v2-sans text-v2-text outline-none sm:px-6 [@media(max-height:620px)]:gap-2 [@media(max-height:620px)]:py-3',
        className
      )}
      {...props}
    >
      <header className="flex shrink-0 items-center justify-between gap-2">
        <h2 className="min-w-0 truncate text-[17px] leading-6 font-medium tracking-[-0.01em]">{heading}</h2>
        <div className="flex min-w-0 shrink-0 items-center gap-2 text-[14px] leading-5 font-medium">
          {owner && (
            <>
              <StaffAvatar name={owner.name} desk={DESK_OF_ROLE[owner.role]} size={24} />
              <span className="max-w-40 truncate">{owner.mine ? 'You' : owner.name}</span>
            </>
          )}
          {more}
        </div>
      </header>
      <div className="shrink-0 space-y-1">
        <p className="text-[clamp(21px,2.1vw,30px)] leading-[1.25] tracking-[-0.03em] text-balance [@media(max-height:620px)]:text-[20px]">
          {headline}
        </p>
        {sub && <div className="text-[15px] leading-[22px] text-v2-text-secondary wrap-anywhere">{sub}</div>}
      </div>
      {children && (
        <div className="case-middle -mx-1 shrink space-y-3 overflow-y-auto px-1 py-0.5 empty:hidden">{children}</div>
      )}
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      {hint && (
        <p className="flex shrink-0 items-center gap-1.5 text-[13px] leading-[18px] text-v2-text-secondary max-sm:hidden [@media(max-height:760px)]:hidden">
          <Upload aria-hidden="true" className="size-3.5 shrink-0" />
          {hint}
        </p>
      )}
    </section>
  )
}

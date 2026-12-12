import { DESK_LABELS, type Desk } from '@/components/people/RoleLabel'
import { cn } from '@/lib/utils'

const DOT: Record<Desk, string> = {
  sales: 'bg-v2-sales-fg',
  loan: 'bg-v2-loan-fg',
  legal: 'bg-v2-legal-fg',
  manager: 'bg-v2-manager-fg'
}

/**
 * A desk named in secondary text beside a dot in its role colour. The public
 * pages use it in place of the tinted RoleBadge, whose role colours sit just
 * under 4.5:1 at 12px.
 */
export function RoleTag({ desk, className }: { desk: Desk; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[13px] leading-5 text-v2-text-secondary', className)}>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[desk])} />
      {DESK_LABELS[desk]}
    </span>
  )
}

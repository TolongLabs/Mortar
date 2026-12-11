import { formatRmCompact } from '@/components/case'
import { PersonInitials } from '@/components/case-v2/AssignedTeam'
import { WidgetCard } from '@/components/v2/Card'
import type { FirmLoad } from './legal'

export function FirmLoadCard({ firms }: { firms: FirmLoad[] }) {
  return (
    <WidgetCard title="Awaiting By Firm">
      <ul aria-label="Awaiting By Firm" className="space-y-3">
        {firms.map(({ firm, awaiting, medianDays, valueRm }) => (
          <li key={firm} className="flex items-center gap-3">
            <PersonInitials name={firm} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium leading-[22px]">{firm}</p>
              <p className="text-[13px] leading-[18px] text-v2-text-muted tabular-nums">
                Median {medianDays} d · {formatRmCompact(valueRm)}
              </p>
            </div>
            <span className="text-right text-[15px] leading-[22px] tabular-nums">{awaiting}</span>
          </li>
        ))}
      </ul>
    </WidgetCard>
  )
}

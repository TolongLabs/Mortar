/** The last three real things Mortar did on this booking (the server lists real events only). */
import type { FlowView } from '@/lib/api'
import { formatDate } from '@/components/case/format'
import { WidgetCard } from '@/components/v2/Card'

export function MortarDidThis({ items }: { items: FlowView['didThis'] }) {
  if (items.length === 0) return null
  return (
    <WidgetCard title="Mortar Did This" aria-label="Mortar Did This" index={3}>
      <ul className="space-y-2 text-[14px] text-v2-text">
        {items.map((item) => (
          <li key={`${item.at}-${item.text}`} className="flex flex-col gap-0.5">
            <span className="text-[13px] text-v2-text-secondary tabular-nums">{formatDate(item.at.slice(0, 10))}</span>
            {item.text}
          </li>
        ))}
      </ul>
    </WidgetCard>
  )
}

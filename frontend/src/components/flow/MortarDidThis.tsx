/** The last three real things Mortar did on this booking (the server lists real events only). */
import type { FlowView } from '@/lib/api'
import { formatDate } from '@/components/case/format'

export function MortarDidThis({ items }: { items: FlowView['didThis'] }) {
  if (items.length === 0) return null
  return (
    <section aria-label="Mortar Did This" className="space-y-2 font-v2-sans">
      <h2 className="text-[13px] font-medium text-v2-text-secondary">Mortar Did This</h2>
      <ul className="space-y-1 text-[14px] text-v2-text">
        {items.map((item) => (
          <li key={`${item.at}-${item.text}`} className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
            <span className="shrink-0 text-v2-text-secondary tabular-nums">{formatDate(item.at.slice(0, 10))}</span>
            {item.text}
          </li>
        ))}
      </ul>
    </section>
  )
}

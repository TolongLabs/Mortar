/**
 * Three-card intake summary strip for `/import`: computed on the client from
 * the already-loaded snapshot and case summaries, linking each count to `/bookings`.
 */

import { useMemo } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { isOpen } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'
import { formatRm } from '@/components/case'
import { missingLoanBookings } from '@/components/import/missingLoanInfo'
import { CARD, StatusPill, type V2Tone } from '@/components/v2/Card'

const HELD_THRESHOLD_DAYS = 42

interface StripMetric {
  label: string
  tone: V2Tone
  pill?: string
  count: number | null
  amountRm: number | null
  foot: string
  to: string
}

export function IntakeStrip() {
  const { snapshot } = useSnapshot()
  const cases = useCases()

  const metrics = useMemo<StripMetric[]>(() => {
    const bookings = snapshot?.bookings ?? []
    const available = snapshot !== null
    const referenceMonth = snapshot?.meta.referenceDate.slice(0, 7) ?? ''
    const bookingById = new Map(bookings.map((b) => [b.id, b]))

    let monthCount = 0
    let monthRm = 0
    if (referenceMonth) {
      for (const b of bookings) {
        if (b.bookingDate.startsWith(referenceMonth)) {
          monthCount += 1
          monthRm += b.priceRm
        }
      }
    }

    const missing = missingLoanBookings(bookings, snapshot?.applications ?? [], cases)
    const missingCount = missing.length
    const missingRm = missing.reduce((sum, b) => sum + b.priceRm, 0)
    let heldCount = 0
    let heldRm = 0
    for (const c of cases) {
      if (!isOpen(c)) continue
      const priceRm = bookingById.get(c.bookingId)?.priceRm ?? 0
      if (!c.spaSigned && c.bookingAgeDays >= HELD_THRESHOLD_DAYS) {
        heldCount += 1
        heldRm += priceRm
      }
    }

    return [
      {
        label: 'Booked This Month',
        tone: 'positive',
        count: available ? monthCount : null,
        amountRm: available ? monthRm : null,
        foot: 'All Intake Sources',
        to: '/bookings'
      },
      {
        label: 'Missing Loan Info',
        tone: 'warning',
        pill: 'Watch',
        count: available ? missingCount : null,
        amountRm: available ? missingRm : null,
        foot: 'No Loan Application Or Financing Answer',
        to: '/bookings'
      },
      {
        label: 'Held Over 6 Weeks',
        tone: 'danger',
        pill: 'At Risk',
        count: available ? heldCount : null,
        amountRm: available ? heldRm : null,
        foot: 'Open Without Signed SPA',
        to: '/bookings'
      }
    ]
  }, [snapshot, cases])

  return (
    <section aria-label="Intake Summary" className="grid grid-cols-1 gap-2 sm:gap-4 md:grid-cols-3">
      {metrics.map((item) => (
        <Link
          key={item.label}
          to={item.to}
          className={cn(
            CARD,
            'group flex min-w-0 flex-col justify-between gap-1 px-3 py-2.5 transition-colors hover:bg-v2-hover/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-focus motion-reduce:transition-none sm:gap-3 sm:p-5'
          )}
        >
          <div className="order-2 flex items-center justify-between gap-2 sm:order-1">
            <span className="text-[12px] font-medium leading-4 text-v2-text-secondary sm:text-[13px] sm:leading-[18px]">
              {item.label}
            </span>
            {item.pill ? (
              <span className="hidden shrink-0 sm:inline-flex">
                <StatusPill tone={item.tone}>{item.pill}</StatusPill>
              </span>
            ) : null}
          </div>
          <div className="order-1 flex items-baseline gap-2.5 sm:order-2">
            <span className="text-[24px] font-normal leading-7 tracking-[-0.04em] text-v2-text tabular-nums sm:text-[30px] sm:leading-[34px]">
              {item.count === null ? '-' : item.count.toLocaleString()}
            </span>
            <span className="hidden text-[13px] leading-[18px] text-v2-text-muted tabular-nums sm:inline">
              {item.amountRm === null ? '-' : formatRm(item.amountRm)}
            </span>
          </div>
          <div className="order-3 hidden items-center justify-between gap-2 text-[12px] leading-4 text-v2-text-muted sm:flex">
            <span>{item.foot}</span>
            <span className="inline-flex items-center gap-0.5 font-medium text-v2-link group-hover:underline">
              View
              <ArrowUpRight aria-hidden="true" className="size-3.5" />
            </span>
          </div>
        </Link>
      ))}
    </section>
  )
}

/**
 * Three-card intake summary strip for `/import`: computed on the client from
 * the already-loaded snapshot and case summaries, linking each count to `/bookings`.
 */

import { useMemo } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Stage } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'
import { formatRm } from '@/components/case'
import { missingLoanBookings } from '@/components/import/missingLoanInfo'
import { CARD, StatusPill, type V2Tone } from '@/components/v2/Card'

const CLOSED_STAGES = new Set<Stage>(['disbursed', 'cancelled', 'lapsed'])
const CLOSED_EVENT_KINDS = new Set(['disbursed', 'cancelled', 'lapsed'])
const HELD_THRESHOLD_DAYS = 42

interface StripMetric {
  label: string
  tone: V2Tone
  pill: string
  count: number
  amountRm: number
  foot: string
  to: string
}

export function IntakeStrip() {
  const { snapshot } = useSnapshot()
  const cases = useCases()

  const metrics = useMemo<StripMetric[]>(() => {
    const bookings = snapshot?.bookings ?? []
    const referenceMonth = snapshot?.meta.referenceDate.slice(0, 7) ?? ''
    const bookingById = new Map(bookings.map((b) => [b.id, b]))
    const closedByEvent = new Set(
      (snapshot?.events ?? [])
        .filter((e) => e.status === 'confirmed' && CLOSED_EVENT_KINDS.has(e.kind))
        .map((e) => e.bookingId)
    )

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
      if (CLOSED_STAGES.has(c.stage) || closedByEvent.has(c.bookingId)) continue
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
        pill: 'On Track',
        count: monthCount,
        amountRm: monthRm,
        foot: 'All Intake Sources',
        to: '/bookings'
      },
      {
        label: 'Missing Loan Info',
        tone: 'warning',
        pill: 'Watch',
        count: missingCount,
        amountRm: missingRm,
        foot: 'No Loan Application Or Financing Answer',
        to: '/bookings'
      },
      {
        label: 'Held Over 6 Weeks',
        tone: 'danger',
        pill: 'At Risk',
        count: heldCount,
        amountRm: heldRm,
        foot: 'Open Without Signed SPA',
        to: '/bookings'
      }
    ]
  }, [snapshot, cases])

  return (
    <section aria-label="Intake Summary" className="grid grid-cols-3 gap-2 sm:grid-cols-1 sm:gap-4 md:grid-cols-3">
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
            <span className="hidden shrink-0 sm:inline-flex">
              <StatusPill tone={item.tone}>{item.pill}</StatusPill>
            </span>
          </div>
          <div className="order-1 flex items-baseline gap-2.5 sm:order-2">
            <span className="text-[24px] font-normal leading-7 tracking-[-0.04em] text-v2-text tabular-nums sm:text-[30px] sm:leading-[34px]">
              {item.count.toLocaleString()}
            </span>
            <span className="hidden text-[13px] leading-[18px] text-v2-text-muted tabular-nums sm:inline">
              {formatRm(item.amountRm)}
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

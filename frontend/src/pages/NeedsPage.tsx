/**
 * Mortar Needs (`/needs`): one row for each thing Mortar needs from this person, across the bookings they may open.
 * The server already dropped what their role cannot do; the rows come from the one rule in `@mortar/core`.
 * Yes answers and the deposit amount are answered in the row; papers, eSPA details and the rest open the booking.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PERSONA_STAFF, type Need } from '@mortar/core'
import { needRows } from '@/components/needs/needRows'
import { answersInPlace, NeedControl, type RunNeed } from '@/components/needs/NeedControl'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { fetchNeeds, type NeedsBooking } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'

const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

export const linkLabel = (need: Need) =>
  need.kind === 'fields' ? 'Add Details' : need.kind === 'file' ? 'Add Papers' : 'Open Booking'

export function NeedsPage() {
  const { snapshot, refresh } = useSnapshot()
  const { persona, profile } = usePersona()
  const [data, setData] = useState<{ bookings: NeedsBooking[]; nothingCount: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  const [again, setAgain] = useState(0)
  useEffect(() => {
    let live = true
    fetchNeeds()
      .then((next) => {
        if (live) setData(next)
      })
      .catch((caught) => {
        if (live) setError(plain(caught))
      })
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [again])

  const run: RunNeed = useCallback(
    async (change) => {
      setError(null)
      try {
        await change()
      } catch (caught) {
        setError(plain(caught))
      }
      setAgain((n) => n + 1)
      await refresh()
    },
    [refresh]
  )

  const rows = useMemo(() => needRows(data?.bookings ?? []), [data])
  if (!loaded || !snapshot) return <Skeleton className="m-8 h-64" />

  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name
  const bookingCount = new Set(rows.map((row) => row.entry.bookingId)).size
  const nothing = data?.nothingCount ?? 0
  return (
    <>
      <header className="contents">
        <HeroCard
          image="case"
          numeral="00"
          className="mx-2 mt-2 max-sm:[&_h1]:text-[32px]"
          title="Mortar Needs"
          meta={
            <span>
              {rows.length} {rows.length === 1 ? 'answer' : 'answers'}, {bookingCount}{' '}
              {bookingCount === 1 ? 'booking' : 'bookings'}
            </span>
          }
        />
      </header>
      <div className="space-y-4 px-4 pb-10 pt-4 sm:px-8">
        {error && <RefreshErrorBanner message={error} onRetry={() => setAgain((n) => n + 1)} />}
        {rows.length === 0 ? (
          <EmptyState
            title="Mortar Needs Nothing From You"
            description="Every booking is moving by itself right now."
          />
        ) : (
          <section className={`${CARD} p-2 sm:p-4`} aria-label="Mortar Needs">
            <ul className="divide-y divide-v2-hairline">
              {rows.map(({ entry, need }) => {
                const signedProposalId = snapshot.events.find(
                  (e) => e.bookingId === entry.bookingId && e.kind === 'spa_signed' && e.status === 'provisional'
                )?.id
                const ctx = { bookingId: entry.bookingId, reviewer, signedProposalId, option: entry.option }
                // Details, papers and the rest open the booking; only a yes and the deposit amount answer here.
                const inRow = need.kind === 'yes' ? answersInPlace(need, ctx) : need.fields?.[0] === 'paidSen'
                return (
                  <li
                    key={`${entry.bookingId}-${need.action}-${need.label}`}
                    className="grid grid-cols-1 gap-2 px-2 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium text-v2-text">{entry.buyerFirstName}</p>
                      <p className="text-[13px] text-v2-text-secondary">
                        {entry.bookingId} · {entry.unit}
                      </p>
                    </div>
                    <p className="text-[15px] text-v2-text">{entry.card.sentence}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {inRow ? (
                        <NeedControl need={need} ctx={ctx} run={run} />
                      ) : (
                        <Link
                          className="inline-flex min-h-6 items-center text-[14px] text-v2-link underline-offset-4 hover:underline"
                          to={`/bookings/${entry.bookingId}/${need.kind === 'open' ? 'flow' : 'needs'}`}
                        >
                          {linkLabel(need)}
                        </Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        {nothing > 0 && (
          <p className="text-[14px] text-v2-text-secondary">
            {nothing} {nothing === 1 ? 'booking needs' : 'bookings need'} nothing from you.
          </p>
        )}
      </div>
    </>
  )
}

/**
 * One booking, the simple view (`/bookings/:id/needs`): "Mortar needs N things", each answerable right here with the
 * flow page's own calls. "Do It By Hand" opens the flow page. The needs come from the one rule in `@mortar/core`
 * (`needsFrom`, then `filterNeeds` to what this person may do); this page adds no rule of its own.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { filterNeeds, needsFrom, PERSONA_STAFF, type Need } from '@mortar/core'
import { mergeEspa } from '@/components/needs/needRows'
import { formatRm } from '@/components/case/format'
import { MortarDidThis } from '@/components/flow/MortarDidThis'
import { NeedControl, type NeedContext, type RunNeed } from '@/components/needs/NeedControl'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { fetchFlowView, type FlowView } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'

const HERO =
  'max-lg:[&_h1]:text-[42px] max-lg:[&_h1]:leading-[1.05] max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_h1]:w-full max-sm:[&_h1]:whitespace-normal max-sm:[&_h1]:text-[32px] max-sm:[&>div]:inset-x-4 max-sm:[&>div:last-child>div]:flex-wrap max-sm:[&>div:last-child>div]:gap-2 max-sm:[&_dl]:gap-3'

const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

/** An eSPA group is as many things as it has missing details; every other need is one. */
const thingCount = (needs: Need[]) =>
  needs.reduce((sum, need) => sum + (need.kind === 'fields' ? (need.fields?.length ?? 1) : 1), 0)

export function BookingNeedsPage() {
  const { id = '' } = useParams()
  return <NeedsOfBooking key={id} id={id} />
}

function NeedsOfBooking({ id }: { id: string }) {
  const { snapshot, refresh } = useSnapshot()
  const { persona, profile } = usePersona()
  const [view, setView] = useState<FlowView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  const [again, setAgain] = useState(0)
  useEffect(() => {
    let live = true
    fetchFlowView(id)
      .then((next) => {
        if (live) setView(next)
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
  }, [id, again])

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

  const needs = useMemo(() => (view ? mergeEspa(filterNeeds(needsFrom(view.card), view.actions)) : []), [view])
  const booking = snapshot?.bookings.find((entry) => entry.id === id)
  if (!loaded || !snapshot) return <Skeleton className="m-8 h-64" />
  if (!view || !booking) {
    return (
      <div className="p-8">
        <EmptyState
          title="This Booking Is Not Here"
          description={error ?? 'Check the link, or go back to Mortar Needs.'}
        />
        <Link className="mt-4 inline-block text-v2-link underline-offset-4 hover:underline" to="/needs">
          Back To Mortar Needs
        </Link>
      </div>
    )
  }

  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name
  const ctx: NeedContext = {
    bookingId: id,
    reviewer,
    signedProposalId: snapshot.events.find(
      (e) => e.bookingId === id && e.kind === 'spa_signed' && e.status === 'provisional'
    )?.id,
    option: view.option ? { id: view.option.id, paidSen: view.option.paidSen } : undefined
  }
  const count = thingCount(needs)
  const onlyYes = needs.length === 1 && needs[0].kind === 'yes'
  const did = view.didCount ?? view.didThis.length
  return (
    <>
      <header className="contents">
        <HeroCard
          image="case"
          numeral="00"
          className={`${HERO} mx-2 mt-2`}
          title={booking.buyer.name}
          meta={
            <>
              <span>{booking.unit}</span> · {booking.project} · {formatRm(booking.priceRm)}
            </>
          }
        />
      </header>
      <div className="space-y-4 px-4 pb-10 pt-4 sm:px-8">
        {error && <RefreshErrorBanner message={error} onRetry={() => setAgain((n) => n + 1)} />}
        <section className={`${CARD} space-y-5 p-6 font-v2-sans text-v2-text`} aria-label="Mortar Needs">
          {needs.length === 0 ? (
            <>
              <h2 className="v2-lead font-medium">Nothing Needed.</h2>
              <p className="text-[15px] text-v2-text-secondary">{view.card.sentence}</p>
            </>
          ) : (
            <>
              <h2 className="v2-lead font-medium">
                {onlyYes ? 'Mortar needs 1 yes' : `Mortar needs ${count} ${count === 1 ? 'thing' : 'things'}`}
              </h2>
              {needs.map((need, index) => (
                <div key={`${need.action}-${need.label}`} className="space-y-2">
                  {(need.kind !== 'fields' || need.fields?.[0] === 'paidSen') && (
                    <p className="text-[15px]">{view.card.sentence}</p>
                  )}
                  <NeedControl need={need} ctx={ctx} run={run} main={index === 0} espa={view.espaDetails} />
                </div>
              ))}
            </>
          )}
          <div>
            <Button asChild variant="secondary">
              <Link to={`/bookings/${id}/flow`}>Do It By Hand</Link>
            </Button>
          </div>
        </section>
        {did > 0 && (
          <details className="group">
            <summary className="cursor-pointer text-[14px] text-v2-text-secondary">
              Mortar Did {did} {did === 1 ? 'Thing' : 'Things'}
            </summary>
            <div className="pt-2">
              <MortarDidThis items={view.didThis} />
            </div>
          </details>
        )}
      </div>
    </>
  )
}

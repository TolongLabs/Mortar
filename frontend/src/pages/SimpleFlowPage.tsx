/**
 * The simple booking page (`/bookings/:id/flow`): one Do This Now card from papers to a signed eSPA, a progress line,
 * the papers, the banks and the last three things Mortar did, in the case page's shell. It sits beside the current booking page, which is
 * unchanged. The server decides the card and the actions this person may take.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { formatRm } from '@/components/case/format'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { paperItems } from '@/components/case-v2/UsualPapersCard'
import { CopyMissing } from '@/components/flow/CopyMissing'
import { FlowCardView } from '@/components/flow/FlowCardView'
import { MortarDidThis } from '@/components/flow/MortarDidThis'
import { BankList } from '@/components/flow/BankList'
import { OptionCard } from '@/components/flow/OptionCard'
import { OptionPanel } from '@/components/flow/OptionPanel'
import { ProgressLine } from '@/components/flow/ProgressLine'
import { Button } from '@/components/ui/button'
import { WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchFlowView, type FlowView } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { formatSen, PERSONA_STAFF, usualPapers, type UsualPaper } from '@mortar/core'
import { usePersona } from '@/lib/persona'

// The case page's shell: the hero 8 px in, cards 32 px in, two columns from xl.
const ROW = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.07fr)_minmax(0,1fr)]'
const BODY = 'space-y-4 px-4 pb-10 sm:px-8'
const HERO =
  'max-lg:[&_h1]:text-[42px] max-lg:[&_h1]:leading-[1.05] max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_h1]:w-full max-sm:[&_h1]:whitespace-normal max-sm:[&_h1]:text-[32px] max-sm:[&>div]:inset-x-4 max-sm:[&>div:last-child>div]:flex-wrap max-sm:[&>div:last-child>div]:gap-2 max-sm:[&_dl]:gap-3'

// A refusal no retry can fix: the server's own sentence, with no Try Again.
const ALREADY_ADDED = 'That slip is already added.'
const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

/** One page per booking: a new id starts with a clean view, error and forms. */
export function SimpleFlowPage() {
  const { id = '' } = useParams()
  return <FlowPage key={id} id={id} />
}

function FlowPage({ id }: { id: string }) {
  const { snapshot, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  const [view, setView] = useState<FlowView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [emails, setEmails] = useState(false)
  const [search] = useSearchParams()
  const newOption = !view?.option && search.get('option') === 'new'

  const load = useCallback(async () => {
    try {
      setView(await fetchFlowView(id))
    } catch (caught) {
      setError(plain(caught))
    } finally {
      setLoaded(true)
    }
  }, [id])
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
  }, [id])

  const run = useCallback(
    async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
      let result: T | undefined
      setError(null)
      try {
        result = await change()
      } catch (caught) {
        setError(plain(caught))
      }
      await Promise.all([load(), refresh()])
      return result
    },
    [load, refresh]
  )

  const booking = snapshot?.bookings.find((entry) => entry.id === id)
  if (!loaded || !snapshot) return <Skeleton className="m-8 h-64" />
  if (!view || !booking) {
    // A booking this desk cannot open answers 404; the sentence is the server's own.
    return (
      <div className="p-8">
        <EmptyState
          title="This Booking Is Not Here"
          description={error ?? 'Check the link, or go back to the bookings list.'}
        />
        <Link className="mt-4 inline-block text-v2-link underline-offset-4 hover:underline" to="/bookings">
          Back To Bookings
        </Link>
      </div>
    )
  }

  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name
  const summary = cases.find((entry) => entry.bookingId === id)
  // The case page's usual papers, so a paper reads the same on both pages. A cash buyer with no bank needs only
  // the IC copy, which that rule leaves out, so the flow view's own list stands for that buyer.
  const cashOnly = booking.financing === 'cash' && !snapshot.applications.some((entry) => entry.bookingId === id)
  const papers: UsualPaper[] = cashOnly
    ? view.papers.map((entry) => ({ document: entry.document, state: entry.onFile ? 'on_file' : 'needed', banks: [] }))
    : summary
      ? usualPapers(
          booking,
          summary,
          snapshot.events.filter((entry) => entry.bookingId === id)
        )
      : []
  return (
    <>
      {/* `contents`: the hero's sticky bar must stick within the page, not this header. */}
      <header className="contents">
        <HeroCard
          image="case"
          numeral="00"
          className={`${HERO} mx-2 mt-2`}
          title={booking.buyer.name}
          meta={
            <>
              <span>{booking.unit}</span> · {booking.project} · {formatRm(booking.priceRm)}
              {view.option && (
                <span className="block">
                  {view.option.paidSen === null
                    ? 'Deposit Amount Needed'
                    : `Deposit ${formatSen(view.option.paidSen)} of ${formatSen(view.option.limitSen)}`}
                </span>
              )}
            </>
          }
        />
        <div className="flex flex-wrap justify-end gap-2 px-4 pb-4 pt-2 sm:px-8">
          <Button asChild variant="secondary" size="sm">
            <Link to={`/bookings/${booking.id}`}>Open Full Booking Page</Link>
          </Button>
        </div>
      </header>
      <div className={BODY}>
        {error &&
          (error === ALREADY_ADDED ? (
            <p role="alert" className="mt-4 rounded-v2-md bg-v2-danger-bg px-4 py-3 text-[13px] text-v2-danger-fg">
              {error}
            </p>
          ) : (
            <RefreshErrorBanner message={error} onRetry={() => void load()} />
          ))}
        <div className={ROW}>
          {newOption ? (
            <OptionCard booking={booking} view={view} today={snapshot.meta.referenceDate} run={run} />
          ) : (
            <FlowCardView
              booking={booking}
              view={view}
              today={snapshot.meta.referenceDate}
              reviewer={reviewer}
              senderName={reviewer}
              signedProposalId={
                snapshot.events.find((e) => e.bookingId === id && e.kind === 'spa_signed' && e.status === 'provisional')
                  ?.id
              }
              emails={emails}
              setEmails={setEmails}
              run={run}
              summary={summary}
              onError={(caught) => setError(plain(caught))}
            />
          )}
          <div className="space-y-4">
            <WidgetCard title="Banks" meta={view.banks.length || undefined} index={1}>
              <BankList banks={view.banks} />
            </WidgetCard>
            {view.option && (
              <OptionPanel bookingId={id} option={view.option} today={snapshot.meta.referenceDate} run={run} />
            )}
          </div>
        </div>
        {/* Full width, as the Booking Journey sits on the case page. A closed booking has no next step. */}
        {view.card.id !== 'closed' && (
          <WidgetCard title="Progress" index={2} className="gap-1.5 px-4 py-2 sm:px-6">
            <ProgressLine
              step={emails ? 'banks' : newOption ? 'option' : view.progressStep}
              withOption={Boolean(view.option) || newOption}
            />
          </WidgetCard>
        )}
        <div className={ROW}>
          <MortarDidThis items={view.didThis} />
          <PapersStatusBar
            title="Papers"
            index={4}
            className="xl:col-start-2"
            papers={paperItems(papers)}
            footer={
              // The Do This Now card already offers Copy Message while the papers are missing: one button, not two.
              !view.actions.some((entry) => entry.id === 'copy_message') && (
                <CopyMissing
                  booking={booking}
                  missing={papers.filter((paper) => paper.state === 'needed').map((paper) => paper.document)}
                />
              )
            }
          />
        </div>
      </div>
    </>
  )
}

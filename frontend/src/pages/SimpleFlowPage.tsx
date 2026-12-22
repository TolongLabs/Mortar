/**
 * The simple booking page (`/bookings/:id/flow`): one Do This Now card from papers to a signed SPA, a progress line,
 * the papers, the banks and the last three things Mortar did, in the case page's shell. It sits beside the current booking page, which is
 * unchanged. The server decides the card and the actions this person may take, and the page asks again whenever the
 * snapshot shows a change on this booking.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { formatRm } from '@/components/case/format'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { paperItems } from '@/components/case-v2/UsualPapersCard'
import { CopyMissing } from '@/components/flow/CopyMissing'
import { FlowCardView } from '@/components/flow/FlowCardView'
import { MortarDidThis } from '@/components/flow/MortarDidThis'
import { BankList } from '@/components/flow/BankList'
import { ProgressLine } from '@/components/flow/ProgressLine'
import { Button } from '@/components/ui/button'
import { WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { everyBankerNamed, fetchFlowView, type FlowView } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { PERSONA_STAFF, usualPapers, type UsualPaper } from '@mortar/core'
import { usePersona } from '@/lib/persona'

// The case page's shell: the hero 8 px in, cards 32 px in, two columns from xl.
const ROW = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.07fr)_minmax(0,1fr)]'
const BODY = 'space-y-4 px-4 pb-10 sm:px-8'
const HERO =
  'max-lg:[&_h1]:text-[42px] max-lg:[&_h1]:leading-[1.05] max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_h1]:w-full max-sm:[&_h1]:whitespace-normal max-sm:[&_h1]:text-[32px] max-sm:[&>div]:inset-x-4 max-sm:[&>div:last-child>div]:flex-wrap max-sm:[&>div:last-child>div]:gap-2 max-sm:[&_dl]:gap-3'

const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

/** One page per booking: a new id starts with a clean view, error and forms. */
export function SimpleFlowPage() {
  const { id = '' } = useParams()
  return <FlowPage key={id} id={id} />
}

/** How long a failed background load waits before it tries again. */
const RETRY_MS = 5000

function FlowPage({ id }: { id: string }) {
  const { snapshot, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  const [view, setView] = useState<FlowView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [emails, setEmails] = useState(false)
  // `?email=1` is Today's Check And Send: the first load opens the email screen, if the card's button would.
  const [params, setParams] = useSearchParams()
  const wantsEmails = useRef(params.has('email'))
  useEffect(() => {
    if (!params.has('email')) return
    params.delete('email')
    setParams(params, { replace: true })
  }, [params, setParams])

  // Requests are numbered so that an answer older than the one on screen is dropped.
  const asked = useRef(0)
  const shown = useRef(0)
  /** Background loads that failed in a row; each of the first three is tried again after a short wait. */
  const [failures, setFailures] = useState(0)
  /** A quiet load is a background one: if it fails, the page stays as it was. */
  const load = useCallback(
    (quiet = false) => {
      const mine = ++asked.current
      return fetchFlowView(id).then(
        (next) => {
          if (mine < shown.current) return
          shown.current = mine
          setView(next)
          setLoaded(true)
          setFailures(0)
          if (!wantsEmails.current) return
          wantsEmails.current = false
          setEmails(next.actions.some((a) => a.id === 'review_drafts') && everyBankerNamed(next.banks))
        },
        (caught) => {
          if (mine < shown.current) return
          if (quiet) return setFailures((count) => count + 1)
          setError(plain(caught))
          setLoaded(true)
        }
      )
    },
    [id]
  )
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => {
    if (failures === 0 || failures > 3) return
    const timer = setTimeout(() => void load(true), RETRY_MS)
    return () => clearTimeout(timer)
  }, [failures, load])

  // What the snapshot holds about this booking. A filed paper arrives as a new event, so it changes this.
  const about = useMemo(
    () =>
      snapshot
        ? JSON.stringify([
            snapshot.bookings.filter((entry) => entry.id === id),
            snapshot.applications.filter((entry) => entry.bookingId === id),
            snapshot.events.filter((entry) => entry.bookingId === id),
            snapshot.tasks.filter((entry) => entry.bookingId === id)
          ])
        : undefined,
    [snapshot, id]
  )
  const seen = useRef(about)
  useEffect(() => {
    const before = seen.current
    seen.current = about
    // The first snapshot counts too: it can hold a paper filed after the page asked for its view.
    if (before !== about) void load(true)
  }, [about, load])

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
        {error && <RefreshErrorBanner message={error} onRetry={() => void load()} />}
        <div className={ROW}>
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
          <WidgetCard title="Banks" meta={view.banks.length || undefined} index={1}>
            <BankList banks={view.banks} />
          </WidgetCard>
        </div>
        {/* Full width, as the Booking Journey sits on the case page. A closed booking has no next step. */}
        {view.card.id !== 'closed' && (
          <WidgetCard title="Progress" index={2} className="gap-1.5 px-4 py-2 sm:px-6">
            <ProgressLine step={emails ? 'banks' : view.progressStep} />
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

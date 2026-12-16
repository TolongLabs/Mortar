import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Plus, Send, XCircle } from 'lucide-react'
import {
  PERSONA_STAFF,
  usualPapers,
  type BuyerSignals,
  type CaseSummary,
  type LoanApplication,
  type Snapshot
} from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { fetchSignals } from '@/lib/api'
import { AddMenu } from '@/components/layout/AddMenu'
import { AddMessageForm } from '@/components/bookings/AddMessageForm'
import { bookingJourney } from '@/components/bookings/bookingJourney'
import { CaseActionSheet, type CaseAction } from '@/components/bookings/CaseActionSheet'
import { CaseHistory, type HistoryTrack } from '@/components/bookings/CaseHistory'
import { readingsToReview } from '@/components/bookings/MessagesPanel'
import { PlaybooksPanel } from '@/components/bookings/PlaybooksPanel'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { formatRm } from '@/components/case/format'
import { AssignedTeam } from '@/components/case-v2/AssignedTeam'
import { BanksLine } from '@/components/case-v2/BanksLine'
import { CloseCaseDialog } from '@/components/case-v2/CloseCaseDialog'
import { PassToDialog } from '@/components/case-v2/PassToDialog'
import { CaseFacts } from '@/components/case-v2/CaseFacts'
import { LoanReadinessCard } from '@/components/case-v2/LoanReadinessCard'
import { CasePager, caseNeighbors } from '@/components/case-v2/CasePager'
import { CaseTimeline } from '@/components/case-v2/CaseTimeline'
import { NextStepCard, type CaseHolder } from '@/components/case-v2/NextStepCard'
import { StageTracker } from '@/components/case-v2/StageTracker'
import { UsualPapersCard } from '@/components/case-v2/UsualPapersCard'
import { Button } from '@/components/ui/button'
import { Disclosure } from '@/components/ui/Disclosure'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { doubtChip } from '@/components/case/SignalChips'
import { cn } from '@/lib/utils'
import { useTour } from '@/tour/TourProvider'

const ROW = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.07fr)_minmax(0,1fr)]'
// Cards sit 32 px in from the content shell, as on every other page (the hero sits 8 px in).
const BODY = 'space-y-4 px-4 pb-10 sm:px-8'
// A card shown inside a fold loses its own frame and title: the fold's header already names it.
const EMBED =
  '[&_.shadow-v2-card]:border-0 [&_.shadow-v2-card]:bg-transparent [&_.shadow-v2-card]:p-0 [&_.shadow-v2-card]:shadow-none [&_.shadow-v2-card>header>h2]:sr-only [&_.shadow-v2-card>header>span]:hidden'
type FoldId = 'doubts' | 'journey' | 'timeline' | 'team' | 'readiness' | 'facts'
const HERO =
  'max-lg:[&_h1]:text-[42px] max-lg:[&_h1]:leading-[1.05] max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_h1]:w-full max-sm:[&_h1]:whitespace-normal max-sm:[&_h1]:text-[32px] max-sm:[&>div]:inset-x-4 max-sm:[&>div:last-child>div]:flex-wrap max-sm:[&>div:last-child>div]:gap-2 max-sm:[&_dl]:gap-3'

export function BookingDetailPage() {
  const { id } = useParams()
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const page = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  // Set when this desk has just passed the case on: if the refreshed snapshot no longer shows it, go to the list.
  const justPassed = useRef(false)

  // A layout effect, so it runs before the timeline scrolls to a reading the link asked for.
  useLayoutEffect(() => {
    page.current?.closest('[data-content-shell]')?.scrollTo?.({ top: 0 })
  }, [id])

  const booking = snapshot?.bookings.find((entry) => entry.id === id)
  const summary = cases.find((entry) => entry.bookingId === id)
  const shownId = booking && summary ? booking.id : null

  useEffect(() => {
    if (!justPassed.current || !snapshot) return
    justPassed.current = false
    if (!shownId) navigate('/bookings')
  }, [snapshot, shownId, navigate])

  // The case remounts per booking, so a keyboard user who pressed Next or Previous Case loses focus to the page body.
  // Give it to the new case's heading instead, without scrolling.
  useEffect(() => {
    if (!shownId || (document.activeElement && document.activeElement !== document.body)) return
    const heading = page.current?.querySelector<HTMLElement>('h1')
    if (!heading) return
    heading.tabIndex = -1
    // A focus target, not a control: no ring, and no browser default outline over the hero image.
    heading.classList.add('outline-none')
    heading.focus({ preventScroll: true })
  }, [shownId])
  return (
    <div ref={page} className="flex min-h-full flex-col text-v2-text">
      {snapshot && booking && summary ? (
        <CaseContent
          key={booking.id}
          booking={booking}
          summary={summary}
          snapshot={snapshot}
          cases={cases}
          onRefresh={refresh}
          onPassed={() => {
            justPassed.current = true
          }}
          error={error}
        />
      ) : (
        <CasePageState
          id={id}
          loading={!snapshot && (loading || !error)}
          error={!snapshot ? error : null}
          onRetry={refresh}
        />
      )}
    </div>
  )
}

function CaseContent({
  booking,
  summary,
  snapshot,
  cases,
  onRefresh,
  onPassed,
  error
}: {
  booking: Snapshot['bookings'][number]
  summary: CaseSummary
  snapshot: Snapshot
  cases: CaseSummary[]
  onRefresh: () => Promise<void>
  /** Runs when this desk has passed the case on, before the snapshot is re-read. */
  onPassed: () => void
  error: string | null
}) {
  const id = booking.id
  const { persona, profile } = usePersona()
  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name
  const referenceDate = snapshot.meta.referenceDate
  const [params, setParams] = useSearchParams()
  const [refreshKey, setRefreshKey] = useState(0)
  const [fetchedSignals, setFetchedSignals] = useState<BuyerSignals | null>(null)
  const [signalsLoading, setSignalsLoading] = useState(true)
  const [closing, setClosing] = useState(false)
  const [passing, setPassing] = useState(false)
  const [panel, setPanel] = useState<CaseAction | null>(null)
  const [reviewRequest, setReviewRequest] = useState(() => Number(params.get('view') === 'messages'))
  const opener = useRef<HTMLElement | null>(null)
  const addUpdate = useRef<HTMLButtonElement>(null)
  const nextStep = useRef<HTMLElement>(null)
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const handled = useRef<string | null>(null)
  const historyOpener = useRef<HTMLElement | null>(null)
  const applications = snapshot.applications.filter((entry) => entry.bookingId === id)
  const events = snapshot.events.filter((entry) => entry.bookingId === id)
  const messages = snapshot.messages.filter((entry) => entry.bookingId === id)
  const tasks = snapshot.tasks.filter((entry) => entry.bookingId === id)
  const extractions = new Map(snapshot.extractions.map((entry) => [entry.messageId, entry]))
  const hasBuyerMessages = messages.some((message) => message.senderRole === 'buyer')
  const signals = fetchedSignals ?? snapshot.signals.find((entry) => entry.bookingId === id) ?? null
  const suggestion = snapshot.nextActions.find((entry) => entry.bookingId === id)
  const hasReading = readingsToReview(messages, extractions, events) > 0
  // Every fold starts closed, except the ones a link or a waiting reading points at.
  const [openFolds, setOpenFolds] = useState<ReadonlySet<FoldId>>(() => {
    const view = params.get('view')
    const open = new Set<FoldId>()
    if (view === 'messages' || hasReading) open.add('timeline')
    if (view === 'tasks') open.add('facts')
    return open
  })
  const setFold = useCallback(
    (fold: FoldId, open: boolean) =>
      setOpenFolds((current) => {
        if (current.has(fold) === open) return current
        const next = new Set(current)
        if (open) next.add(fold)
        else next.delete(fold)
        return next
      }),
    []
  )
  const foldProps = (fold: FoldId) => ({
    open: openFolds.has(fold),
    onOpenChange: (open: boolean) => setFold(fold, open)
  })
  // The guided tour opens the fold its step points into.
  const { openFold } = useTour()
  // A link followed while the page is open (the same booking, a new ?view=) opens its fold too.
  const view = params.get('view')
  const [seenView, setSeenView] = useState(view)
  if (view !== seenView) {
    setSeenView(view)
    if (view === 'messages') setFold('timeline', true)
    if (view === 'tasks') setFold('facts', true)
  }
  const [seenFold, setSeenFold] = useState<typeof openFold>(null)
  if (openFold !== seenFold) {
    setSeenFold(openFold)
    if (openFold) setFold(openFold, true)
  }
  const papers = usualPapers(booking, summary, events)
  const compact = persona === 'manager' || persona === 'legal-admin'
  const model = bookingJourney({ booking, summary, events, applications, referenceDate })
  const canRecord = summary.stage !== 'cancelled' && summary.stage !== 'lapsed'
  // A disbursed sale is finished: its unit is sold, so there is no case left to close.
  const canClose = canRecord && summary.stage !== 'disbursed'
  const neighbors = caseNeighbors(cases, summary, persona)

  const onChanged = useCallback(async () => {
    await onRefresh()
    setRefreshKey((key) => key + 1)
  }, [onRefresh])
  // A confirmed reading can change the next step, so the page goes to it rather than staying on the timeline.
  // One try only: a refresh that failed leaves the old step, and a later one must not pull the reader away.
  const confirmedShows = events.some((event) => event.id === confirmed && event.status === 'confirmed')
  useEffect(() => {
    if (!confirmed || handled.current === confirmed) return
    handled.current = confirmed
    if (!confirmedShows) return
    nextStep.current?.focus({ preventScroll: true })
    nextStep.current?.scrollIntoView?.({ block: 'center' })
  }, [confirmed, confirmedShows])
  const task = useWaitingOnTask(booking, summary, referenceDate, onChanged, suggestion)
  const liveBanks = summary.applications.filter(
    (entry) => entry.status === 'submitted' || entry.status === 'documents_pending'
  )
  const holder = describeHolder(task.ball.holder, booking.legalFirm, liveBanks, applications)

  useEffect(() => {
    if (!hasBuyerMessages) return
    let current = true
    fetchSignals(id)
      .then((result) => {
        if (current) setFetchedSignals(result)
      })
      .catch(() => {})
      .finally(() => {
        if (current) setSignalsLoading(false)
      })
    return () => {
      current = false
    }
  }, [id, hasBuyerMessages, refreshKey, snapshot])

  const openPanel = (action: CaseAction) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPanel(action)
  }
  const closePanel = () => setPanel(null)
  const panelOpener = () => (opener.current?.isConnected ? opener.current : addUpdate.current)
  const addMessage = params.get('add') === 'message'
  const action = addMessage ? 'message' : panel
  if (addMessage && panel !== 'message') setPanel('message')
  useEffect(() => {
    if (!addMessage) return
    opener.current = addUpdate.current
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        next.delete('add')
        return next
      },
      { replace: true }
    )
  }, [addMessage, setParams])

  const showHistory = (track: HistoryTrack | null) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (track) next.set('view', 'history')
        else next.delete('view')
        if (track && track !== 'all') next.set('track', track)
        else next.delete('track')
        return next
      },
      { replace: true }
    )
  const openHistory = (track: HistoryTrack) => {
    historyOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    showHistory(track)
  }
  const track = params.get('track')
  const record = canRecord ? () => openPanel('record') : undefined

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
              <span>{booking.unit}</span>
              {persona === 'manager' && <> · {formatRm(booking.priceRm)}</>}
            </>
          }
          action={
            hasReading
              ? {
                  label: 'Review Reading',
                  onClick: () => {
                    setFold('timeline', true)
                    setReviewRequest((request) => request + 1)
                  }
                }
              : undefined
          }
        />
        <div className="flex flex-wrap justify-end gap-2 px-4 pb-4 pt-2 sm:px-8">
          {canClose && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setPassing(true)} aria-haspopup="dialog">
              <Send aria-hidden="true" className="size-4" /> Pass To
            </Button>
          )}
          {canClose && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => setClosing(true)}
              aria-haspopup="dialog"
            >
              <XCircle aria-hidden="true" className="size-4" /> Close Case
            </Button>
          )}
          <AddMenu bookingId={id} persona={persona} align="end">
            <Button ref={addUpdate} type="button" data-tour="case-message" variant="secondary" size="sm">
              <Plus aria-hidden="true" className="size-4" /> Add Update
            </Button>
          </AddMenu>
        </div>
      </header>
      <div className={BODY}>
        {error && <RefreshErrorBanner onRetry={() => void onRefresh()} />}
        <NextStepCard
          ref={nextStep}
          readings={readingsToReview(messages, extractions, events)}
          booking={booking}
          summary={summary}
          applications={applications}
          task={task}
          holder={holder}
          onRecord={record}
          onGuidance={() => openPanel('guidance')}
          papers={papers}
          signals={signals}
        />
        <BanksLine summary={summary} />
        <UsualPapersCard papers={papers} compact={compact} />
        <section aria-label="More" className={cn(CARD, 'px-6 py-1', EMBED)}>
          {persona === 'legal-admin' && doubtChip(signals) && (
            <Disclosure title="Buyer Doubts" {...foldProps('doubts')}>
              <StatusPill tone={doubtChip(signals)!.tone}>{doubtChip(signals)!.label}</StatusPill>
            </Disclosure>
          )}
          <Disclosure title="Booking Journey" tour="case-journey" {...foldProps('journey')}>
            <StageTracker model={model} onLoanHistory={() => openHistory('loan')} />
          </Disclosure>
          <Disclosure title="Timeline" tour="case-timeline" {...foldProps('timeline')}>
            <CaseTimeline
              messages={messages}
              events={events}
              extractions={extractions}
              review={{
                reviewer,
                bookingDate: booking.bookingDate,
                referenceDate,
                applications,
                onChanged,
                onConfirmed: setConfirmed
              }}
              reviewRequest={reviewRequest}
              onHistory={() => openHistory('all')}
              onRecord={record}
              onPaste={() => openPanel('message')}
              unavailable={Boolean(error)}
              onRetry={() => void onRefresh()}
            />
          </Disclosure>
          <Disclosure title="Assigned Team" {...foldProps('team')}>
            <AssignedTeam booking={booking} />
          </Disclosure>
          <Disclosure title="Loan Readiness" {...foldProps('readiness')}>
            <LoanReadinessCard booking={booking} />
          </Disclosure>
          <Disclosure title="Case Facts" {...foldProps('facts')}>
            <CaseFacts
              booking={booking}
              summary={summary}
              applications={applications}
              signals={signals}
              hasBuyerMessages={hasBuyerMessages}
              signalsLoading={signalsLoading}
              tasks={tasks}
              referenceDate={referenceDate}
              documentRefreshKey={`${refreshKey}-${events.length}`}
              showTasks={params.get('view') === 'tasks'}
              onChanged={onChanged}
            />
          </Disclosure>
        </section>
      </div>
      {canClose && (
        <CloseCaseDialog
          open={closing}
          onOpenChange={setClosing}
          booking={booking}
          summary={summary}
          referenceDate={referenceDate}
          reportedBy={reviewer}
          onClosed={onChanged}
        />
      )}
      {canClose && (
        <PassToDialog
          open={passing}
          onOpenChange={setPassing}
          booking={booking}
          referenceDate={referenceDate}
          reportedBy={reviewer}
          onPassed={async () => {
            onPassed()
            await onChanged()
          }}
        />
      )}
      <CasePager id={id} {...neighbors} />
      <Dialog
        open={params.get('view') === 'history'}
        onOpenChange={(open) => {
          if (!open) showHistory(null)
        }}
      >
        <DialogContent
          className="max-w-[960px] grid-cols-1 gap-4 [@media(min-height:481px)]:flex [@media(min-height:481px)]:flex-col [@media(min-height:481px)]:overflow-hidden rounded-v2-lg border-v2-hairline bg-v2-surface motion-reduce:animate-none"
          onCloseAutoFocus={(event) => {
            if (!historyOpener.current?.isConnected) return
            event.preventDefault()
            historyOpener.current.focus()
          }}
        >
          <div className="flex shrink-0 flex-col gap-1 pr-10">
            <DialogTitle>Case History</DialogTitle>
            <DialogDescription>
              {booking.buyer.name} · {id}
            </DialogDescription>
          </div>
          <CaseHistory
            events={events}
            applications={summary.applications}
            track={track === 'loan' || track === 'sales' || track === 'legal' ? track : 'all'}
            onTrackChange={showHistory}
          />
        </DialogContent>
      </Dialog>
      <CaseActionSheet
        action={action === 'record' && !canRecord ? null : action}
        booking={booking}
        onClose={closePanel}
        opener={panelOpener}
      >
        {action === 'record' && canRecord ? (
          <RecordUpdateForm
            booking={booking}
            applications={applications}
            panel={snapshot.applications}
            summary={summary}
            referenceDate={referenceDate}
            reportedBy={reviewer}
            bare
            onRecorded={async () => {
              await onChanged()
              closePanel()
            }}
          />
        ) : action === 'message' ? (
          <AddMessageForm
            booking={booking}
            banker={applications[applications.length - 1]?.banker}
            referenceDate={referenceDate}
            bare
            onAdded={onChanged}
            applications={applications}
            reviewer={reviewer}
          />
        ) : action === 'guidance' ? (
          <PlaybooksPanel
            bookingId={id}
            summary={summary}
            playbooks={snapshot.playbooks}
            refreshKey={refreshKey}
            bare
          />
        ) : null}
      </CaseActionSheet>
    </>
  )
}

function describeHolder(
  holder: ReturnType<typeof useWaitingOnTask>['ball']['holder'],
  firm: string,
  live: CaseSummary['applications'],
  applications: LoanApplication[]
): CaseHolder | undefined {
  if (holder === 'solicitor' && firm) return { title: firm, name: firm, detail: 'Solicitor' }
  if (holder !== 'bank') return undefined
  const bank = live[0]
  if (live.length === 1 && bank) {
    const banker = applications.find((entry) => entry.id === bank.id)?.banker
    return { title: `${bank.bank}’s Decision`, detail: banker ? `${banker} · Banker` : bank.bank, name: banker }
  }
  if (live.length > 1)
    return { title: `${live.length} Banks’ Decisions`, detail: live.map((entry) => entry.bank).join(' · ') }
  return undefined
}

function CasePageState({
  id,
  loading,
  error,
  onRetry
}: {
  id?: string
  loading: boolean
  error: string | null
  onRetry: () => Promise<void>
}) {
  const placeholders = (widths: string[]) => (
    <div aria-hidden="true" className="space-y-3">
      {widths.map((width) => (
        <Skeleton key={width} className={`h-3 bg-v2-hover motion-reduce:animate-none ${width}`} />
      ))}
    </div>
  )
  return (
    <div aria-busy={loading} className="flex min-h-full flex-1 flex-col gap-6 p-2">
      <HeroCard
        image="case"
        numeral="00"
        title={loading ? 'Loading Booking' : error ? 'Booking Could Not Load' : 'Booking Not Found'}
        meta={id}
        className={HERO}
      />
      <div className={BODY}>
        {loading ? (
          <>
            <div className={ROW}>
              <WidgetCard title="Next Step">{placeholders(['w-20', 'w-2/5', 'w-1/3', 'w-1/2'])}</WidgetCard>
              <WidgetCard title="Assigned Team">{placeholders(['w-1/2', 'w-2/3', 'w-3/5'])}</WidgetCard>
            </div>
            <WidgetCard title="Booking Journey">
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-1.5 bg-v2-hover motion-reduce:animate-none" />
                ))}
              </div>
            </WidgetCard>
            <div className={ROW}>
              <WidgetCard title="Timeline">{placeholders(['w-1/3', 'w-full', 'w-3/4'])}</WidgetCard>
              <WidgetCard title="Case Facts">{placeholders(['w-1/2', 'w-2/3', 'w-3/5', 'w-3/4'])}</WidgetCard>
            </div>
          </>
        ) : (
          <WidgetCard
            title={error ? 'Timeline' : 'Bookings'}
            bodyClassName="flex flex-col items-center gap-3 pb-6 text-center"
          >
            {error ? (
              <>
                <StatusPill tone="danger">Could Not Load</StatusPill>
                <p>Could Not Load The Timeline</p>
                <p className="text-sm text-v2-text-secondary">
                  Messages and updates did not arrive. You can try again.
                </p>
                <Button type="button" variant="secondary" size="sm" onClick={() => void onRetry()}>
                  Try Again
                </Button>
              </>
            ) : (
              <>
                <p>No Booking Matches {id ?? 'This Reference'}.</p>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/bookings">Back To Bookings</Link>
                </Button>
              </>
            )}
          </WidgetCard>
        )}
      </div>
      {id && (loading || error) && <CasePager id={id} />}
    </div>
  )
}

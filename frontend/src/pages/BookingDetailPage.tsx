import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Copy, MoreHorizontal, Plus, Send, XCircle } from 'lucide-react'
import {
  PERSONA_STAFF,
  usualPapers,
  followUpDraft,
  type BuyerSignals,
  nextAction,
  pickOffer,
  type CaseSummary,
  type IsoDate,
  type LoanApplication,
  type Snapshot
} from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { instructionFor } from '@/components/case-v2/chooseInstruction'
import { fetchSignals, fetchTellContext, type TellContext } from '@/lib/api'
import { AddMenu } from '@/components/layout/AddMenu'
import { AddMessageForm } from '@/components/bookings/AddMessageForm'
import { bookingJourney } from '@/components/bookings/bookingJourney'
import { CaseActionSheet, type CaseAction } from '@/components/bookings/CaseActionSheet'
import { CaseHistory, type HistoryTrack } from '@/components/bookings/CaseHistory'
import { readingsToReview } from '@/components/bookings/MessagesPanel'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { BALL_HOLDER_LABELS } from '@/components/case/ball'
import { formatDate, formatRm } from '@/components/case/format'
import { AssignedTeam } from '@/components/case-v2/AssignedTeam'
import { CloseCaseDialog } from '@/components/case-v2/CloseCaseDialog'
import { CopyMessageDialog } from '@/components/case-v2/CopyMessageDialog'
import { PassToDialog } from '@/components/case-v2/PassToDialog'
import { CaseFacts } from '@/components/case-v2/CaseFacts'
import { LoanReadinessCard } from '@/components/case-v2/LoanReadinessCard'
import { CasePager, caseNeighbors } from '@/components/case-v2/CasePager'
import { CaseMessages } from '@/components/case-v2/CaseMessages'
import { CaseTimeline } from '@/components/case-v2/CaseTimeline'
import { NextStepCard, type CaseHolder } from '@/components/case-v2/NextStepCard'
import { UsualPapersCard } from '@/components/case-v2/UsualPapersCard'
import { StageTracker } from '@/components/case-v2/StageTracker'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/DropdownMenu'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'

const ROW = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.07fr)_minmax(0,1fr)]'
// Cards sit 32 px in from the content shell, as on every other page (the hero sits 8 px in).
const BODY = 'space-y-4 px-4 pb-10 sm:px-8'
const HERO =
  'h-auto min-h-[200px] flex flex-col justify-between gap-6 px-7 py-6 ' +
  // The two text rows sit in the flow, above the photo and its scrim, so the card grows with a long name.
  '[&>div:nth-child(n+3)]:relative [&>div:nth-child(n+3)]:inset-auto [&>div:nth-child(n+3)]:z-10 [&>div:nth-child(3)]:h-auto ' +
  'max-lg:[&_h1]:text-[42px] max-lg:[&_h1]:leading-[1.05] [&_h1]:flex-1 [&_h1]:overflow-visible [&_h1]:whitespace-normal [&_h1]:wrap-anywhere ' +
  'max-sm:justify-end max-sm:gap-2 max-sm:px-4 max-sm:py-5 max-sm:[&>div:nth-child(3)]:order-2 max-sm:[&>div:nth-child(4)]:order-1 ' +
  'max-sm:[&>div:last-child]:flex-col max-sm:[&>div:last-child]:items-start max-sm:[&>div:last-child]:gap-3 max-sm:[&_h1]:w-full max-sm:[&_h1]:text-[32px] ' +
  'max-sm:[&>div:last-child>div]:flex-wrap max-sm:[&>div:last-child>div]:gap-2 max-sm:[&_dl]:gap-3 max-sm:[&_p]:whitespace-normal'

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
  const [copying, setCopying] = useState(false)
  const [asking, setAsking] = useState(false)
  const passTo = useRef<HTMLButtonElement>(null)
  const askOpener = useRef<HTMLElement | null>(null)
  const [tell, setTell] = useState<TellContext | null>(null)
  // The key whose offers and bankers have been read (or could not be); a new case or refresh is not ready until it settles.
  const [tellSettled, setTellSettled] = useState('')
  const [recordKind, setRecordKind] = useState<'buyer_contacted'>()
  const [panel, setPanel] = useState<CaseAction | null>(null)
  // While Record An Update is saving or Mortar AI is reading its note, the panel refuses to close.
  const [formSaving, setFormSaving] = useState(false)
  /** The message Record An Update was opened from, if any. */
  const [recordedFrom, setRecordedFrom] = useState<string>()
  const [reviewRequest, setReviewRequest] = useState(() => Number(params.get('view') === 'messages'))
  const opener = useRef<HTMLElement | null>(null)
  const addUpdate = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLButtonElement>(null)
  const nextStep = useRef<HTMLElement>(null)
  const [confirmed, setConfirmed] = useState<string | null>(null)
  /** A reading is open for review, so its Confirm is the coral button. */
  const [reviewing, setReviewing] = useState(false)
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
  const model = bookingJourney({ booking, summary, events, applications, referenceDate })
  const papers = usualPapers(booking, summary, events)
  const canRecord = summary.stage !== 'cancelled' && summary.stage !== 'lapsed'
  // A disbursed sale is finished: its unit is sold, so there is no case left to close.
  const canClose = canRecord && summary.stage !== 'disbursed'
  const canCopy = followUpDraft({ booking, summary, applications }, 'en') !== null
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
  // The loan offer on the table and the bankers: what the summary does not hold. A failed read leaves them out.
  useEffect(() => {
    let current = true
    Promise.resolve()
      .then(() => fetchTellContext())
      .then((result) => current && setTell(result))
      .catch(() => undefined)
      .finally(() => current && setTellSettled(`${id}:${refreshKey}`))
    return () => {
      current = false
    }
  }, [id, refreshKey])
  const offer = pickOffer(tell?.offers[id] ?? [], referenceDate as IsoDate)
  const facts = { offerAcceptBy: offer?.acceptBy ?? null, offerBank: offer?.bank ?? null, bankers: tell?.bankers?.[id] }
  // What the person is told to do now, the same choice the card shows; the update panel's "Now" line reads it.
  const nowInstruction = instructionFor(
    task.next.waitingOnNobody ? null : nextAction(summary, booking, referenceDate as IsoDate, facts),
    task.next.alternativeStep,
    suggestion?.action.confidence,
    booking,
    summary
  ).todo
  // What the buyer actually said: the confirmed concern's note, else the message it came from.
  const concernEvent = events
    .filter((e) => e.status === 'confirmed' && e.kind === 'buyer_hesitant')
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0]
  const saidFull = (
    summary.buyerConcernNote ??
    concernEvent?.note ??
    messages.find((m) => m.id === concernEvent?.messageId)?.body ??
    ''
  ).trim()
  const said = saidFull.length > 200 ? `${saidFull.slice(0, 197).trimEnd()}...` : saidFull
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
    setFormSaving(false)
    setPanel(action)
  }
  const askPapers = () => {
    askOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAsking(true)
  }
  const closePanel = () => {
    setFormSaving(false)
    setPanel(null)
  }
  const menuOpener = () => more.current ?? addUpdate.current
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
  const recordFrom = (messageId?: string, kind?: 'buyer_contacted') => {
    setRecordedFrom(messageId)
    setRecordKind(kind)
    openPanel('record')
  }
  const record = canRecord ? () => recordFrom() : undefined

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
              <span>{booking.unit}</span> · {booking.project} · {formatRm(booking.priceRm)} · Booked{' '}
              {formatDate(booking.bookingDate)}
            </>
          }
          stats={[
            { value: model.ageDays, label: model.ageDays === 1 ? 'day since booking' : 'days since booking' },
            {
              value:
                holder && task.ball.holder === 'bank'
                  ? liveBanks.length === 1
                    ? liveBanks[0]?.bank
                    : `${liveBanks.length} Banks`
                  : task.ball.holder
                    ? BALL_HOLDER_LABELS[task.ball.holder]
                    : 'Nobody',
              label: 'waiting on'
            }
          ]}
          action={
            reviewing
              ? undefined
              : hasReading
                ? { label: 'Review Reading', onClick: () => setReviewRequest((request) => request + 1) }
                : undefined
          }
        />
        <div className="flex flex-wrap justify-end gap-2 px-4 pb-4 pt-2 sm:px-8">
          {/* First, so More and Pass To stay side by side. */}
          <Button asChild variant="secondary" size="sm">
            <Link to={`/bookings/${id}/flow`}>Open Simple View</Link>
          </Button>
          {(persona === 'sales-admin' || persona === 'manager') && (
            <Button asChild variant="secondary" size="sm">
              <Link to={`/bookings/${id}/flow?option=new`}>Record Option Deposit</Link>
            </Button>
          )}
          {(canClose || canCopy) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={more}
                  type="button"
                  data-tour={canCopy ? 'case-more' : undefined}
                  variant="secondary"
                  size="sm"
                >
                  <MoreHorizontal aria-hidden="true" className="size-4" /> More
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} aria-label="More">
                {canCopy && (
                  <DropdownMenuItem onSelect={() => setCopying(true)}>
                    <Copy aria-hidden="true" /> Copy Message
                  </DropdownMenuItem>
                )}
                {canClose && (
                  <DropdownMenuItem data-variant="destructive" onSelect={() => setClosing(true)}>
                    <XCircle aria-hidden="true" /> Close Case
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {canClose && (
            <Button ref={passTo} type="button" variant="secondary" size="sm" onClick={() => setPassing(true)}>
              <Send aria-hidden="true" className="size-4" /> Pass To
            </Button>
          )}
          <AddMenu bookingId={id} persona={persona} onRecord={record} align="end">
            <Button ref={addUpdate} type="button" data-tour="case-message" variant="secondary" size="sm">
              <Plus aria-hidden="true" className="size-4" /> Add Update
            </Button>
          </AddMenu>
        </div>
      </header>
      <div className={BODY}>
        {error && <RefreshErrorBanner onRetry={() => void onRefresh()} />}
        <div className={ROW}>
          <NextStepCard
            ref={nextStep}
            readings={readingsToReview(messages, extractions, events)}
            reviewing={reviewing}
            said={said || undefined}
            factsReady={tellSettled === `${id}:${refreshKey}`}
            suggestionConfidence={suggestion?.action.confidence}
            signals={signals}
            booking={booking}
            summary={summary}
            task={task}
            holder={holder}
            referenceDate={referenceDate}
            facts={facts}
            onRecordCall={canRecord ? () => recordFrom(undefined, 'buyer_contacted') : undefined}
            onRecordUpdate={canRecord ? () => recordFrom() : undefined}
          />
          <AssignedTeam booking={booking} />
        </div>
        <StageTracker model={model} onLoanHistory={() => openHistory('loan')} />
        <div className={ROW}>
          <CaseTimeline
            bookingId={booking.id}
            messages={messages}
            events={events}
            extractions={extractions}
            review={{
              reviewer,
              bookingDate: booking.bookingDate,
              referenceDate,
              applications,
              summary,
              onChanged,
              onConfirmed: setConfirmed
            }}
            reviewRequest={reviewRequest}
            onReviewing={setReviewing}
            onHistory={() => openHistory('all')}
            onRecord={canRecord ? recordFrom : undefined}
            onPaste={() => openPanel('message')}
            unavailable={Boolean(error)}
            onRetry={() => void onRefresh()}
          />
          {/* The facts column: Loan Readiness above Case Facts, both beside the taller timeline. */}
          <div className="grid min-w-0 content-start gap-4 self-start">
            <UsualPapersCard
              papers={papers}
              onAsk={persona === 'sales-admin' || persona === 'loan-admin' ? askPapers : undefined}
            />
            <LoanReadinessCard booking={booking} />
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
          </div>
        </div>
      </div>
      {canClose && (
        <CloseCaseDialog
          open={closing}
          onOpenChange={setClosing}
          returnFocusTo={menuOpener}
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
          returnFocusTo={() => passTo.current}
          booking={booking}
          referenceDate={referenceDate}
          reportedBy={reviewer}
          onPassed={async () => {
            onPassed()
            await onChanged()
          }}
        />
      )}
      {canCopy && (
        <CopyMessageDialog
          open={copying}
          onOpenChange={setCopying}
          returnFocusTo={menuOpener}
          booking={booking}
          summary={summary}
          applications={applications}
        />
      )}
      <CopyMessageDialog
        open={asking}
        onOpenChange={setAsking}
        returnFocusTo={() => askOpener.current}
        papers={papers.filter((paper) => paper.state === 'needed').map((paper) => paper.document)}
        booking={booking}
        summary={summary}
        applications={applications}
      />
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
            messages={
              <CaseMessages
                messages={messages}
                extractions={extractions}
                events={events}
                review={{ reviewer, onChanged }}
              />
            }
          />
        </DialogContent>
      </Dialog>
      <CaseActionSheet
        action={action === 'record' && !canRecord ? null : action}
        booking={booking}
        onClose={closePanel}
        closeBlocked={action === 'record' && formSaving}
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
            messageId={recordedFrom}
            initialKind={recordKind}
            assist={{
              owner: { role: task.ownerRole, name: task.owner },
              nowSentence: nowInstruction?.sentence
            }}
            bare
            onSavingChange={setFormSaving}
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
            onRecord={canRecord ? recordFrom : undefined}
            applications={applications}
            reviewer={reviewer}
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

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Copy, ListPlus, Plus, Send, XCircle } from 'lucide-react'
import {
  bookingJourney,
  callName,
  DEMO_PROFILES,
  PERSONA_STAFF,
  usualPapers,
  followUpDraft,
  type BuyerSignals,
  nextAction,
  pickOffer,
  type CaseSummary,
  type FlowCardId,
  type IsoDate,
  type Snapshot,
  type UsualPaper
} from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { instructionFor } from '@/components/case-v2/chooseInstruction'
import { fetchSignals, fetchTellContext, uploadDocument, type TellContext } from '@/lib/api'
import { AddMenu } from '@/components/layout/AddMenu'
import { AddMessageForm } from '@/components/bookings/AddMessageForm'
import { CaseActionSheet, type CaseAction } from '@/components/bookings/CaseActionSheet'
import { CaseHistory, type HistoryTrack } from '@/components/bookings/CaseHistory'
import { RecordUpdateForm } from '@/components/bookings/RecordUpdateForm'
import { useWaitingOnTask } from '@/components/bookings/WaitingOn'
import { formatDate, formatRm } from '@/components/case/format'
import { CloseCaseDialog } from '@/components/case-v2/CloseCaseDialog'
import { CopyMessageDialog } from '@/components/case-v2/CopyMessageDialog'
import { PassToDialog } from '@/components/case-v2/PassToDialog'
import { CaseDetails, type DetailId } from '@/components/case-v2/CaseDetails'
import { CaseMessages } from '@/components/case-v2/CaseMessages'
import { CaseHero } from '@/components/case-v2/CaseHero'
import { caseNeighbors } from '@/components/case-v2/CasePager'
import { hasLooked, lastLook, markLooked } from '@/components/case-v2/caseVisits'
import { CheckStep, type ToCheck } from '@/components/case-v2/CheckStep'
import { happened } from '@/components/case-v2/happened'
import { JourneyLine } from '@/components/case-v2/JourneyLine'
import { pickStep } from '@/components/case-v2/pickStep'
import { StepCard, type StepOwner } from '@/components/case-v2/StepCard'
import { TellStep } from '@/components/case-v2/TellStep'
import { isOwn, itemsToCheck, kindOf, stripWords } from '@/components/case-v2/toCheck'
import { useCompact, type CaseTab } from '@/components/case-v2/useCompact'
import { usePageDrop } from '@/components/case-v2/usePageDrop'
import { WhatHappened } from '@/components/case-v2/WhatHappened'
import { FlowCardView } from '@/components/flow/FlowCardView'
import { useFlowView } from '@/components/flow/useFlowView'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/DropdownMenu'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import '@/components/case-v2/case.css'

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
    <div ref={page} className="h-full overflow-hidden text-v2-text">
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
  const shell = useRef<HTMLDivElement>(null)
  const flow = useFlowView(id)
  const askOpener = useRef<HTMLElement | null>(null)
  const [tell, setTell] = useState<TellContext | null>(null)
  // The key whose offers and bankers have been read (or could not be); a new case or refresh is not ready until it settles.
  const [tellSettled, setTellSettled] = useState('')
  const settledOnce = tellSettled !== ''
  const [recordKind, setRecordKind] = useState<'buyer_contacted'>()
  const [panel, setPanel] = useState<CaseAction | null>(null)
  // While Record An Update is saving or Mortar AI is reading its note, the panel refuses to close.
  const [formSaving, setFormSaving] = useState(false)
  /** The message Record An Update was opened from, if any. */
  const [recordedFrom, setRecordedFrom] = useState<string>()
  const opener = useRef<HTMLElement | null>(null)
  const addUpdate = useRef<HTMLButtonElement>(null)
  const more = useRef<HTMLButtonElement>(null)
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
  const model = bookingJourney({ booking, summary, events, applications, referenceDate })
  // A cash buyer with no bank needs only the IC copy, which the usual papers leave out, so the flow's own list stands.
  const cashOnly = booking.financing === 'cash' && applications.length === 0
  const papers: UsualPaper[] =
    cashOnly && flow.view
      ? flow.view.papers.map(({ document, onFile }) => ({ document, state: onFile ? 'on_file' : 'needed', banks: [] }))
      : usualPapers(booking, summary, events)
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
  }, [confirmed, confirmedShows])
  const task = useWaitingOnTask(booking, summary, referenceDate, onChanged, suggestion)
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
  const { todo: nowInstruction, aiWins } = instructionFor(
    task.next.waitingOnNobody ? null : nextAction(summary, booking, referenceDate as IsoDate, facts),
    task.next.alternativeStep,
    suggestion?.action.confidence,
    booking,
    summary
  )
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

  const toCheck = itemsToCheck({ messages, events, extractions })
  // What came in after the page opened waits behind a strip, so the card never changes under the person's hand.
  const [opened] = useState(() => new Set(toCheck.map((item) => item.id)))
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set())
  const held = toCheck.filter((item) => !opened.has(item.id) && !asked.has(item.id) && !isOwn(item, reviewer))
  const ready = toCheck.filter((item) => !held.includes(item))
  const { view, loaded, error: flowError, emails, setEmails, run, load, fail } = flow
  // The offer card settles an approval from one of its own banks. An approval from any other bank needs its own check.
  const offered = new Set(view?.offers.filter((offer) => view.card.offerIds.includes(offer.id)).map((o) => o.bank))
  const isOffered = (item: ToCheck) => {
    const { applicationId } = item.kind === 'reading' ? item.proposal : item.event
    const bank = applications.find((entry) => entry.id === applicationId)?.bank
    return kindOf(item) === 'loan_approved' && (!bank || offered.has(bank))
  }
  const sourceWith = (item: ToCheck | undefined) =>
    view
      ? pickStep({
          waiting: item ? (isOffered(item) ? 'approval' : 'other') : null,
          card: view.card.id,
          concern: summary.buyerConcern,
          todo: nowInstruction
        })
      : item
        ? ('check' as const)
        : ('tell' as const)
  const waits = (item: ToCheck) => sourceWith(item) === 'check'
  const checks = ready.filter(waits)
  const [first] = checks
  // The bank emails stay open until the person closes them, whatever the booking does meanwhile.
  const source = emails && view ? 'flow' : sourceWith(first)
  const strip = source !== 'check' ? held.find(waits) : undefined

  // The visit starts from this person's last look and stays fixed while the page is open.
  const [since] = useState(() => lastLook(profile.id, id, new Date().toISOString()))
  const [firstLook] = useState(() => !hasLooked(profile.id, id))
  const story = happened({
    events,
    messages,
    applications,
    waiting: new Set(toCheck.filter((item) => item.kind === 'reading').map((item) => item.id)),
    since,
    firstLook,
    viewer: reviewer
  })
  const newest = story.reduce(
    (last, item) => (Date.parse(item.arrivedAt) > Date.parse(last) ? item.arrivedAt : last),
    since
  )
  useEffect(() => {
    const now = new Date().toISOString()
    markLooked(profile.id, id, Date.parse(newest) > Date.parse(now) ? now : newest)
  }, [profile.id, id, newest])

  const [reading, setReading] = useState(false)
  const takesFiles =
    view?.actions.some((a) => ['drop_papers', 'send_more_papers', 'drop_signed_spa'].includes(a.id)) ?? false
  const addFiles = async (files: FileList) => {
    setReading(true)
    await run(async () => {
      for (const file of Array.from(files)) await uploadDocument(file)
    })
    setReading(false)
  }
  const dropping = usePageDrop(shell, takesFiles && !reading, (files) => void addFiles(files))
  const [detail, setDetail] = useState<DetailId | null>(params.get('view') === 'tasks' ? 'tasks' : null)
  const compact = useCompact(shell)
  const [picked, setPicked] = useState<CaseTab>('step')
  // With room for the step above the tabs, only the two lists take turns.
  const tab = !compact && picked === 'step' ? 'happened' : picked

  // Adds the step the card shows, so when Mortar AI's move won, the task is that move and not the rule's.
  const followUp = aiWins
    ? { label: task.alternativeLabel, onClick: task.addAlternative, done: task.alternativeAdded }
    : task.addDefault || task.added
      ? { label: task.primaryLabel, onClick: task.addDefault, done: task.added }
      : null
  const cannotFollowUp = task.adding !== null || followUp?.done === true || !followUp?.onClick
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={more} type="button" data-tour="case-more" variant="secondary" size="sm">
          More
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} aria-label="More" className="w-[300px] max-w-[calc(100vw-2rem)]">
        {canClose && (
          <DropdownMenuItem onSelect={() => setPassing(true)}>
            <Send aria-hidden="true" /> Pass To
          </DropdownMenuItem>
        )}
        {canCopy && (
          <DropdownMenuItem onSelect={() => setCopying(true)}>
            <Copy aria-hidden="true" /> Copy Message
          </DropdownMenuItem>
        )}
        {followUp && (
          <DropdownMenuItem className="items-start" disabled={cannotFollowUp} onSelect={() => followUp.onClick?.()}>
            <ListPlus aria-hidden="true" />
            <span className="grid min-w-0 flex-1 gap-0.5 wrap-anywhere">
              {followUp.label}
              {/* The card shows another step, so the menu says which one the task is for, and whose idea it is. */}
              {source !== 'tell' && nowInstruction && (
                <span className="text-[12px] leading-4 font-normal text-v2-text-secondary">
                  {nowInstruction.sentence} {aiWins && `${nowInstruction.why}.`}
                </span>
              )}
            </span>
          </DropdownMenuItem>
        )}
        {canClose && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-variant="destructive" onSelect={() => setClosing(true)}>
              <XCircle aria-hidden="true" /> Close Case
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const hasMenu = canClose || canCopy || followUp !== null
  const frame = { more: hasMenu ? menu : undefined, ref: nextStep }
  const owner = task.next.waitingOnNobody
    ? null
    : { name: task.owner, role: task.ownerRole, mine: persona !== 'manager' && task.owner === reviewer }
  const step = (): ReactNode => {
    // The skeleton stays until every fact the card is chosen from is in, so the card never changes after it shows.
    if (!loaded || !settledOnce) return <StepSkeleton />
    if (source === 'check' && first)
      return (
        <CheckStep
          key={first.id}
          item={first}
          others={checks.length - 1}
          applications={applications}
          reviewer={reviewer}
          bookingDate={booking.bookingDate}
          referenceDate={referenceDate}
          onChanged={onChanged}
          onConfirmed={setConfirmed}
          frame={frame}
        />
      )
    if (source === 'flow' && view)
      return (
        <FlowCardView
          booking={booking}
          view={view}
          today={referenceDate}
          reviewer={reviewer}
          senderName={reviewer}
          signedProposalId={events.find((e) => e.kind === 'spa_signed' && e.status === 'provisional')?.id}
          summary={summary}
          emails={emails}
          setEmails={setEmails}
          run={run}
          onError={fail}
          error={flowError}
          stepRef={nextStep}
          owner={flowOwner(view.card.id, booking, reviewer)}
          more={frame.more}
          reading={reading}
          onFiles={(files) => void addFiles(files)}
          onRecord={record}
          onFinancing={() => setDetail('risk')}
        />
      )
    if (nowInstruction && nowInstruction.kind !== 'none')
      return (
        <TellStep
          bookingId={id}
          action={nowInstruction}
          owner={owner}
          firstName={callName(booking.buyer.name) || 'Buyer'}
          said={nowInstruction.whyKind === 'buyer_doubt' ? said || undefined : undefined}
          saidBy={booking.buyer.name}
          ready={tellSettled === `${id}:${refreshKey}`}
          hint={takesFiles ? 'Got the offer letter? Drop it anywhere on this page.' : undefined}
          onRecordCall={canRecord ? () => recordFrom(undefined, 'buyer_contacted') : undefined}
          onRecordUpdate={record}
          task={persona === 'manager' && followUp ? { ...followUp, busy: cannotFollowUp } : null}
          frame={frame}
        />
      )
    return (
      <StepCard
        {...frame}
        headline="Could Not Load The Next Step"
        sub="The rest of the booking is here. You can try again."
        actions={
          <Button type="button" variant="secondary" onClick={() => void load()}>
            Try Again
          </Button>
        }
      />
    )
  }

  return (
    <>
      <div ref={shell} className="case-page h-full min-h-0">
        <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-2 pb-3 sm:gap-4 sm:pb-5">
          <CaseHero
            id={id}
            title={booking.buyer.name}
            meta={`${booking.unit} · ${booking.project} · ${formatRm(booking.priceRm)} · Booked ${formatDate(booking.bookingDate)}`}
            {...neighbors}
          />
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-1 sm:gap-4 sm:px-6">
            <JourneyLine model={model} onLoanHistory={() => openHistory('loan')} />
            {error && <RefreshErrorBanner onRetry={() => void onRefresh()} />}
            {flowError && !error && <RefreshErrorBanner message={flowError} onRetry={() => void run(async () => {})} />}
            {strip && (
              <div
                role="status"
                className="flex shrink-0 items-center gap-3 rounded-v2-lg bg-v2-tint-lavender py-2 pr-2 pl-4 text-[14px] leading-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
              >
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-v2-data-purple" />
                <span className="min-w-0 flex-1 truncate font-medium">{stripWords(strip)}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAsked(new Set([...asked, ...held.map((item) => item.id)]))
                    // The strip is gone with the press, so the keyboard carries on from the card it brought up.
                    requestAnimationFrame(() => nextStep.current?.focus())
                  }}
                >
                  Check It
                </Button>
              </div>
            )}
            <div className="case-grid" data-tab={tab} data-compact={compact || undefined}>
              <div data-area="step" className="flex min-h-0 min-w-0 flex-col *:min-h-0">
                {step()}
              </div>
              <div data-area="tabs" role="group" aria-label="Show" className="flex gap-1 rounded-full bg-v2-hover p-1">
                {(compact ? (['step', 'happened', 'details'] as const) : (['happened', 'details'] as const)).map(
                  (name) => (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={tab === name}
                      onClick={() => setPicked(name)}
                      className={cn(
                        'h-8 flex-auto rounded-full px-1 text-[13px] whitespace-nowrap leading-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-v2-focus',
                        tab === name ? 'bg-v2-surface shadow-v2-card' : 'text-v2-text-secondary'
                      )}
                    >
                      {TAB_LABELS[name]}
                    </button>
                  )
                )}
              </div>
              <div data-area="happened" className="flex min-h-0 min-w-0 flex-col">
                <WhatHappened
                  bookingId={id}
                  items={story}
                  applications={applications}
                  today={referenceDate}
                  onAll={events.length > 0 || messages.length > 0 ? () => openHistory('all') : undefined}
                  add={
                    <AddMenu bookingId={id} persona={persona} onRecord={record} align="end">
                      <Button ref={addUpdate} type="button" data-tour="case-message" variant="secondary" size="sm">
                        <Plus aria-hidden="true" className="size-4" /> Add Update
                      </Button>
                    </AddMenu>
                  }
                />
              </div>
              <div data-area="details" className="flex min-h-0 min-w-0 flex-col">
                <CaseDetails
                  booking={booking}
                  summary={summary}
                  applications={applications}
                  papers={papers}
                  signals={signals}
                  hasBuyerMessages={hasBuyerMessages}
                  signalsLoading={signalsLoading}
                  tasks={tasks}
                  referenceDate={referenceDate}
                  documentRefreshKey={`${refreshKey}-${events.length}`}
                  open={detail}
                  onOpen={setDetail}
                  onAskPapers={persona === 'sales-admin' || persona === 'loan-admin' ? askPapers : undefined}
                  onChanged={onChanged}
                />
              </div>
            </div>
          </div>
        </div>
        {dropping && (
          <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-v2-overlay-modal backdrop-blur-[6px]">
            <p className="rounded-v2-lg bg-v2-surface px-6 py-4 text-[17px] leading-6 font-medium shadow-v2-overlay">
              Drop The Files To Add Them
            </p>
          </div>
        )}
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
          returnFocusTo={menuOpener}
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
      <Dialog
        open={params.get('view') === 'history'}
        onOpenChange={(open) => {
          if (!open) showHistory(null)
        }}
      >
        <DialogContent
          className="max-w-[960px] grid-cols-1 gap-4 [@media(min-height:481px)]:flex [@media(min-height:481px)]:h-[min(calc(100dvh-2rem),800px)] [@media(min-height:481px)]:flex-col [@media(min-height:481px)]:overflow-hidden rounded-v2-lg border-v2-hairline bg-v2-surface motion-reduce:animate-none"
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

/** The desk whose step a flow card is. A card with no one to act, or the Manager's own, has no owner to name. */
function flowOwner(card: FlowCardId, booking: Snapshot['bookings'][number], reviewer: string): StepOwner | null {
  const own = (name: string | undefined, role: StepOwner['role']) =>
    name ? { name, role, mine: name === reviewer } : null
  switch (card) {
    case 'waiting_for_banks':
    case 'waiting_for_all_offers':
    case 'says_no_manager':
    case 'says_no_waiting':
    case 'signed':
    case 'closed':
      return null
    case 'spa_review':
    case 'spa_with_legal':
      return own(DEMO_PROFILES.find((p) => p.persona === 'legal-admin')?.name, 'legal')
    case 'sent_back':
    case 'pick_signing_date':
    case 'awaiting_signed_spa':
    case 'confirm_signed':
      return own(booking.salesOwner, 'sales_admin')
    default:
      return own(booking.loanOwner, 'loan_admin')
  }
}

const TAB_LABELS = { step: 'Next Step', happened: 'What Happened', details: 'Details' }

function StepSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading The Next Step" className={cn(CARD, 'space-y-4 px-4 py-4 sm:px-6')}>
      {['h-5 w-28', 'h-8 w-2/3', 'h-4 w-1/2', 'h-9 w-52 rounded-full'].map((size) => (
        <Skeleton key={size} className={`bg-v2-hover motion-reduce:animate-none ${size}`} />
      ))}
    </section>
  )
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
  const bars = (widths: string[]) =>
    widths.map((width) => <Skeleton key={width} className={`h-4 bg-v2-hover motion-reduce:animate-none ${width}`} />)
  return (
    <div aria-busy={loading} className="case-page h-full min-h-0">
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-2 pb-3 sm:gap-4 sm:pb-5">
        <CaseHero
          id={id}
          title={loading ? 'Loading Booking' : error ? 'Booking Could Not Load' : 'Booking Not Found'}
        />
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-1 sm:gap-4 sm:px-6">
          {loading ? (
            <>
              <div aria-hidden="true" className="grid shrink-0 grid-cols-5 gap-2 pb-6">
                {Array.from({ length: 5 }, (_, index) => (
                  <Skeleton key={index} className="h-1.5 bg-v2-hover motion-reduce:animate-none" />
                ))}
              </div>
              <div aria-hidden="true" className="case-grid" data-tab="happened">
                <div data-area="step">
                  <StepSkeleton />
                </div>
                <div data-area="happened" className={cn(CARD, 'flex-col gap-4 p-6')}>
                  {bars(['w-1/3', 'w-full', 'w-3/4', 'w-5/6'])}
                </div>
                <div data-area="details" className={cn(CARD, 'flex-col gap-4 p-6')}>
                  {bars(['w-1/2', 'w-full', 'w-11/12', 'w-4/5'])}
                </div>
              </div>
            </>
          ) : (
            <section className={cn(CARD, 'flex flex-col items-start gap-3 p-6 text-[15px] leading-[22px]')}>
              <p>
                {error
                  ? 'The booking did not arrive. You can try again.'
                  : `No Booking Matches ${id ?? 'This Reference'}.`}
              </p>
              {error ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => void onRetry()}>
                  Try Again
                </Button>
              ) : (
                <Button asChild variant="secondary" size="sm">
                  <Link to="/bookings">Back To Bookings</Link>
                </Button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

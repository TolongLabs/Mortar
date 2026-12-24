/** The turns of one chat, with the answer being written, for the modal and the page. */
import { useCallback, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { AskAction, AskContext, Booking, DocumentKind } from '@mortar/core'
import { todayInMalaysia } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { postTask, type AssistantBlock } from '@/lib/api'
import { addDays, ownerName, taskTitle } from '@/components/chase/chase'
import { StatusPill as V2StatusPill } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'
import { Button } from '@/components/ui/button'
import { AnswerActions } from './AnswerActions'
import { AnswerText } from './AnswerText'
import { BankEmailBlock } from './BankEmailBlock'
import { blockKey } from './blockKey'
import { BuyerMessageBlock } from './BuyerMessageBlock'
import { AnalysisBlock, BookingProgressBlock, ForecastChartBlock } from './DrawingBlock'
import { DiagramBlock, heardDiagram } from './DiagramBlock'
import { DocumentBlock, heardDocument } from './DocumentBlock'
import { FiguresBlock, heardFigures } from './FiguresBlock'
import { NextStepBlock } from './NextStepBlock'
import { readableAnswer } from './parseAnswer'
import { CitedBookings, NamedBookings } from './CitedBookings'
import { ProjectionBlock } from './ProjectionBlock'
import { ProposalCard } from './ProposalCard'
import { ReadingBlock } from './ReadingBlock'
import { SuggestionChips } from './SuggestionChips'
import { ThreadAskBlock } from './ThreadAskBlock'
import { WhatIfBlock, heardWhatIf } from './WhatIfBlock'
import type { Chat, ChatSessions, Turn } from './chatSessions'

/** Tasks Ask raises fall due in two days: soon, without claiming an urgency it cannot judge. */
const DUE_IN_DAYS = 2

const NO_ANSWER = "Mortar's bookings do not hold the answer to that. Here is what it can answer."

/** One mark and one line, naming the check being run. */
function Waiting({ check }: { check?: string }) {
  return (
    // As tall as the answer's first line, which takes its place.
    <p
      data-waiting=""
      className="flex min-h-[26px] items-center gap-2 text-[13px] leading-[18px] text-v2-text-secondary"
    >
      <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-v2-accent motion-safe:animate-pulse" />
      {check ?? 'Reading Your Question'}
    </p>
  )
}

/** Shown while a saved thread is loading or after it failed to load, shared by the page and Ask. */
export function ThreadStatus({
  loading,
  failed,
  retrying,
  busy,
  onRetry
}: {
  loading: boolean
  failed: boolean
  retrying: boolean
  busy: boolean
  onRetry: () => void
}) {
  return (
    <>
      {loading && (
        <p role="status" className="text-[13px] leading-[18px] text-v2-text-secondary">
          Loading Thread
        </p>
      )}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-[14px] leading-5 text-v2-text">
          <p>Could not load this thread.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={busy}
            aria-disabled={retrying}
            onClick={onRetry}
          >
            {retrying ? 'Loading' : 'Try Again'}
          </Button>
        </div>
      )}
    </>
  )
}

/**
 * What to ask next, under the newest answer. They arrive a moment after it, so one line is kept for them from the start
 * and nothing above moves when they come.
 */
function FollowUps({ turn, onAsk }: { turn: Turn; onAsk: (question: string) => void }) {
  const reduce = useReducedMotion()
  const { suggestions = [], restored } = turn
  if (suggestions.length === 0) return restored ? null : <div aria-hidden="true" className="h-9 shrink-0" />
  return (
    <motion.div
      role="group"
      aria-label="Suggested Questions"
      initial={restored ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0.12 : 0.2 }}
    >
      <SuggestionChips
        questions={suggestions.map((question) => ({ id: question, question }))}
        onAsk={onAsk}
        icons={false}
        start
      />
    </motion.div>
  )
}

function Block({
  block,
  live,
  onThread,
  onNavigate
}: {
  block: AssistantBlock
  live?: boolean
  onThread?: (bookingId: string) => void
  onNavigate?: () => void
}) {
  switch (block.kind) {
    case 'buyer_message':
      return <BuyerMessageBlock block={block} />
    case 'booking_progress':
      return <BookingProgressBlock block={block} onNavigate={onNavigate} />
    case 'analysis':
      return <AnalysisBlock block={block} onNavigate={onNavigate} />
    case 'projection':
      return <ProjectionBlock block={block} onNavigate={onNavigate} />
    case 'figures':
      return <FiguresBlock block={block} onNavigate={onNavigate} />
    case 'what_if':
      return <WhatIfBlock block={block} onNavigate={onNavigate} />
    case 'diagram':
      return <DiagramBlock block={block} onNavigate={onNavigate} />
    case 'document':
      return <DocumentBlock block={block} />
    case 'forecast_chart':
      return <ForecastChartBlock block={block} onNavigate={onNavigate} />
    case 'reading':
      return <ReadingBlock block={block} live={live} onNavigate={onNavigate} />
    case 'next_step':
      return <NextStepBlock block={block} live={live} onNavigate={onNavigate} />
    case 'bank_email':
      return <BankEmailBlock block={block} onNavigate={onNavigate} />
    case 'thread_ask':
      return <ThreadAskBlock block={block} onThread={onThread} onNavigate={onNavigate} />
  }
}

/** What a screen reader hears of a finished drawing. */
function heard(block: AssistantBlock): string {
  switch (block.kind) {
    case 'buyer_message':
      return 'Message to buyer ready to copy.'
    case 'booking_progress':
      return `Booking progress shown for ${block.bookingId}.`
    case 'analysis':
    case 'projection':
      return block.takeaway
    case 'figures':
      return heardFigures(block)
    case 'what_if':
      return heardWhatIf(block)
    case 'diagram':
      return heardDiagram(block)
    case 'document':
      return heardDocument(block)
    case 'forecast_chart':
      return block.supported ? 'Forecast chart shown.' : 'Forecast note shown.'
    case 'reading':
      return 'The message and what Mortar AI read in it are shown.'
    case 'next_step':
      return block.sentence
    case 'bank_email':
      return 'The bank email is shown.'
    case 'thread_ask':
      return block.status === 'answered'
        ? `The thread for ${block.bookingId} answered.`
        : `The thread for ${block.bookingId} could not answer.`
  }
}

export function ChatThread({
  chat,
  sessions,
  context,
  onAsk,
  onRetry,
  citedBeside,
  after,
  onThread,
  onNavigate,
  readOnly
}: {
  chat: Chat
  sessions: ChatSessions
  context: AskContext | null
  /** Asks one of the follow-up questions under the newest answer. */
  onAsk: (question: string) => void
  /** Asks a turn's question again, as a new turn. */
  onRetry: (turn: Turn) => void
  /** The bookings the answers named are listed beside the thread, so an answer only says them to a screen reader. */
  citedBeside?: boolean
  /** Shown under the newest answer, inside its turn. */
  after?: ReactNode
  /** Opens a booking's thread from the card of a question put to it. */
  onThread?: (bookingId: string) => void
  onNavigate?: () => void
  /** An earlier day: nothing is asked again. */
  readOnly?: boolean
}) {
  const { snapshot, refresh } = useSnapshot()
  const [working, setWorking] = useState(false)
  // The announcer says a copy, then falls silent until the next question, so the answer is not read again.
  const [said, setSaid] = useState<{ turns: number; text: string }>()
  const reduceMotion = useReducedMotion()
  const { turns } = chat
  const onCopied = useCallback(
    (copied: boolean) =>
      setSaid((last) => (copied ? { turns: turns.length, text: 'Copied' } : last && { ...last, text: '' })),
    [turns.length]
  )
  const thinking = chat.pending !== null
  // The turn being written sits in the same list under the same key, so finishing does not remount it.
  const shown = chat.pending ? [...turns, chat.pending] : turns

  // A screen reader hears an answer once, when it is finished or stopped, and not as it is written. Answers already
  // there when the thread opened are not read out.
  const [opened, setOpened] = useState(turns.length)
  // Past midnight Today starts again with fewer turns than it had.
  if (turns.length < opened) setOpened(turns.length)
  const newestTurn = !thinking && turns.length > opened ? turns[turns.length - 1] : undefined
  const last = newestTurn?.restored ? undefined : newestTurn
  const spoken = readableAnswer(last?.answer?.text ?? last?.reply?.text ?? '', last?.stopped)
  // The log is not live, so a new proposal card is heard here too. A stopped turn has none.
  const waiting = (last?.actions ?? []).map((a) => `${a.summary.replace(/\.$/, '')}. Waiting For Your Approval`)
  const ready = (last?.blocks ?? []).map(heard)
  const announced = !last
    ? ''
    : last.stopped
      ? `${spoken} Stopped`.trim()
      : last.failed
        ? 'Failed'
        : [spoken || (ready.length > 0 ? '' : NO_ANSWER), ...ready, ...waiting].filter(Boolean).join(' ')

  const bookings = new Map<string, Booking>((snapshot?.bookings ?? []).map((b) => [b.id, b]))
  const today = snapshot?.meta.referenceDate ?? todayInMalaysia()

  const runAction = useCallback(
    async (turnId: number, action: AskAction) => {
      if (!snapshot) return
      const bookings = new Map<string, Booking>(snapshot.bookings.map((b) => [b.id, b]))
      // `POST /api/tasks` mints a fresh id every call, so a second click would
      // duplicate. Skip anything already on the list for this action.
      const queued = new Set(
        snapshot.tasks.filter((t) => t.status === 'open' && t.action === action.action).map((t) => t.bookingId)
      )
      const todo = action.bookingIds.filter((id) => !queued.has(id))
      sessions.markActed(chat.id, turnId)
      if (todo.length === 0) {
        notify.info("Those Are Already On Today's List.")
        return
      }
      setWorking(true)
      let done = 0
      // One at a time: the server re-derives every case per write, and a
      // sequential run can report exactly how far it got.
      for (const bookingId of todo) {
        const booking = bookings.get(bookingId)
        if (!booking) continue
        const document: DocumentKind | undefined = context?.cases.find((c) => c.bookingId === bookingId)
          ?.outstandingDocuments[0]
        try {
          await postTask({
            bookingId,
            action: action.action,
            title: taskTitle(action.action, booking, document),
            ownerRole: action.ownerRole,
            ownerName: ownerName(action.ownerRole, booking),
            dueOn: addDays(snapshot.meta.referenceDate, DUE_IN_DAYS),
            // `origin` records who proposed the task, and only a scripted
            // answer offers one: a task the panel raises from it is Jev's, in
            // the same shape as a chase card's. A model answer suggests a next
            // step in words, and a person acts on it themselves.
            origin: 'jev'
          })
          done += 1
        } catch {
          // Counted below: one failure must not abandon the rest.
        }
      }
      setWorking(false)
      if (done === todo.length)
        notify.success(`${done} Added To Today.`, { href: todo.length === 1 ? `/bookings/${todo[0]}` : '/bookings' })
      else if (done > 0) notify.warning(`${done} of ${todo.length} Added. Try The Rest Again.`)
      else notify.error('Could Not Add Those To Today.')
      if (done > 0) await refresh()
    },
    [snapshot, context, refresh, sessions, chat.id]
  )

  return (
    <div
      role="log"
      aria-label="Chat with Mortar AI"
      aria-live="off"
      aria-busy={thinking}
      className="flex flex-col gap-[26px]"
    >
      <p role="status" data-announcer="" className="sr-only">
        {said?.turns === turns.length ? said.text : announced}
      </p>
      {shown.map((turn) => {
        const text = turn.answer?.text ?? turn.reply?.text
        const citations = turn.answer?.citations ?? turn.reply?.citations ?? []
        const newest = !thinking && turn.id === turns.length - 1
        return (
          <motion.div
            key={turn.id}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
            data-turn=""
            data-pending={turn.live ? '' : undefined}
            // Jump To Latest lands here.
            tabIndex={-1}
            className="flex flex-col gap-[26px] rounded-v2-lg outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            <h2 className="sr-only">Question {turn.id + 1}</h2>
            {turn.withheld ? (
              <p className="v2-body text-v2-text-secondary">This answer names a booking you can no longer open.</p>
            ) : (
              <p className="max-w-full self-end rounded-[22px] bg-v2-hover px-4 py-2.5 text-[15px] leading-6 text-v2-text [overflow-wrap:anywhere]">
                {turn.question}
              </p>
            )}
            {turn.withheld ? null : turn.live && !text && !turn.blocks?.length ? (
              <Waiting check={turn.tools[turn.tools.length - 1]} />
            ) : (
              <div data-tour={turn.live ? undefined : 'ask-answer'} className="flex min-w-0 flex-col gap-4">
                {/* The line stays over the words while they arrive, as long as there is a check to name. A drawing
                    that comes before any word waits under it, so the first word moves nothing. */}
                {turn.live && (turn.tools.length > 0 || !text) && <Waiting check={turn.tools[turn.tools.length - 1]} />}
                {text ? (
                  <AnswerText
                    text={text}
                    partial={turn.live || turn.stopped}
                    fresh={turn.fresh}
                    linkable={citations}
                    onNavigate={onNavigate}
                  />
                ) : (
                  !turn.stopped &&
                  !turn.failed &&
                  !turn.blocks?.length && <p className="v2-body text-v2-text-secondary">{NO_ANSWER}</p>
                )}
                {turn.stopped && <p className="text-[12px] leading-4 text-v2-text-secondary">Stopped</p>}
                {turn.failed && <p className="text-[12px] leading-4 text-v2-text-secondary">Failed</p>}
                {!turn.live && !turn.restored && !turn.stopped && !turn.withheld && turn.kept === false && (
                  <p className="text-[12px] leading-4 text-v2-text-secondary">Not Saved</p>
                )}
                {turn.blocks?.map((block) => (
                  <Block
                    key={blockKey(block)}
                    block={block}
                    live={turn.live}
                    onThread={onThread}
                    onNavigate={onNavigate}
                  />
                ))}
                {turn.actions?.map((action) => (
                  <ProposalCard
                    key={action.id}
                    action={action}
                    unit={bookings.get(action.bookingId)?.unit}
                    today={today}
                    decision={chat.decisions[action.id]}
                    due={chat.due[action.id]}
                    // The next question ends a proposal, on a restored card too.
                    stale={thinking || turn.id !== turns.length - 1}
                    onChangeDue={(dueOn) => void sessions.changeDue(chat.id, action.id, dueOn)}
                    onDecide={(decision) =>
                      void sessions.decide(
                        chat.id,
                        action.id,
                        decision,
                        refresh,
                        action.kind === 'propose_add_task' ? action.dueOn : undefined
                      )
                    }
                    onNavigate={onNavigate}
                  />
                ))}
                {!turn.live && (
                  <>
                    {citedBeside ? (
                      <NamedBookings ids={citations} bookings={bookings} />
                    ) : (
                      <CitedBookings ids={citations} bookings={bookings} onNavigate={onNavigate} />
                    )}
                    {text && turn.reply?.action && !turn.acted && (
                      <div className="flex flex-wrap items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={working}
                          onClick={() => {
                            const action = turn.reply?.action
                            if (action) void runAction(turn.id, action)
                          }}
                          className="h-8 shrink-0 rounded-full bg-v2-surface px-3 text-[12px] font-medium leading-4 text-v2-text hover:bg-v2-hover"
                        >
                          {working ? 'Adding…' : turn.reply.action.label}
                        </Button>
                        <p className="text-[12px] leading-4 text-v2-text-secondary">
                          Adds {turn.reply.action.bookingIds.length}{' '}
                          {turn.reply.action.bookingIds.length === 1 ? 'task' : 'tasks'} to your Overview. Nothing is
                          sent.
                        </p>
                      </div>
                    )}
                    {turn.reply?.action && turn.acted && (
                      <V2StatusPill tone="positive">On Today&apos;s List</V2StatusPill>
                    )}
                    <AnswerActions
                      text={readableAnswer(text ?? '', turn.stopped)}
                      source={text ?? ''}
                      partial={turn.stopped}
                      onCopied={onCopied}
                      onRetry={newest && !readOnly ? () => onRetry(turn) : undefined}
                      notes={[
                        ...(text && turn.source === 'scripted' ? ['Counted From Your Bookings'] : []),
                        ...(text && newest ? ['Check Before Acting'] : [])
                      ]}
                    />
                  </>
                )}
              </div>
            )}
            {newest && turn.source === 'assistant' && !turn.stopped && !turn.failed && !readOnly && (
              <FollowUps turn={turn} onAsk={onAsk} />
            )}
            {turn === shown[shown.length - 1] && after}
          </motion.div>
        )
      })}
    </div>
  )
}

/** The turns of one chat, with the answer being written, for the modal and the page. */
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, ChevronDown, ChevronRight, CircleCheck, RefreshCw } from 'lucide-react'
import type { AskAction, AskContext, Booking, DocumentKind } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { postTask } from '@/lib/api'
import { addDays, ownerName, taskTitle } from '@/components/chase/chase'
import { StatusPill as V2StatusPill } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { BookingCard } from './BookingCard'
import { MascotTile } from './Mascot'
import { ProposalCard } from './ProposalCard'
import type { Chat, ChatSessions } from './chatSessions'

/** Tasks Ask raises fall due in two days: soon, without claiming an urgency it cannot judge. */
const DUE_IN_DAYS = 2

/** The BK ids inside an answer, each already a link to its case. */
function Citations({ ids, onNavigate }: { ids: string[]; onNavigate?: () => void }) {
  if (ids.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-medium leading-4 text-v2-text-secondary">Bookings Cited</p>
      <div className="flex flex-wrap gap-1.5">
        {ids.map((id) => (
          <Link
            key={id}
            to={`/bookings/${id}`}
            onClick={onNavigate}
            className="inline-flex items-center gap-1 rounded-full border border-v2-hairline bg-v2-surface px-2.5 py-1 font-v2-mono text-[13px] font-medium leading-[18px] text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            {id}
            <ArrowUpRight aria-hidden="true" className="size-3 shrink-0 text-v2-text-muted" />
          </Link>
        ))}
      </div>
    </div>
  )
}

export function ChatThread({
  chat,
  sessions,
  context,
  onAsk,
  onNavigate,
  bookingCards = false
}: {
  chat: Chat
  sessions: ChatSessions
  context: AskContext | null
  onAsk: (question: string) => void
  onNavigate?: () => void
  /** The page draws each cited booking as a card; the modal keeps its chips. */
  bookingCards?: boolean
}) {
  const { snapshot, refresh } = useSnapshot()
  const [working, setWorking] = useState(false)
  const [expandedTools, setExpandedTools] = useState<ReadonlySet<number>>(new Set())
  const reduceMotion = useReducedMotion()
  const { turns } = chat
  const thinking = chat.pending !== null
  const bookings = new Map<string, Booking>((snapshot?.bookings ?? []).map((b) => [b.id, b]))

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
    <div role="log" aria-label="Chat with Mortar AI" aria-busy={thinking} className="flex flex-col gap-4">
      {turns.map((turn) => {
        const text = turn.answer?.text ?? turn.reply?.text
        const citations = turn.answer?.citations ?? turn.reply?.citations ?? []
        return (
          <motion.div
            key={turn.id}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
            data-turn=""
            className="flex flex-col gap-4"
          >
            <h2 className="sr-only">Question {turn.id + 1}</h2>
            <p className="max-w-full self-end rounded-v2-lg bg-v2-hover px-4 py-2 text-[15px] leading-[22px] text-v2-text [overflow-wrap:anywhere]">
              {turn.question}
            </p>
            <div data-tour="ask-answer" className="flex flex-col gap-3 rounded-v2-lg bg-v2-tint-lavender p-4">
              <div className="flex items-center gap-2">
                <MascotTile tile={24} image={18} />
                <p className="text-[14px] font-medium leading-5 text-v2-text">Mortar AI</p>
                <span className="min-w-0 flex-1" />
                {text &&
                  (turn.source === 'scripted' ? (
                    <V2StatusPill tone="neutral">Counted From Your Bookings</V2StatusPill>
                  ) : (
                    <V2StatusPill tone="neutral">From Mortar&apos;s Data</V2StatusPill>
                  ))}
              </div>
              {text ? (
                <>
                  {turn.tools.length > 0 && (
                    <div className="flex flex-col items-start gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-expanded={expandedTools.has(turn.id)}
                        className="h-auto gap-1 rounded-full p-0 text-[12px] font-normal leading-4 text-v2-text-secondary hover:bg-transparent hover:text-v2-text"
                        onClick={() =>
                          setExpandedTools((prev) => {
                            const next = new Set(prev)
                            if (next.has(turn.id)) next.delete(turn.id)
                            else next.add(turn.id)
                            return next
                          })
                        }
                      >
                        {expandedTools.has(turn.id) ? (
                          <ChevronDown className="size-3" />
                        ) : (
                          <ChevronRight className="size-3" />
                        )}
                        {turn.tools.length} {turn.tools.length === 1 ? 'check' : 'checks'} completed
                      </Button>
                      {expandedTools.has(turn.id) && (
                        <div className="flex flex-wrap gap-1.5">
                          {turn.tools.map((tool, index) => (
                            <span
                              key={`${tool}-${index}`}
                              className="rounded-full border border-v2-hairline bg-v2-surface px-2 py-0.5 font-v2-mono text-[12px] leading-4 text-v2-text-secondary"
                            >
                              {tool}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <p className="v2-body text-v2-text [overflow-wrap:anywhere]">{text}</p>
                </>
              ) : (
                <p className="v2-body text-v2-text-secondary">
                  Mortar&apos;s bookings do not hold the answer to that. Here is what it can answer.
                </p>
              )}
              {turn.actions?.map((action) => (
                <ProposalCard
                  key={action.id}
                  action={action}
                  decision={chat.decisions[action.id]}
                  stale={thinking || turn.id !== turns.length - 1}
                  onDecide={(decision) => void sessions.decide(chat.id, action.id, decision, refresh)}
                  onNavigate={onNavigate}
                />
              ))}
              {text && (
                <>
                  {bookingCards ? (
                    // A proposal card already links its own booking.
                    citations
                      .filter((id) => !turn.actions?.some((action) => action.bookingId === id))
                      .map((id) => <BookingCard key={id} id={id} booking={bookings.get(id)} />)
                  ) : (
                    <Citations ids={citations} onNavigate={onNavigate} />
                  )}
                  {turn.reply?.action && !turn.acted && (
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
                  {turn.followUps.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {turn.followUps.map((q) => (
                        <Button
                          key={q}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onAsk(q)}
                          className="h-8 rounded-full bg-v2-surface px-3 text-[12px] font-medium leading-4 text-v2-text hover:bg-v2-hover"
                        >
                          {q}
                        </Button>
                      ))}
                    </div>
                  )}
                  <p className="border-t border-v2-hairline pt-3 text-[12px] leading-4 text-v2-text-muted">
                    {turn.source === 'scripted'
                      ? 'Counted From Your Bookings. Check Before Acting.'
                      : "From Mortar's Data. Check Before Acting."}
                  </p>
                </>
              )}
            </div>
          </motion.div>
        )
      })}

      {chat.pending && (
        <div data-pending="" className="flex flex-col gap-4">
          <p className="max-w-full self-end rounded-v2-lg bg-v2-hover px-4 py-2 text-[15px] leading-[22px] text-v2-text [overflow-wrap:anywhere]">
            {chat.pending.question}
          </p>
          <div className="flex flex-col gap-3 rounded-v2-lg bg-v2-tint-lavender p-4">
            <div className="flex items-center gap-2">
              <MascotTile tile={24} image={18} />
              <p className="text-[14px] font-medium leading-5 text-v2-text">Mortar AI</p>
              <span aria-hidden="true" className="flex items-center gap-1">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="size-1.5 rounded-full bg-v2-link"
                    animate={reduceMotion ? { opacity: 0.5 } : { opacity: [0.25, 1, 0.25] }}
                    transition={
                      reduceMotion
                        ? { duration: 0.12 }
                        : { duration: 1.2, repeat: Infinity, delay: i * 0.2, ease: 'easeInOut' }
                    }
                  />
                ))}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {chat.pending.tools.length ? (
                chat.pending.tools.map((tool, index) => {
                  const current = index === chat.pending!.tools.length - 1
                  return (
                    <p
                      key={`${tool}-${index}`}
                      className={cn(
                        'flex items-center gap-2 text-[13px] leading-[18px]',
                        current ? 'text-v2-text' : 'text-v2-text-secondary'
                      )}
                    >
                      {current ? (
                        <RefreshCw
                          aria-hidden="true"
                          className="size-4 shrink-0 text-v2-link motion-safe:animate-spin motion-safe:[animation-duration:1.6s]"
                        />
                      ) : (
                        <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-v2-positive-fg" />
                      )}
                      {tool}
                    </p>
                  )
                })
              ) : (
                <>
                  <Skeleton className="h-4 w-48 rounded-full bg-v2-hover" />
                  <Skeleton className="h-4 w-32 rounded-full bg-v2-hover" />
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

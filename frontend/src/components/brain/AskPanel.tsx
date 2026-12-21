/**
 * Ask MortarAI: the panel that answers a question about today's bookings, from
 * any app screen. The server runs a model grounded in Mortar's own data: it
 * asks for facts through read-only tools, proposes changes for approval, and cites every booking
 * it names. When no model is configured, or a call fails, the panel falls back
 * to the scripted `askBrain` answers, which count the same snapshot.
 *
 * Answers are frozen when asked. Raising a task refreshes the snapshot, and an
 * answer rewriting itself under someone mid-read is worse than a stale one.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowUp,
  ArrowUpRight,
  Ban,
  CalendarX,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Clock,
  Coins,
  FileText,
  Hourglass,
  Landmark,
  ListChecks,
  MessageCircleQuestion,
  Paperclip,
  RefreshCw,
  Scale,
  TriangleAlert,
  UserX,
  X,
  type LucideIcon
} from 'lucide-react'
import type { AskAction, AskReply, Booking, DocumentKind } from '@mortar/core'
import { askBrain, buildAskContext, suggestedQuestions } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import {
  decideAssistantAction,
  type AssistantAction,
  askAssistantStream,
  postTask,
  type AssistantImage,
  type AssistantStreamEvent
} from '@/lib/api'
import { addDays, ownerName, taskTitle } from '@/components/chase/chase'
import { formatDate } from '@/components/case/format'
import { StatusPill as V2StatusPill } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { DialogClose, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { assistantPage } from './assistantPage'

/** One exchange, frozen at the moment it was asked. */
type Turn = {
  id: number
  question: string
  /** The model answered, with the bookings it named. */
  answer: { text: string; citations: string[] } | null
  /** A scripted answer, used when the model could not be reached. */
  reply: AskReply | null
  /** Which of the two answered, so the panel says where the words came from. */
  source: 'assistant' | 'scripted'
  actions?: AssistantAction[]
  tools: string[]
  followUps: string[]
}

/** Questions offered before anything is typed, and again after one misses. */
const CHIP_LIMIT = 4

/** Tasks Ask raises fall due in two days: soon, without claiming an urgency it cannot judge. */
const DUE_IN_DAYS = 2

/** A photographed bank letter. Matched on the declared type and re-checked against the bytes. */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const ACCEPT = 'image/png,image/jpeg,image/webp'

function readableSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function Mascot({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/ai-mascot-avatar.png"
      alt=""
      aria-hidden="true"
      className="shrink-0 rounded-v2-sm bg-white object-cover"
      style={{ width: size, height: size }}
    />
  )
}

/** The mascot in its white hairline tile: 40 px in the header, 24 px in a reply card. */
function MascotTile({ tile, image }: { tile: number; image: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-v2-md border border-v2-hairline bg-v2-surface"
      style={{ width: tile, height: tile }}
    >
      <Mascot size={image} />
    </span>
  )
}

/** The BK ids inside an answer, each already a link to its case. */
function Citations({ ids, onNavigate }: { ids: string[]; onNavigate: () => void }) {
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

/** Each suggested question's icon, as the Start frame draws them; any other question takes the question mark. */
const QUESTION_ICONS: Record<string, LucideIcon> = {
  'ASK-001': Coins,
  'ASK-002': Landmark,
  'ASK-003': TriangleAlert,
  'ASK-004': FileText,
  'ASK-005': Clock,
  'ASK-006': Ban,
  'ASK-007': Hourglass,
  'ASK-008': UserX,
  'ASK-009': ListChecks,
  'ASK-010': Scale,
  'ASK-011': CalendarX
}

/** Try Asking: the desk's own questions as a 2 by 2 grid of grey tiles, each with its icon. */
function SuggestionChips({
  questions,
  onAsk
}: {
  questions: { id: string; question: string }[]
  onAsk: (question: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-medium leading-4 text-v2-text-secondary">Try Asking</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {questions.map((q) => {
          const Icon = QUESTION_ICONS[q.id] ?? MessageCircleQuestion
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onAsk(q.question)}
              className="flex min-h-[52px] w-full items-center gap-3 rounded-v2-md bg-v2-surface-muted p-3 text-left text-[14px] leading-5 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-v2-tint-lavender text-v2-link"
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">{q.question}</span>
              <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function ActionCard({
  action,
  stale,
  onNavigate,
  refresh
}: {
  action: AssistantAction
  stale: boolean
  onNavigate: () => void
  refresh: () => void
}) {
  const [state, setState] = useState<'pending' | 'saving' | 'done' | 'cancelled' | 'failed'>('pending')
  const [failure, setFailure] = useState('')
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, Date.parse(action.expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [action.expiresAt])
  async function decide(decision: 'approve' | 'cancel') {
    setState('saving')
    try {
      await decideAssistantAction(action.id, decision)
    } catch (e) {
      setFailure(e instanceof Error ? e.message : 'Could not save your decision.')
      setState('failed')
      return
    }
    setState(decision === 'approve' ? 'done' : 'cancelled')
    if (decision === 'approve') refresh()
  }
  return (
    <div
      aria-live="polite"
      className="flex flex-col gap-2 rounded-v2-md bg-v2-surface p-3 text-[14px] leading-5 text-v2-text"
    >
      <p className="break-words">Mortar AI wants to: {action.summary}</p>
      {state === 'done' ? (
        <p>
          Done ·{' '}
          <Link className="text-v2-link underline" to={`/bookings/${action.bookingId}`} onClick={onNavigate}>
            {action.bookingId}
          </Link>
        </p>
      ) : state === 'failed' ? (
        <p className="text-v2-danger-fg">{failure}</p>
      ) : state === 'cancelled' ? (
        'Cancelled'
      ) : state === 'saving' ? (
        'Saving…'
      ) : stale || expired ? (
        'Expired'
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => void decide('approve')}>
            Approve
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void decide('cancel')}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  )
}

export function AskPanel({
  onNavigate,
  bookingId,
  initialQuestion
}: {
  onNavigate: () => void
  bookingId?: string
  /** Sent as soon as the panel is ready, when a page opened it with a question. */
  initialQuestion?: string
}) {
  const { snapshot, loading, refresh } = useSnapshot()
  const { persona, profile } = usePersona()
  const [conversation, setConversation] = useState(() => crypto.randomUUID())
  const requestController = useRef<AbortController | null>(null)
  useEffect(() => () => requestController.current?.abort(), [])
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [acted, setActed] = useState<ReadonlySet<number>>(new Set())
  const [working, setWorking] = useState(false)
  const [thinking, setThinking] = useState(false)
  // The question being answered, shown above the Thinking card as the frame does.
  const [pending, setPending] = useState('')
  const [activeTools, setActiveTools] = useState<string[]>([])
  const [expandedTools, setExpandedTools] = useState<ReadonlySet<number>>(new Set())
  const [image, setImage] = useState<{ name: string; preview: string; data: AssistantImage } | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const reduceMotion = useReducedMotion()
  const { pathname } = useLocation()
  const page = useMemo(() => assistantPage(pathname), [pathname])
  const pageLabel = page?.name === 'Case' && page.bookingId ? `Case ${page.bookingId}` : page?.name

  // The shared calculated context is built once per snapshot.
  const context = useMemo(() => (snapshot ? buildAskContext(snapshot) : null), [snapshot])
  const chips = useMemo(() => suggestedQuestions(persona).slice(0, CHIP_LIMIT), [persona])

  const attach = useCallback((file: File | null) => {
    if (!file) return
    const mime = IMAGE_TYPES.find((type) => type === file.type)
    if (!mime) {
      setImageError('That File Is Not An Image. Attach A Photo Or A Scan.')
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError(`That Image Is ${readableSize(file.size)}. The Limit Is 4 MB.`)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const data = String(reader.result ?? '').split(',')[1] ?? ''
      if (data.length === 0) {
        setImageError('That Image Could Not Be Read. Try Another One.')
        return
      }
      setImageError(null)
      // The data URL the reader already produced previews the image, so nothing
      // is held in an object URL that has to be revoked.
      setImage({ name: file.name, preview: reader.result as string, data: { mimeType: mime, data } })
    }
    reader.onerror = () => setImageError('That Image Could Not Be Read. Try Another One.')
    reader.readAsDataURL(file)
  }, [])

  const dropImage = useCallback(() => {
    setImage(null)
    setImageError(null)
    if (fileRef.current) fileRef.current.value = ''
  }, [])

  /** New Chat: forget this conversation. The draft and any attached photo stay. */
  const startNewChat = useCallback(() => {
    requestController.current?.abort()
    setThinking(false)
    setActiveTools([])
    setConversation(crypto.randomUUID())
    setTurns([])
    setActed(new Set())
    setExpandedTools(new Set())
  }, [])

  const ask = useCallback(
    async (question: string) => {
      const trimmed = question.trim()
      if (!trimmed || !context || thinking) return
      setDraft('')
      const turnId = turns.length
      requestController.current?.abort()
      const controller = new AbortController()
      requestController.current = controller
      setThinking(true)
      setPending(trimmed)
      setActiveTools([])
      // The model reads the last few exchanges, so "what about the other one?"
      // still knows which one. Answers are the only text carried back; the
      // question is already in the transcript the server can see.
      const history = turns
        .slice(-6)
        .map((t) => ({ question: t.question, answer: t.answer?.text ?? t.reply?.text ?? '' }))
      let turn: Turn
      const streamed: { answer: { answer: string; citations: string[] } | null } = { answer: null }
      let streamedFollowUps: string[] = []
      const actions: AssistantAction[] = []
      const streamedTools: string[] = []
      try {
        const handleEvent = (event: AssistantStreamEvent) => {
          if (event.type === 'action') actions.push(event.action)
          if (event.type === 'tool_call') {
            streamedTools.push(event.label)
            setActiveTools((prev) => [...prev, event.label])
          }
          if (event.type === 'answer') streamed.answer = event.answer
          if (event.type === 'follow_ups') streamedFollowUps = event.questions
        }
        await askAssistantStream(
          {
            conversation,
            question: trimmed,
            persona,
            ...(bookingId ? { bookingId } : {}),
            ...(page ? { page } : {}),
            history,
            ...(image ? { image: image.data } : {})
          },
          handleEvent,
          controller.signal
        )
        const result = streamed.answer
        if (!result) throw new Error('The assistant stream ended without an answer')
        turn = {
          id: turnId,
          question: trimmed,
          answer: { text: result.answer, citations: result.citations },
          reply: null,
          source: 'assistant',
          actions,
          tools: streamedTools,
          followUps: streamedFollowUps.slice(0, CHIP_LIMIT)
        }
      } catch {
        if (controller.signal.aborted) return
        // No model key, a model that could not answer, or a dropped request.
        // The scripted answers count the same snapshot, so the panel still
        // says something true.
        const reply = askBrain(trimmed, context)
        turn = {
          id: turnId,
          question: trimmed,
          answer: null,
          reply,
          source: 'scripted',
          actions,
          tools: [],
          followUps: chips.map((chip) => chip.question)
        }
      }
      if (controller.signal.aborted) return
      setTurns((prev) => [...prev, turn])
      setThinking(false)
      setActiveTools([])
      if (image) dropImage()
    },
    [conversation, context, thinking, turns, persona, bookingId, page, image, dropImage, chips]
  )

  // A page's question is sent once, as soon as there is a context to answer from.
  const initialSent = useRef(false)
  useEffect(() => {
    if (!initialQuestion || initialSent.current || !context) return
    let cancelled = false
    queueMicrotask(() => {
      if (cancelled || initialSent.current) return
      initialSent.current = true
      void ask(initialQuestion)
    })
    return () => {
      cancelled = true
    }
  }, [initialQuestion, context, ask])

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
      setActed((prev) => new Set(prev).add(turnId))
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
    [snapshot, context, refresh]
  )

  const lastMissed = turns.length > 0 && !turns[turns.length - 1].answer && !turns[turns.length - 1].reply

  const firstName = profile?.name?.split(' ')[0]
  const hour = new Date().getHours()
  const dayPart = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const greeting = `Good ${dayPart}${firstName ? `, ${firstName}` : ''}. What do you want to know about your bookings?`
  const contextLine = [
    profile?.name,
    persona === 'manager' ? 'All Departments' : 'Your Permitted Bookings',
    snapshot ? `Data To ${formatDate(snapshot.meta.referenceDate)}` : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <DialogHeader className="shrink-0 border-b border-v2-hairline px-6 py-4">
        <div className="flex items-center gap-3">
          <MascotTile tile={40} image={28} />
          <div className="min-w-0 flex-1">
            <DialogTitle>Ask Mortar AI</DialogTitle>
            <p className="truncate font-v2-mono text-[12px] leading-4 text-v2-text-secondary">{contextLine}</p>
            <DialogDescription className="sr-only">
              Answers from Mortar&apos;s own bookings, on the desk you are working. It changes nothing until you
              approve.
            </DialogDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={startNewChat}
            className="h-9 shrink-0 rounded-full px-3 text-[14px] font-medium leading-5 text-v2-text hover:bg-v2-hover"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            New Chat
          </Button>
          <DialogClose asChild>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label="Close"
              className="shrink-0 border-v2-hairline"
            >
              <X aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
      </DialogHeader>

      {loading && !snapshot ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <div className="mx-auto w-full max-w-[640px] pt-6">
            <Skeleton className="h-40 rounded-v2-lg bg-v2-hover" />
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 pb-4 pt-6">
            {turns.map((turn) => {
              const text = turn.answer?.text ?? turn.reply?.text
              const citations = turn.answer?.citations ?? turn.reply?.citations ?? []
              return (
                <motion.div
                  key={turn.id}
                  initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
                  className="flex flex-col gap-4"
                >
                  <p className="self-end rounded-v2-lg bg-v2-hover px-4 py-2 text-[15px] leading-[22px] break-words text-v2-text">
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
                              {turn.tools.length} checks completed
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
                        <p className="v2-body break-words text-v2-text">{text}</p>
                      </>
                    ) : (
                      <p className="v2-body text-v2-text-secondary">
                        Mortar&apos;s bookings do not hold the answer to that. Here is what it can answer.
                      </p>
                    )}
                    {turn.actions?.map((action) => (
                      <ActionCard
                        key={action.id}
                        action={action}
                        stale={thinking || turn.id !== turns.length - 1}
                        refresh={refresh}
                        onNavigate={onNavigate}
                      />
                    ))}
                    {text && (
                      <>
                        <Citations ids={citations} onNavigate={onNavigate} />
                        {turn.reply?.action && !acted.has(turn.id) && (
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
                              {turn.reply.action.bookingIds.length === 1 ? 'task' : 'tasks'} to your Overview. Nothing
                              is sent.
                            </p>
                          </div>
                        )}
                        {turn.reply?.action && acted.has(turn.id) && (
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
                                onClick={() => void ask(q)}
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

            {thinking && (
              <div className="flex flex-col gap-4">
                <p className="self-end rounded-v2-lg bg-v2-hover px-4 py-2 text-[15px] leading-[22px] break-words text-v2-text">
                  {pending}
                </p>
                <div className="flex flex-col gap-3 rounded-v2-lg bg-v2-tint-lavender p-4" aria-live="polite">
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
                    {activeTools.length ? (
                      activeTools.map((tool, index) => {
                        const current = index === activeTools.length - 1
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

            {turns.length === 0 && !thinking && (
              <>
                <div className="flex flex-col items-center gap-3 pt-6 text-center">
                  <MascotTile tile={48} image={36} />
                  <p className="v2-lead max-w-[440px] text-v2-text">{greeting}</p>
                  <p className="text-[13px] leading-[18px] text-v2-text-muted">
                    Answers come from Mortar&apos;s own data. You approve each proposed change.
                  </p>
                </div>
                <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />
              </>
            )}

            {lastMissed && !thinking && <SuggestionChips questions={chips} onAsk={(q) => void ask(q)} />}
          </div>
        </div>
      )}

      <form
        className="shrink-0 px-6 pb-4 pt-3"
        onSubmit={(e) => {
          e.preventDefault()
          void ask(draft)
        }}
      >
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-2">
          {image && (
            <div className="flex items-center gap-3 rounded-v2-md border border-v2-hairline bg-v2-surface p-2">
              <img src={image.preview} alt="" className="size-10 shrink-0 rounded-v2-xs object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium leading-[18px] text-v2-text">{image.name}</p>
                <p className="text-[13px] leading-[18px] text-v2-text-muted">Ready To Send With The Next Question</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={dropImage}
                aria-label={`Remove ${image.name}`}
                className="shrink-0 rounded-full text-v2-text hover:bg-v2-hover"
              >
                <X aria-hidden="true" />
                Remove
              </Button>
            </div>
          )}

          {pageLabel && (
            <motion.span
              key={pageLabel}
              initial={reduceMotion === false ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.12 }}
              className="self-start rounded-full bg-v2-surface-muted px-2.5 py-1 font-v2-sans text-[12px] font-medium leading-4 text-v2-text-secondary"
            >
              {pageLabel}
            </motion.span>
          )}
          <div className="flex h-[72px] items-center gap-2 rounded-v2-lg border border-v2-hairline bg-v2-surface p-3 has-[input:focus-visible]:border-v2-focus">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => fileRef.current?.click()}
                    disabled={!context}
                    aria-label="Attach A Photo Or A Scan"
                    className="size-9 shrink-0 rounded-full text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text"
                  >
                    <Paperclip aria-hidden="true" className="size-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Attach A Photo Or A Scan</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about your bookings"
              aria-label="Ask about your bookings"
              disabled={!context}
              className="h-auto min-w-0 flex-1 border-0 bg-transparent px-1 text-[15px] leading-[22px] text-v2-text shadow-none placeholder:text-v2-text-muted focus:border-transparent focus:ring-0 focus-visible:shadow-none"
            />
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="submit"
                    size="icon"
                    disabled={!context || thinking || draft.trim().length === 0}
                    aria-label="Ask"
                    className="size-9 shrink-0 rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover disabled:opacity-100 disabled:bg-v2-accent disabled:text-v2-on-accent"
                  >
                    <ArrowUp aria-hidden="true" className="size-5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Ask</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          {/* The browser cannot open a file picker without one; it is the mechanism
              the Attach button triggers, never a control in its own right. */}
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => attach(e.target.files?.[0] ?? null)}
          />

          {imageError && <p className="text-[13px] leading-[18px] text-v2-danger-fg">{imageError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] leading-4 text-v2-text-muted">
            <p>Enter to send · Shift+Enter for a new line · Esc to close</p>
          </div>
        </div>
      </form>
    </>
  )
}

/**
 * The Ask Mortar AI request, answer and approve flow, shared by the dashboard's
 * modal and the Mortar AI page. A chat holds its own turns, its request in
 * flight and its decisions, so a late answer can only land in the chat that
 * asked. Chats live in memory and belong to one profile.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AskReply, AskContext, Persona } from '@mortar/core'
import { askBrain } from '@mortar/core'
import { usePersona } from '@/lib/persona'
import {
  askAssistantStream,
  decideAssistantAction,
  type AssistantAction,
  type AssistantImage,
  type AssistantPage,
  type AssistantStreamEvent
} from '@/lib/api'

/** One exchange, frozen at the moment it was asked. */
export type Turn = {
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
  /** The person pressed the scripted answer's task button. */
  acted?: boolean
  /** The words are still arriving. */
  live?: boolean
  /** The person stopped it, and `answer` holds only the words shown by then. */
  stopped?: boolean
  /** How many characters at the end of `answer` are the newest piece. */
  fresh?: number
}

export type Decision = { state: 'saving' | 'approved' | 'dismissed' | 'expired' | 'failed'; reason?: string }

export type Chat = {
  /** Also the conversation id the server knows it by. */
  id: string
  turns: Turn[]
  /** The turn being answered now: it becomes the last of `turns` under the same id. */
  pending: Turn | null
  decisions: Record<string, Decision>
}

export type AskInput = {
  question: string
  context: AskContext
  persona: Persona
  bookingId?: string
  page?: AssistantPage
  image?: AssistantImage
  /** Offered after a scripted answer, which has no follow-ups of its own. */
  fallbackFollowUps: string[]
}

const FOLLOW_UP_LIMIT = 4

/** What the model is told it answered, a stopped answer marked as such. */
function said(turn: Turn): string {
  const text = turn.answer?.text ?? turn.reply?.text ?? ''
  if (!turn.stopped) return text
  return text ? `${text} (Stopped)` : '(Stopped before an answer)'
}

const newChatEntry = (): Chat => ({ id: crypto.randomUUID(), turns: [], pending: null, decisions: {} })

function freshStore(owner: string) {
  const chat = newChatEntry()
  return { owner, chats: [chat], activeId: chat.id, dashboard: '/chase' }
}

export function useChatSessions() {
  const { profile } = usePersona()
  const [stored, setStore] = useState(() => freshStore(profile.id))
  let store = stored
  // Another profile never sees these chats, not even for one frame.
  if (stored.owner !== profile.id) {
    store = freshStore(profile.id)
    setStore(store)
  }
  /** Each chat's request in flight, and how the person stops it. */
  const controllers = useRef(new Map<string, { controller: AbortController; stop: () => void }>())
  const decided = useRef(new Set<string>())

  const abortAll = useCallback(() => {
    for (const { controller } of controllers.current.values()) controller.abort()
    controllers.current.clear()
  }, [])
  useEffect(() => abortAll, [abortAll, profile.id])

  const update = useCallback((chatId: string, change: (chat: Chat) => Chat) => {
    setStore((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? change(c) : c)) }))
  }, [])

  /** Forgets every chat and stops every request: sign-out, and the modal's New Chat. */
  const clear = useCallback(() => {
    abortAll()
    setStore((s) => freshStore(s.owner))
  }, [abortAll])

  /** Starts another chat beside the ones kept; an empty one is reused. */
  const startChat = useCallback(() => {
    setStore((s) => {
      const empty = s.chats.find((c) => !c.turns.length && !c.pending)
      if (empty) return { ...s, activeId: empty.id }
      const chat = newChatEntry()
      return { ...s, chats: [chat, ...s.chats], activeId: chat.id }
    })
  }, [])

  const openChat = useCallback((activeId: string) => setStore((s) => ({ ...s, activeId })), [])

  const rememberDashboard = useCallback((dashboard: string) => {
    setStore((s) => (s.dashboard === dashboard ? s : { ...s, dashboard }))
  }, [])

  /** Sends a question into `chat`. Resolves `true` once its turn has been added. */
  const send = useCallback(
    async (chat: Chat, input: AskInput): Promise<boolean> => {
      const question = input.question.trim()
      if (!question || controllers.current.has(chat.id)) return false
      const controller = new AbortController()
      // The model reads the last few exchanges, so "what about the other one?"
      // still knows which one. Answers are the only text carried back; the
      // question is already in the transcript the server can see.
      const history = chat.turns.slice(-6).map((t) => ({ question: t.question, answer: said(t) }))
      const asked = { id: chat.turns.length, question, reply: null, source: 'assistant' as const }
      let shown = ''
      let fresh = 0
      let answer: { answer: string; citations: string[] } | null = null
      let followUps: string[] = []
      let stopped = false
      const actions: AssistantAction[] = []
      const tools: string[] = []
      const add = (turn: Turn) => {
        controllers.current.delete(chat.id)
        update(chat.id, (c) => ({ ...c, pending: null, turns: [...c.turns, turn] }))
      }
      const stop = () => {
        // The final answer is here, so there is nothing left to stop.
        if (answer) return
        stopped = true
        controller.abort()
        // No actions: the server cancels every proposal of a stopped question.
        add({ ...asked, answer: { text: shown, citations: [] }, fresh, stopped, actions: [], tools, followUps: [] })
      }
      const write = (patch: { text?: string; fresh?: number }) => {
        shown = patch.text ?? shown
        fresh = patch.fresh ?? fresh
        const written = { answer: { text: shown, citations: [] }, fresh, tools: [...tools] }
        update(chat.id, (c) => (c.pending ? { ...c, pending: { ...c.pending, ...written } } : c))
      }
      controllers.current.set(chat.id, { controller, stop })
      update(chat.id, (c) => ({
        ...c,
        pending: { ...asked, answer: { text: '', citations: [] }, live: true, tools: [], followUps: [] }
      }))
      let turn: Turn
      try {
        const handleEvent = (event: AssistantStreamEvent) => {
          if (controller.signal.aborted) return
          if (event.type === 'action') actions.push(event.action)
          if (event.type === 'tool_call') {
            tools.push(event.label)
            write({})
          }
          if (event.type === 'delta') write({ text: shown + event.text, fresh: event.text.length })
          if (event.type === 'reset') write({ text: '', fresh: 0 })
          if (event.type === 'answer') {
            answer = event.answer
            // The same words keep their last piece as it is, so nothing is drawn again.
            if (event.answer.answer !== shown) write({ text: event.answer.answer, fresh: 0 })
          }
          if (event.type === 'follow_ups') followUps = event.questions
        }
        await askAssistantStream(
          {
            conversation: chat.id,
            question,
            persona: input.persona,
            ...(input.bookingId ? { bookingId: input.bookingId } : {}),
            ...(input.page ? { page: input.page } : {}),
            history,
            ...(input.image ? { image: input.image } : {})
          },
          handleEvent,
          controller.signal
        )
        if (controller.signal.aborted) return stopped
        const result = answer as { answer: string; citations: string[] } | null
        if (!result) throw new Error('The assistant stream ended without an answer')
        turn = {
          ...asked,
          answer: { text: result.answer, citations: result.citations },
          fresh,
          actions,
          tools,
          followUps: followUps.slice(0, FOLLOW_UP_LIMIT)
        }
      } catch {
        // Stopped, signed out or gone elsewhere: nothing more is added here.
        if (controller.signal.aborted) return stopped
        // No model key, a model that could not answer, or a dropped request.
        // The scripted answers count the same snapshot, so the panel still
        // says something true.
        turn = {
          ...asked,
          answer: null,
          reply: askBrain(question, input.context),
          source: 'scripted',
          actions,
          tools: [],
          followUps: input.fallbackFollowUps
        }
      }
      add(turn)
      return true
    },
    [update]
  )

  /** Ends the chat's request and keeps the words already shown. */
  const stop = useCallback((chatId: string) => controllers.current.get(chatId)?.stop(), [])

  /** One click decides one proposal; `refresh` reads the records again afterwards. */
  const decide = useCallback(
    async (chatId: string, actionId: string, decision: 'approve' | 'cancel', refresh: () => Promise<void>) => {
      if (decided.current.has(actionId)) return
      decided.current.add(actionId)
      const mark = (next: Decision) =>
        update(chatId, (c) => ({ ...c, decisions: { ...c.decisions, [actionId]: next } }))
      mark({ state: 'saving' })
      try {
        await decideAssistantAction(actionId, decision)
        mark({ state: decision === 'approve' ? 'approved' : 'dismissed' })
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'Could not save your decision.'
        const gone = (e as { status?: number } | null)?.status === 410
        mark({ state: gone ? 'expired' : 'failed', reason })
      }
      await refresh()
    },
    [update]
  )

  const markActed = useCallback(
    (chatId: string, turnId: number) => {
      update(chatId, (c) => ({ ...c, turns: c.turns.map((t) => (t.id === turnId ? { ...t, acted: true } : t)) }))
    },
    [update]
  )

  const active = store.chats.find((c) => c.id === store.activeId) ?? store.chats[0]!

  return {
    chats: store.chats,
    active,
    dashboard: store.dashboard,
    send,
    stop,
    decide,
    markActed,
    clear,
    startChat,
    openChat,
    rememberDashboard
  }
}

export type ChatSessions = ReturnType<typeof useChatSessions>

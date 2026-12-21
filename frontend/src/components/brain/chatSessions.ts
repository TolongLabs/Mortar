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
}

export type Decision = { state: 'saving' | 'approved' | 'dismissed' | 'expired' | 'failed'; reason?: string }

export type Chat = {
  /** Also the conversation id the server knows it by. */
  id: string
  turns: Turn[]
  /** The question being answered now, with the checks run so far. */
  pending: { question: string; tools: string[] } | null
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
  const controllers = useRef(new Map<string, AbortController>())
  const decided = useRef(new Set<string>())

  const abortAll = useCallback(() => {
    for (const controller of controllers.current.values()) controller.abort()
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
      controllers.current.set(chat.id, controller)
      update(chat.id, (c) => ({ ...c, pending: { question, tools: [] } }))
      // The model reads the last few exchanges, so "what about the other one?"
      // still knows which one. Answers are the only text carried back; the
      // question is already in the transcript the server can see.
      const history = chat.turns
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
            update(chat.id, (c) =>
              c.pending ? { ...c, pending: { ...c.pending, tools: [...c.pending.tools, event.label] } } : c
            )
          }
          if (event.type === 'answer') streamed.answer = event.answer
          if (event.type === 'follow_ups') streamedFollowUps = event.questions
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
        const result = streamed.answer
        if (!result) throw new Error('The assistant stream ended without an answer')
        turn = {
          id: chat.turns.length,
          question,
          answer: { text: result.answer, citations: result.citations },
          reply: null,
          source: 'assistant',
          actions,
          tools: streamedTools,
          followUps: streamedFollowUps.slice(0, FOLLOW_UP_LIMIT)
        }
      } catch {
        if (controller.signal.aborted) return false
        // No model key, a model that could not answer, or a dropped request.
        // The scripted answers count the same snapshot, so the panel still
        // says something true.
        const reply = askBrain(question, input.context)
        turn = {
          id: chat.turns.length,
          question,
          answer: null,
          reply,
          source: 'scripted',
          actions,
          tools: [],
          followUps: input.fallbackFollowUps
        }
      }
      controllers.current.delete(chat.id)
      update(chat.id, (c) => ({ ...c, pending: null, turns: [...c.turns, turn] }))
      return true
    },
    [update]
  )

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
    decide,
    markActed,
    clear,
    startChat,
    openChat,
    rememberDashboard
  }
}

export type ChatSessions = ReturnType<typeof useChatSessions>

/**
 * The Ask Mortar AI request, answer and approve flow, shared by the dashboard's
 * modal and the Mortar AI page. A chat holds its own turns, its request in
 * flight and its decisions, so a late answer can only land in the chat that
 * asked. Chats live in memory and belong to one profile: Today first, then one
 * thread for each booking the person started one for, newest activity first.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AskReply, AskContext, Persona } from '@mortar/core'
import { askBrain } from '@mortar/core'
import { usePersona } from '@/lib/persona'
import {
  askAssistantStream,
  decideAssistantAction,
  updateAssistantActionDue,
  type AssistantAction,
  type AssistantBlock,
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
  blocks?: AssistantBlock[]
  tools: string[]
  /** The photo sent with the question, kept so Try Again asks about the same one. */
  image?: AssistantImage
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
export type DueState = { saving: boolean; error?: string }

export type Chat = {
  /** Also the conversation id the server knows it by. */
  id: string
  /** The booking a thread is about. Today has none. */
  bookingId?: string
  turns: Turn[]
  /** The turn being answered now: it becomes the last of `turns` under the same id. */
  pending: Turn | null
  decisions: Record<string, Decision>
  due: Record<string, DueState>
}

export type AskInput = {
  question: string
  context: AskContext
  persona: Persona
  bookingId?: string
  page?: AssistantPage
  image?: AssistantImage
}

/** What the model is told it answered, a stopped answer marked as such. */
function said(turn: Turn): string {
  const text = turn.answer?.text ?? turn.reply?.text ?? ''
  if (!turn.stopped) return text
  return text ? `${text} (Stopped)` : '(Stopped before an answer)'
}

const newChatEntry = (): Chat => ({ id: crypto.randomUUID(), turns: [], pending: null, decisions: {}, due: {} })

function freshStore(owner: string) {
  const chat = newChatEntry()
  return { owner, chats: [chat], activeId: chat.id, dashboard: '/chase', lost: [] as string[] }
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
  const dueBusy = useRef(new Set<string>())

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
    setStore((s) => ({ ...freshStore(s.owner), dashboard: s.dashboard }))
  }, [abortAll])

  const rememberDashboard = useCallback((dashboard: string) => {
    setStore((s) => (s.dashboard === dashboard ? s : { ...s, dashboard }))
  }, [])

  const openToday = useCallback(() => {
    setStore((s) => ({ ...s, activeId: s.chats[0]!.id }))
  }, [])

  /** Opens the booking's thread, and starts it first where there is none. */
  const openThread = useCallback((bookingId: string) => {
    setStore((s) => {
      const had = s.chats.find((c) => c.bookingId === bookingId)
      if (had) return { ...s, activeId: had.id }
      const thread = { ...newChatEntry(), bookingId }
      return { ...s, chats: [s.chats[0]!, thread, ...s.chats.slice(1)], activeId: thread.id }
    })
  }, [])

  /** The records agree the booking is gone, so from here they alone decide. */
  const settleLost = useCallback((bookingId: string) => {
    setStore((s) => ({ ...s, lost: s.lost.filter((id) => id !== bookingId) }))
  }, [])

  /** Drops a thread and stops its request, so nothing late can reach it. */
  const deleteThread = useCallback((chatId: string) => {
    controllers.current.get(chatId)?.controller.abort()
    controllers.current.delete(chatId)
    setStore((s) => ({
      ...s,
      chats: s.chats.filter((c) => c.id !== chatId),
      activeId: s.activeId === chatId ? s.chats[0]!.id : s.activeId
    }))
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
      const asked = {
        id: chat.turns.length,
        question,
        reply: null,
        source: 'assistant' as const,
        ...(input.image ? { image: input.image } : {})
      }
      let shown = ''
      let fresh = 0
      let answer: { answer: string; citations: string[] } | null = null
      let stopped = false
      const actions: AssistantAction[] = []
      const blocks: AssistantBlock[] = []
      const blockKeys = new Set<string>()
      const keyOf = (block: AssistantBlock) =>
        block.kind === 'forecast_chart' ? block.kind : `${block.kind}:${block.bookingId}`
      const pushBlock = (block: AssistantBlock) => {
        const key = keyOf(block)
        if (blockKeys.has(key)) return
        blockKeys.add(key)
        blocks.push(block)
      }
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
        // No actions or blocks: the server drops them on a stopped question.
        add({ ...asked, answer: { text: shown, citations: [] }, fresh, stopped, actions: [], blocks: [], tools })
      }
      const write = (patch: { text?: string; fresh?: number }) => {
        shown = patch.text ?? shown
        fresh = patch.fresh ?? fresh
        const written = {
          answer: { text: shown, citations: [] },
          fresh,
          blocks: [...blocks],
          tools: [...tools]
        }
        update(chat.id, (c) => (c.pending ? { ...c, pending: { ...c.pending, ...written } } : c))
      }
      controllers.current.set(chat.id, { controller, stop })
      const pending: Turn = { ...asked, answer: { text: '', citations: [] }, live: true, tools: [] }
      // Asking is a thread's activity: it moves to the top, under Today.
      setStore((s) => {
        const [today, ...threads] = s.chats
        const asking = (c: Chat) => (c.id === chat.id ? { ...c, pending } : c)
        const newest = threads.filter((c) => c.id === chat.id)
        const rest = threads.filter((c) => c.id !== chat.id)
        return { ...s, chats: [today!, ...newest, ...rest].map(asking) }
      })
      const handleEvent = (event: AssistantStreamEvent) => {
        if (controller.signal.aborted) return
        if (event.type === 'action') actions.push(event.action)
        if (event.type === 'block') {
          pushBlock(event.block)
          write({})
        }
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
      }
      // What arrived decides the turn, so a connection that drops after the final answer cannot take it back.
      let lost = false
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
      ).catch((error: { status?: number }) => {
        // The server says this thread's booking is no longer theirs, so the records here are too old to answer from.
        lost = !!chat.bookingId && error.status === 404
      })
      // Stopped, signed out or gone elsewhere: nothing more is added here.
      if (controller.signal.aborted) return stopped
      if (lost) {
        deleteThread(chat.id)
        setStore((s) => ({ ...s, lost: [...s.lost, chat.bookingId!] }))
        return true
      }
      const result = answer as { answer: string; citations: string[] } | null
      add(
        result
          ? {
              ...asked,
              answer: { text: result.answer, citations: result.citations },
              fresh,
              actions,
              ...(blocks.length > 0 ? { blocks: [...blocks] } : {}),
              tools
            }
          : // No model key, a model that could not answer, or a dropped request. The scripted answers count the same
            // snapshot, so the panel still says something true.
            {
              ...asked,
              answer: null,
              reply: askBrain(question, input.context),
              source: 'scripted',
              actions,
              tools: []
            }
      )
      return true
    },
    [update, deleteThread]
  )

  /** Ends the chat's request and keeps the words already shown. */
  const stop = useCallback((chatId: string) => controllers.current.get(chatId)?.stop(), [])

  /** Changes the due date on a waiting new-task proposal before approval. */
  const changeDue = useCallback(
    async (chatId: string, actionId: string, dueOn: string) => {
      if (decided.current.has(actionId) || dueBusy.current.has(actionId)) return
      dueBusy.current.add(actionId)
      const setDue = (next: DueState) => update(chatId, (c) => ({ ...c, due: { ...c.due, [actionId]: next } }))
      setDue({ saving: true })
      try {
        const updated = await updateAssistantActionDue(actionId, dueOn)
        update(chatId, (c) => ({
          ...c,
          turns: c.turns.map((t) =>
            t.actions?.some((a) => a.id === actionId)
              ? {
                  ...t,
                  actions: t.actions.map((a) =>
                    a.id === actionId ? { ...a, dueOn: updated.dueOn, summary: updated.summary } : a
                  )
                }
              : t
          ),
          due: { ...c.due, [actionId]: { saving: false } }
        }))
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'Could not save the due date.'
        const status = (e as { status?: number } | null)?.status
        // Decided or expired elsewhere: the card is over, not waiting.
        if (status === 409 || status === 410) {
          decided.current.add(actionId)
          const over: Decision = { state: status === 410 ? 'expired' : 'failed', reason }
          update(chatId, (c) => ({ ...c, decisions: { ...c.decisions, [actionId]: over } }))
        } else setDue({ saving: false, error: reason })
      } finally {
        dueBusy.current.delete(actionId)
      }
    },
    [update]
  )

  /** One click decides one proposal; `refresh` reads the records again afterwards. */
  const decide = useCallback(
    async (
      chatId: string,
      actionId: string,
      decision: 'approve' | 'cancel',
      refresh: () => Promise<void>,
      shownDue?: string
    ) => {
      if (decided.current.has(actionId)) return
      if (decision === 'approve' && dueBusy.current.has(actionId)) return
      decided.current.add(actionId)
      const mark = (next: Decision) =>
        update(chatId, (c) => ({ ...c, decisions: { ...c.decisions, [actionId]: next } }))
      mark({ state: 'saving' })
      try {
        await (decision === 'approve' && shownDue
          ? decideAssistantAction(actionId, decision, shownDue)
          : decideAssistantAction(actionId, decision))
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
    active,
    today: store.chats[0]!,
    threads: store.chats.slice(1),
    /** Bookings the server refused while the records here still list them. */
    lost: store.lost,
    settleLost,
    openToday,
    openThread,
    deleteThread,
    dashboard: store.dashboard,
    send,
    stop,
    changeDue,
    decide,
    markActed,
    clear,
    rememberDashboard
  }
}

export type ChatSessions = ReturnType<typeof useChatSessions>

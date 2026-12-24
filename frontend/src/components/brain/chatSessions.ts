/**
 * The Ask Mortar AI request, answer and approve flow, shared by the dashboard's
 * modal and the Mortar AI page. A chat holds its own turns, its request in
 * flight and its decisions, so a late answer can only land in the chat that
 * asked. Chats belong to one profile: Today, the earlier days, and one thread for
 * each booking the person started one for, newest activity first. Chats are
 * saved by the server and read back from it; the Guided Tour passes `saved: false`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AskReply, AskContext, Persona } from '@mortar/core'
import { askBrain, todayInMalaysia } from '@mortar/core'
import { usePersona } from '@/lib/persona'
import { pastPractice } from '@/lib/practice'
import {
  askAssistantStream,
  decideAssistantAction,
  deleteChat,
  fetchChat,
  fetchChats,
  updateAssistantActionDue,
  type AssistantAbout,
  type AssistantAction,
  type AssistantBlock,
  type AssistantImage,
  type AssistantPage,
  type AssistantStreamEvent,
  type SavedChat,
  type SavedChats,
  type SavedTurn
} from '@/lib/api'
import { blockKey } from './blockKey'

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
  /** The row the question came from, kept for the same reason. */
  about?: AssistantAbout
  /** What the model offers to ask next. */
  suggestions?: string[]
  /** The person pressed the scripted answer's task button. */
  acted?: boolean
  /** The words are still arriving. */
  live?: boolean
  /** The person stopped it, and `answer` holds only the words shown by then. */
  stopped?: boolean
  /** How many characters at the end of `answer` are the newest piece. */
  fresh?: number
  /** Read back from the saved thread. */
  restored?: boolean
  /** The person may no longer open a booking it used, so nothing of it is shown. */
  withheld?: boolean
  /** The question ended without an answer. */
  failed?: boolean
  /** Sent while the saved turns could not be read, so they may come to hold it too. */
  blind?: boolean
  /** Whether the server said this turn is in the saved thread. Unset until its request ends. */
  kept?: boolean
  /** Which request made it, for what arrives after its answer. */
  request?: AbortController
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
  /** A row's question that is asked once `pending` is done. */
  next?: string
  decisions: Record<string, Decision>
  due: Record<string, DueState>
  /** The Malaysian day of a chat that is not a booking's. */
  day?: string
  /** When it was last asked, which orders the rail. */
  at: string
  savedId?: string
  /** Started by the Ask window, and not opened on the page yet. */
  askOnly?: boolean
  /** How many turns the server holds that are not read yet. */
  unread?: number
  /** Whether the saved turns are here. Unset until they are asked for. */
  history?: 'loaded' | 'failed' | 'retrying'
}

export type AskInput = {
  question: string
  context: AskContext
  persona: Persona
  bookingId?: string
  page?: AssistantPage
  image?: AssistantImage
  about?: AssistantAbout
}

/** One question's request. It outlives its answer until the server has saved the turn. */
type Request = {
  question: string
  controller: AbortController
  stop: () => void
  answered: boolean
  ended: Promise<unknown>
}

/** What the model is told it answered, a stopped answer marked as such. */
function said(turn: Turn): string {
  const text = turn.answer?.text ?? turn.reply?.text ?? ''
  if (!turn.stopped) return text
  return text ? `${text} (Stopped)` : '(Stopped before an answer)'
}

const newChatEntry = (saved: boolean, about: { bookingId?: string } = {}): Chat => ({
  id: crypto.randomUUID(),
  ...(about.bookingId ? { bookingId: about.bookingId } : { day: todayInMalaysia() }),
  at: new Date().toISOString(),
  turns: [],
  pending: null,
  decisions: {},
  due: {},
  // A chat that is never saved has nothing to read.
  ...(saved ? {} : { history: 'loaded' as const })
})

/** A booking's new thread. Once the saved list is here, it is known to have no turns to read. */
const newThread = (saved: boolean, bookingId: string, listed: boolean): Chat => ({
  ...newChatEntry(saved, { bookingId }),
  ...(listed ? { history: 'loaded' } : {})
})

/** Opened on the page, so it is listed from here on. */
const opened = (chat: Chat): Chat => (chat.askOnly ? { ...chat, askOnly: undefined } : chat)

/** Saved chats outlive the Guided Tour starting, so what they still wait for goes to the real server. */
const reach = <T>(saved: boolean, call: () => T): T => (saved ? pastPractice(call) : call())

function freshStore(owner: string, saved: boolean) {
  const chat = newChatEntry(saved)
  return {
    /** Changes with every clear and profile switch, so what was asked for before it is dropped. */
    key: chat.id,
    owner,
    chats: [chat],
    todayId: chat.id,
    activeId: chat.id,
    /** The saved list is merged in, so a chat made from here on has nothing to read. */
    listed: false,
    /** Signed out: nothing is read, which would open a session again. */
    closed: false,
    /** The last dashboard address of this visit. Unset until there is one. */
    dashboard: undefined as string | undefined,
    lost: [] as string[]
  }
}

type Store = ReturnType<typeof freshStore>

/** The saved list's row for a chat. */
const rowOf = (rows: SavedChats, chat: Chat) =>
  chat.bookingId
    ? rows.bookings.find((r) => r.bookingId === chat.bookingId)
    : [rows.today, ...rows.earlierDays].find((r) => r?.day === chat.day)

/** Adds the server's threads to the chats. A chat already here keeps its id, so nothing typed or asked moves. */
function withList(store: Store, list: SavedChats): Store {
  // A question stopped before it was saved leaves an empty thread, which is nothing to go back to.
  const rows = [...(list.today ? [list.today] : []), ...list.earlierDays, ...list.bookings].filter(
    (row) => row.questionCount > 0
  )
  const same = (c: Chat, row: SavedChat) => (row.bookingId ? c.bookingId === row.bookingId : c.day === row.day)
  const saved = (row: SavedChat) => ({
    savedId: row.id,
    at: row.updatedAt,
    unread: row.questionCount
  })
  const here = store.chats.map((c): Chat => {
    const row = rows.find((r) => same(c, r))
    if (!row) return c
    if (c.history === 'loaded') return { ...c, savedId: row.id }
    // A question asked here since is newer than anything the list says.
    const asked = c.turns.length > 0 || c.pending !== null
    return { ...c, ...saved(row), ...(asked ? { at: c.at } : {}) }
  })
  const added = rows
    .filter((row) => !store.chats.some((c) => same(c, row)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row): Chat => ({
      ...newChatEntry(true),
      day: row.day,
      bookingId: row.bookingId,
      ...saved(row)
    }))
  return { ...store, listed: true, chats: [...here, ...added] }
}

/** A saved turn as the page holds it, with the outcome of each proposal that no longer waits. */
function restored(saved: SavedTurn) {
  const base = { id: 0, tools: [], source: 'assistant' as const, reply: null, restored: true }
  const decisions: Record<string, Decision> = {}
  if (saved.withheld) return { turn: { ...base, question: '', answer: null, withheld: true } as Turn, decisions }
  for (const { id, status } of saved.actions) {
    if (status !== 'pending') decisions[id] = { state: status === 'cancelled' ? 'dismissed' : status }
  }
  const turn: Turn = {
    ...base,
    question: saved.question,
    answer: { text: saved.answer, citations: saved.citations },
    actions: saved.actions,
    blocks: saved.blocks,
    suggestions: saved.suggestions,
    ...(saved.status === 'stopped' ? { stopped: true } : {}),
    ...(saved.status === 'failed' ? { failed: true } : {})
  }
  return { turn, decisions }
}

/** How long the server is given to save the turn of a thread that was left mid-answer: it says nothing when it has. */
const LEFT_MS = 1000

/** Without what the server holds, which is about to be read again. */
const unsaved = (chat: Chat): Chat => ({
  ...chat,
  turns: chat.turns.filter((t) => !t.restored).map((t) => ({ ...t, blind: true }))
})

/** Puts the saved turns ahead of what was asked here. */
function withTurns(chat: Chat, turns: SavedTurn[]): Chat {
  const read = turns.map(restored)
  // What was asked while the saved turns could not be read may be among them now. A stopped question gets no word
  // from the server, so it is looked for.
  const among = (t: Turn) =>
    t.kept || (!!t.stopped && read.some((r) => r.turn.stopped && r.turn.question === t.question))
  const all = [...read.map((r) => r.turn), ...chat.turns.filter((t) => !(t.blind && among(t)))]
  return {
    ...chat,
    history: 'loaded',
    unread: undefined,
    turns: all.map((t, id) => ({ ...t, id })),
    pending: chat.pending && { ...chat.pending, id: all.length },
    decisions: Object.assign({}, ...read.map((r) => r.decisions), chat.decisions)
  }
}

export function useChatSessions({ saved = false }: { saved?: boolean } = {}) {
  const { profile } = usePersona()
  const [stored, setStore] = useState(() => freshStore(profile.id, saved))
  let store = stored
  // Another profile never sees these chats, not even for one frame.
  if (stored.owner !== profile.id) {
    store = freshStore(profile.id, saved)
    setStore(store)
  }
  const { key, closed } = store
  /** The key a late reply is checked against. */
  const live = useRef(key)
  useLayoutEffect(() => {
    live.current = key
  }, [key])
  /** Each chat's newest request, until it ends. */
  const requests = useRef(new Map<string, Request>())
  /** Every request in flight: an answered one can still be saving when the next is sent. */
  const open = useRef(new Set<AbortController>())
  const decided = useRef(new Set<string>())
  const dueBusy = useRef(new Set<string>())
  /** The saved list, and each chat's saved turns, asked for once. */
  /** A row pressed while its thread was still answering, asked once that ends. The newest press wins. */
  const queued = useRef(new Map<string, Omit<AskInput, 'bookingId'>>())
  const listing = useRef<{ key: string; list: Promise<SavedChats> }>(undefined)
  const reading = useRef(new Map<string, Promise<boolean>>())

  const abortAll = useCallback(() => {
    for (const controller of open.current) controller.abort()
    open.current.clear()
    requests.current.clear()
    queued.current.clear()
  }, [])
  useEffect(() => abortAll, [abortAll, profile.id])

  const update = useCallback((chatId: string, change: (chat: Chat) => Chat) => {
    setStore((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? change(c) : c)) }))
  }, [])

  /** The saved list, asked for once and merged in. */
  const readList = useCallback((): Promise<SavedChats> => {
    if (listing.current?.key === key) return listing.current.list
    const list = reach(saved, fetchChats).then((rows) => {
      setStore((s) => (s.key === key ? withList(s, rows) : s))
      return rows
    })
    listing.current = { key, list }
    list.catch(() => {
      if (listing.current?.list === list) listing.current = undefined
    })
    return list
  }, [key, saved])

  /** Reads a chat's saved turns. `false` when they could not be read. */
  const load = useCallback(
    (chat: Chat): Promise<boolean> => {
      const had = reading.current.get(chat.id)
      if (had) return had
      const read = async () => {
        const rows = await readList()
        // Cleared or another profile since: this chat is gone, and its turns are not asked for.
        if (live.current !== key) return false
        const id = chat.savedId ?? rowOf(rows, chat)?.id
        const turns = id ? (await reach(saved, () => fetchChat(id))).turns : []
        // The update is by chat id, so one that was cleared or switched away from is not there to change.
        // At midnight Today starts again under the same id, and these are the old day's.
        update(chat.id, (c) => (c.day === chat.day ? withTurns(c, turns) : c))
        return true
      }
      // The failure line stays while it is tried again, so its button keeps the focus.
      update(chat.id, (c) => ({ ...c, history: c.history === 'failed' ? 'retrying' : undefined }))
      const result: Promise<boolean> = read().catch((error: { status?: number }) => {
        if (reading.current.get(chat.id) === result) reading.current.delete(chat.id)
        // Deleted elsewhere: the next try reads the list again instead of asking for it by the old id.
        const gone = error.status === 404
        if (gone) listing.current = undefined
        update(chat.id, (c) =>
          c.day === chat.day ? { ...c, history: 'failed', ...(gone ? { savedId: undefined } : {}) } : c
        )
        return false
      })
      reading.current.set(chat.id, result)
      return result
    },
    [key, saved, update, readList]
  )

  const chats = useRef(store.chats)
  useLayoutEffect(() => {
    chats.current = store.chats
  })
  /** Today asked this booking's thread, so the server holds a turn that is not here: the thread is listed and read again. */
  const readAgain = useCallback(
    async (bookingId: string, after = 0) => {
      if (after) await new Promise((resolve) => setTimeout(resolve, after))
      const find = () => chats.current.find((c) => c.bookingId === bookingId)
      // A read under way may have missed the turn.
      await reading.current.get(find()?.id ?? '')
      if (live.current !== key) return
      listing.current = undefined
      try {
        const row = (await readList()).bookings.find((r) => r.bookingId === bookingId)
        if (!row) return
        setStore((s) => {
          const [first, ...others] = s.chats
          const asked = others
            .filter((c) => c.bookingId === bookingId)
            .map((c) => ({ ...opened(c), at: row.updatedAt }))
          return { ...s, chats: [first!, ...asked, ...others.filter((c) => c.bookingId !== bookingId)] }
        })
        const chat = find()
        // One that is not read yet is read when it is opened.
        if (chat?.history !== 'loaded') return
        const { turns } = await reach(saved, () => fetchChat(row.id))
        update(chat.id, (c) => withTurns(unsaved(c), turns))
      } catch {
        const chat = find()
        if (chat?.history !== 'loaded') return
        reading.current.delete(chat.id)
        update(chat.id, (c) => ({ ...unsaved(c), history: 'failed' }))
      }
    },
    [key, saved, update, readList]
  )

  /** Forgets every chat and stops every request: sign-out and Delete Demo Data. */
  const clear = useCallback(() => {
    abortAll()
    setStore((s) => ({ ...freshStore(s.owner, saved), dashboard: s.dashboard }))
  }, [abortAll, saved])

  /** Sign-out: clears, and reads nothing until the page is opened again. */
  const close = useCallback(() => {
    clear()
    setStore((s) => ({ ...s, closed: true, dashboard: undefined }))
  }, [clear])

  const reopen = useCallback(() => {
    setStore((s) => (s.closed ? { ...s, closed: false } : s))
  }, [])

  const rememberDashboard = useCallback((dashboard: string) => {
    setStore((s) => (s.dashboard === dashboard ? s : { ...s, dashboard }))
  }, [])

  const openToday = useCallback(() => {
    setStore((s) => ({ ...s, activeId: s.todayId }))
  }, [])

  const openChat = useCallback((chatId: string) => {
    setStore((s) => ({ ...s, activeId: chatId, chats: s.chats.map((c) => (c.id === chatId ? opened(c) : c)) }))
  }, [])

  /** Ensures the booking's thread exists locally, and selects it when `open` is true. */
  const addThread = useCallback(
    (bookingId: string, open: boolean, made?: Chat) => {
      setStore((s) => {
        const had = s.chats.find((c) => c.bookingId === bookingId)
        if (had) return open ? { ...s, activeId: had.id, chats: s.chats.map((c) => (c === had ? opened(c) : c)) } : s
        const thread: Chat = made ?? {
          ...newThread(saved, bookingId, s.listed),
          ...(open ? {} : { askOnly: true })
        }
        const [first, ...rest] = s.chats
        return { ...s, chats: [first!, thread, ...rest], ...(open ? { activeId: thread.id } : {}) }
      })
    },
    [saved]
  )

  /** Opens the booking's thread, and starts it first where there is none. */
  const openThread = useCallback((bookingId: string) => addThread(bookingId, true), [addThread])

  /** Starts the booking's thread locally without changing which thread is open. */
  const startThread = useCallback((bookingId: string) => addThread(bookingId, false), [addThread])

  /** The records agree the booking is gone, so from here they alone decide. */
  const settleLost = useCallback((bookingId: string) => {
    setStore((s) => ({ ...s, lost: s.lost.filter((id) => id !== bookingId) }))
  }, [])

  /** Takes a thread off the page and stops its request, so nothing late can reach it. Today starts again, empty. */
  const dropThread = useCallback(
    (chatId: string) => {
      requests.current.get(chatId)?.controller.abort()
      requests.current.delete(chatId)
      queued.current.delete(chatId)
      // The list is read again if the booking's thread is started again: the server may still hold it.
      listing.current = undefined
      const fresh = newChatEntry(saved)
      setStore((s) => {
        const gone = s.chats.find((c) => c.id === chatId)
        const rest = s.chats.filter((c) => c.id !== chatId)
        const todayId = chatId === s.todayId ? fresh.id : s.todayId
        // Past midnight the new day may have a thread of its own to read.
        const today: Chat = gone?.day === fresh.day ? { ...fresh, history: 'loaded' } : fresh
        return {
          ...s,
          listed: false,
          chats: chatId === s.todayId ? [today, ...rest] : rest,
          todayId,
          activeId: s.activeId === chatId ? todayId : s.activeId
        }
      })
    },
    [saved]
  )

  /** Deletes a thread, on the server first. `false` when that failed and the thread stays. */
  const deleteThread = useCallback(
    async (chat: Chat): Promise<boolean> => {
      try {
        // Looked up now: a thread first asked here was made by the server, and the page was not told its id.
        const row = rowOf(await reach(saved, fetchChats), chat)
        if (row) await reach(saved, () => deleteChat(row.id))
      } catch (error) {
        // Already gone.
        if ((error as { status?: number }).status !== 404) return false
      }
      dropThread(chat.id)
      return true
    },
    [dropThread, saved]
  )

  /** Sends a question into `chat`. Resolves `true` once its turn has been added. */
  const send = useCallback(
    async (chat: Chat, input: AskInput): Promise<boolean> => {
      const question = input.question.trim()
      const before = requests.current.get(chat.id)
      if (!question || (before && !before.answered)) return false
      const controller = new AbortController()
      // Past midnight Today starts again, under the same id so the composer stays. The old day moves to Earlier.
      const day = todayInMalaysia()
      if (saved && !chat.bookingId && chat.day !== day) {
        const old: Chat = {
          ...chat,
          id: crypto.randomUUID(),
          history: chat.history === 'retrying' ? 'failed' : chat.history
        }
        const next: Chat = { ...newChatEntry(saved), id: chat.id, history: 'loaded' }
        setStore((s) => ({
          ...s,
          chats: s.chats.flatMap((c) => (c.id !== chat.id ? [c] : c.turns.length || c.savedId ? [next, old] : [next]))
        }))
        reading.current.delete(chat.id)
        chat = next
      }
      // The model reads the last few exchanges, so "what about the other one?"
      // still knows which one. Answers are the only text carried back; the
      // question is already in the transcript the server can see.
      const history = chat.turns.slice(-6).map((t) => ({ question: t.question, answer: said(t) }))
      const { about } = input
      const asked = {
        id: chat.turns.length,
        question,
        reply: null,
        source: 'assistant' as const,
        request: controller,
        ...(input.image ? { image: input.image } : {}),
        ...(about ? { about } : {})
      }
      let shown = ''
      let fresh = 0
      let stopped = false
      const actions: AssistantAction[] = []
      const blocks: AssistantBlock[] = []
      const blockKeys = new Set<string>()
      const pushBlock = (block: AssistantBlock) => {
        const key = blockKey(block)
        if (block.kind === 'thread_ask') {
          if (block.status !== 'waiting') void readAgain(block.bookingId)
          // The answer takes the place of the card that waited for it.
          const at = blocks.findIndex((b) => blockKey(b) === key)
          if (at >= 0) blocks[at] = block
        }
        if (blockKeys.has(key)) return
        blockKeys.add(key)
        blocks.push(block)
      }
      /** The question ended before these threads said how they did, and each still keeps its own turn. */
      const leaveThreads = () => {
        for (const b of blocks)
          if (b.kind === 'thread_ask' && b.status === 'waiting') void readAgain(b.bookingId, LEFT_MS)
      }
      const tools: string[] = []
      let kept = false
      let added = () => {}
      const request: Request = { question, controller, stop: () => {}, answered: false, ended: Promise.resolve() }
      const add = (turn: Turn) => {
        request.answered = true
        update(chat.id, (c) => ({ ...c, pending: null, turns: [...c.turns, { ...turn, id: c.turns.length }] }))
        added()
      }
      /** Changes the turn already added. */
      const patch = (change: Partial<Turn>) =>
        update(chat.id, (c) => ({
          ...c,
          turns: c.turns.map((t) => (t.request === controller ? { ...t, ...change } : t))
        }))
      const finish = () => {
        open.current.delete(controller)
        if (requests.current.get(chat.id) !== request) return
        // Stopped while the answer before it was still saving, which the next question has to wait for too.
        if (before && open.current.has(before.controller)) requests.current.set(chat.id, before)
        else requests.current.delete(chat.id)
      }
      request.stop = () => {
        // The final answer is here, so there is nothing left to stop.
        if (request.answered) return
        stopped = true
        controller.abort()
        leaveThreads()
        // No actions or blocks: the server drops them on a stopped question. A row's drawing was whole already.
        add({
          ...asked,
          answer: { text: shown, citations: [] },
          fresh,
          stopped,
          actions: [],
          blocks: about ? [...blocks] : [],
          tools,
          ...(saved ? { kept } : {})
        })
        finish()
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
      requests.current.set(chat.id, request)
      open.current.add(controller)
      const pending: Turn = { ...asked, answer: { text: '', citations: [] }, live: true, tools: [] }
      // Asking is a thread's activity: it moves to the top, under Today.
      setStore((s) => {
        const [first, ...others] = s.chats
        const asking = (c: Chat) => (c.id === chat.id ? { ...c, pending, at: new Date().toISOString() } : c)
        const newest = others.filter((c) => c.id === chat.id)
        const rest = others.filter((c) => c.id !== chat.id)
        return { ...s, chats: [first!, ...newest, ...rest].map(asking) }
      })
      const handleEvent = (event: AssistantStreamEvent) => {
        if (controller.signal.aborted) return
        if (event.type === 'saved') kept = true
        if (request.answered) {
          if (event.type === 'suggestions') patch({ suggestions: event.questions })
          return
        }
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
          const { answer, citations } = event.answer
          // The same words keep their last piece as it is, so nothing is drawn again.
          if (answer !== shown) fresh = 0
          // The turn is over now: what the server does after it, saving it and thinking of what to ask next, holds up
          // nobody. A connection that drops from here on cannot take the answer back.
          add({
            ...asked,
            answer: { text: answer, citations },
            fresh,
            actions,
            ...(blocks.length > 0 ? { blocks: [...blocks] } : {}),
            tools
          })
        }
      }
      const run = async (): Promise<boolean> => {
        // The server reads the turns before this one from the saved thread, so the last one has to be in it.
        if (before) await before.ended
        if (controller.signal.aborted) return stopped
        // The saved turns come first, so this one is added after them and never twice.
        if (saved && chat.history !== 'loaded') {
          const read = await load(chat)
          if (controller.signal.aborted) return stopped
          if (!read) Object.assign(asked, { blind: true })
        }
        let refused = false
        await reach(saved, () =>
          askAssistantStream(
            {
              conversation: chat.id,
              question,
              persona: input.persona,
              ...(input.bookingId ? { bookingId: input.bookingId } : {}),
              ...(about ? { about } : {}),
              ...(input.page ? { page: input.page } : {}),
              ...(saved ? { save: true } : { history }),
              ...(input.image ? { image: input.image } : {})
            },
            handleEvent,
            controller.signal
          )
        ).catch((error: { status?: number }) => {
          refused = error.status === 404
        })
        // Stopped, signed out or gone elsewhere: nothing more is added here.
        if (controller.signal.aborted) {
          // Deleted while it was asking threads: the server still saved what they answered.
          if (!stopped) leaveThreads()
          return stopped
        }
        if (request.answered) {
          if (saved) patch({ kept })
          return true
        }
        leaveThreads()
        const mine = saved ? { kept } : {}
        if (about) {
          // A drawing that arrived answers without words. Refused, the row it came from was settled a moment ago.
          const text = refused ? 'This is no longer waiting for you.' : shown
          const answer = refused || blocks.length > 0 ? { text, citations: [] } : null
          const outcome = refused ? {} : answer ? mine : { failed: true, ...mine }
          add({ ...asked, answer, blocks: [...blocks], tools: [], ...outcome })
          return true
        }
        // The server says this thread's booking is no longer theirs, so the records here are too old to answer from.
        if (refused && chat.bookingId) {
          dropThread(chat.id)
          setStore((s) => ({ ...s, lost: [...s.lost, chat.bookingId!] }))
          return true
        }
        // No model key, a model that could not answer, or a dropped request. The scripted answers count the same
        // snapshot, so the panel still says something true.
        const reply = askBrain(question, input.context)
        add({ ...asked, answer: null, reply, source: 'scripted', actions, tools: [], ...mine })
        return true
      }
      return new Promise((resolve) => {
        added = () => resolve(true)
        request.ended = run().then(resolve).finally(finish)
      })
    },
    [saved, load, update, dropThread, readAgain]
  )

  /** Opens the booking's thread, and asks there about one of its rows. */
  const askAbout = (bookingId: string, input: Omit<AskInput, 'bookingId'>) => {
    const thread = store.chats.find((c) => c.bookingId === bookingId) ?? newThread(saved, bookingId, store.listed)
    addThread(bookingId, true, thread)
    const answering = () => {
      const request = requests.current.get(thread.id)
      return request && !request.answered ? request : undefined
    }
    const now = answering()
    if (!now) return void send(thread, { ...input, bookingId })
    // The same row pressed twice.
    if (now.question === input.question) return
    const waiting = queued.current.has(thread.id)
    queued.current.set(thread.id, input)
    update(thread.id, (c) => ({ ...c, next: input.question }))
    if (waiting) return
    void (async () => {
      for (let request; (request = answering());) await request.ended
      const next = queued.current.get(thread.id)
      queued.current.delete(thread.id)
      const chat = chats.current.find((c) => c.id === thread.id)
      if (!next || !chat) return
      update(thread.id, (c) => ({ ...c, next: undefined }))
      void send(chat, { ...next, bookingId })
    })()
  }

  /** Ends the chat's request and keeps the words already shown. */
  const stop = useCallback((chatId: string) => requests.current.get(chatId)?.stop(), [])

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

  const today = store.chats.find((c) => c.id === store.todayId)!
  const active = store.chats.find((c) => c.id === store.activeId) ?? today

  return {
    active,
    today,
    threads: store.chats.filter((c) => c.bookingId),
    /** Today's chats of earlier days. */
    days: store.chats.filter((c) => !c.bookingId && c.id !== today.id),
    load,
    closed,
    close,
    reopen,
    /** Bookings the server refused while the records here still list them. */
    lost: store.lost,
    settleLost,
    openToday,
    openChat,
    openThread,
    startThread,
    dropThread,
    deleteThread,
    /** Where Dashboard goes. */
    dashboard: store.dashboard ?? '/chase',
    /** The dashboard address the person was last on. The Guided Tour's pages are not the person's. */
    visited: saved ? store.dashboard : undefined,
    send,
    askAbout,
    stop,
    changeDue,
    decide,
    markActed,
    clear,
    rememberDashboard
  }
}

export type ChatSessions = ReturnType<typeof useChatSessions>

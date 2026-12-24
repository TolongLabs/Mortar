/**
 * The assistant itself: the system prompt, the model, the tools, and
 * the loop that runs until the model stops asking for facts.
 *
 * Grounding is by tool, not by retrieval. The model holds no facts of its own;
 * every number, name and date in an answer arrived through one of the five
 * tools in `tools.ts`, computed from the same snapshot the desks read. That is
 * the whole safety story, and the prompt restates it so the model does not
 * have to be trusted to remember it.
 */
import type { Database } from '../../db/index'
import type { Booking, ReadyEmail, Snapshot, StaffProfile } from '@mortar/core'
import {
  ANALYSIS_NAMES,
  DEFAULT_PROJECT_SETTINGS,
  ASK_QUESTIONS,
  canAccessBooking,
  createAssignmentAccessContext,
  FORECAST_CARD_QUESTIONS,
  NEARBY_PROJECTS,
  QUEUE_QUESTION,
  todayInMalaysia
} from '@mortar/core'
import { scopeSnapshot } from '@mortar/core'
import { createAnswerGate, plainId, writtenIds } from './answer-stream'
import type { TurnInput } from '../../db/chats'
import { openThread, type OpenThread } from './chats'
import {
  clientIp,
  MAX_HISTORY_ANSWER_CHARS,
  MAX_WEB_HISTORY_CHARS,
  MAX_HISTORY_TURNS,
  MAX_POSTED_ANSWER_CHARS,
  readAssistantRequest,
  RateLimiter,
  type AssistantRequest
} from './guardrails'
import {
  ASSISTANT_TIMEOUT_MS,
  callModel,
  modelErrorResponse,
  modelTarget,
  type AiSettings,
  type ModelContent,
  type ModelTarget
} from './model'
import { createTurnMask, plainWaits } from './mask-turn'
import { systemPrompt } from './prompt'
import type { createActions, WriteContext, ActionTurn, AssistantAction } from './actions'
import {
  blockKey,
  drawingsFull,
  isDrawingBlock,
  isWebBlockTool,
  runAboutBlock,
  MAX_DRAWINGS,
  runWebBlockTool,
  WEB_BLOCK_DECLARATIONS,
  type AboutBlockResult,
  type AssistantBlock,
  type WebBlockResult
} from './blocks'
import { composeDiagram } from './diagram'
import { composeDocument } from './document'
import { composeFigures, createFigureLedger } from './figures'
import { shapeAsked } from './shape'
import { lastShown } from './shown'
import { generateSuggestions } from './suggestions'
import {
  createThreadTools,
  isThreadTool,
  THREAD_DECLARATIONS,
  threadTimes,
  type ThreadAsk,
  type ThreadReply
} from './threads'
import { WRITE_DECLARATIONS, runTool, TOOL_DECLARATIONS, type ToolInput } from './tools'
import { body, json } from '../util'

export type { AssistantAbout } from './guardrails'
export type { AssistantBlock, BankEmailBlock, NextStepBlock, ReadingBlock, ThreadAskBlock } from './blocks'

/**
 * Four rounds of tools. In practice one does it, a question that needs two is
 * a question with a second part, but the cap is what stops a model that keeps
 * asking from running the clock out on the caller.
 */
export const MAX_TOOL_ROUNDS = 4
/** On the web a drawing needs a round after its lookups, and one more when it is refused and put right. */
export const MAX_WEB_TOOL_ROUNDS = 6
/** Room for a long answer, a full diagram or a document, whatever the provider's own cap. */
const WEB_MAX_TOKENS = 4_096
/** The tools whose words are the model's own, so those keep their placeholders until the gate. */
const COMPOSERS = {
  show_figures: composeFigures,
  show_diagram: composeDiagram,
  show_document: composeDocument
} as const
const isComposer = (name: string): name is keyof typeof COMPOSERS => name in COMPOSERS
/** A booking id, as it appears in an answer and in the citation chips. */
const BOOKING_ID = /\bBK-\d{3,6}\b/g

export interface AssistantOptions extends AiSettings {
  db: Database
  actions?: ReturnType<typeof createActions>
  /**
   * How long the whole request may take, tool loop included. A fixed
   * `ASSISTANT_TIMEOUT_MS` in production; shortened in the test that proves the
   * loop shares one deadline rather than one per round.
   */
  timeoutMs?: number
  /** The server clock; defaults to the real one. */
  now?: () => Date
  /** Returns the ready bank emails for a scoped snapshot, shared with `GET /api/brief`. */
  readyEmails?: (snapshot: Snapshot, profile: StaffProfile) => Promise<ReadyEmail[]>
}

export interface AssistantAnswer {
  answer: string
  actions?: AssistantAction[]
  /** The booking ids the answer names, for the panel to link. */
  citations: string[]
}

export type AssistantStreamEvent =
  | { type: 'action'; action: AssistantAction }
  | { type: 'block'; block: AssistantBlock }
  | { type: 'tool_call'; label: string }
  | { type: 'tool_result'; label: string }
  /** The answer as it is written. Joined since the last `reset`, the pieces are the final `answer`. */
  | { type: 'delta'; text: string }
  /** The pieces so far are not the answer: drop them. */
  | { type: 'reset' }
  /** The turn is in its saved thread, so a later read of that thread holds it. */
  | { type: 'saved' }
  | { type: 'answer'; answer: AssistantAnswer }
  /** 1 to 3 short questions the model wrote for this answer. Sent after `answer`, before `saved`; not sent when none passed the checks. */
  | { type: 'suggestions'; questions: string[] }
  | { type: 'error'; message: string }

export function createAssistant(options: AssistantOptions) {
  /** `null` when no provider is configured: the route answers 503 and the panel falls back. */
  const target = modelTarget(options)
  const limiter = new RateLimiter()
  const now = options.now ?? (() => new Date())
  const canAccess = async (bookingId: string, profile: StaffProfile): Promise<boolean> => {
    const booking = await options.db.getBooking(bookingId)
    if (!booking) return false
    const context = createAssignmentAccessContext(await options.db.caseData(), todayInMalaysia(now()))
    return canAccessBooking(booking, profile, context)
  }

  /** One round trip: the model, its tool calls, the results, and the answer. */
  async function ask(
    input: AssistantRequest,
    model: ModelTarget | null,
    caller?: AbortSignal,
    emit?: (event: AssistantStreamEvent) => void,
    profile?: StaffProfile,
    write?: WriteContext,
    thread?: OpenThread,
    aboutResult?: AboutBlockResult,
    /** `threads`: asked in a saved Today thread, which may reach the booking threads. `budgetMs`: a thread Today asks.
     * `from`: the bookings Today had read, whose facts its question to the thread may carry. */
    reach: { threads?: boolean; budgetMs?: number; from?: readonly string[] } = {}
  ): Promise<AssistantAnswer> {
    // One deadline for the whole request, the tool loop included. A fresh timer
    // per turn would let four rounds outlive the browser's own patience, and a
    // caller who has already gone away would keep paying for it.
    const controller = new AbortController()
    const budget = reach.budgetMs ?? options.timeoutMs ?? ASSISTANT_TIMEOUT_MS
    const startedAt = Date.now()
    let timer = setTimeout(() => controller.abort(), budget)
    if (caller?.aborted) controller.abort()
    caller?.addEventListener('abort', () => controller.abort(), { once: true })
    /** Ends a stopped question before it does anything more. */
    const carryOn = () => {
      if (caller?.aborted) throw new DOMException('stopped', 'AbortError')
    }
    /** Every booking id the tools handed over in this request, so only those can become links. */
    let allowedBookingIds = new Set<string>()
    const known = new Set<string>()
    /** With `known`, every booking a saved turn depends on. */
    const used = new Set<string>()
    /** Until the records are read, nobody can tell which bookings a question names, so its turn is not saved. */
    let dependenciesRead = false
    /** The answer the page was given, which makes a saved turn complete or cut short. */
    let final: (AssistantAnswer & { status: TurnInput['status'] }) | undefined
    /** Follow-up questions that passed the checks, emitted after `answer` and saved with the turn. */
    let suggestions: string[] = []
    /** The words the page held when the question ended without an answer. */
    let unfinished = ''

    const context =
      write ??
      (input.conversation && profile
        ? {
            actor: profile,
            channel: 'web' as const,
            // A saved thread is one conversation across refreshes and tabs, so its next question ends its old proposals.
            conversation: thread ? (input.bookingId ?? input.about?.bookingId ?? 'today') : input.conversation
          }
        : undefined)
    let turn: ActionTurn | undefined
    /** What this answer already shows, so a drawing is not added twice or beside a message on the same booking. */
    const blocks: AssistantBlock[] = []
    const toSave: TurnInput['blocks'] = []
    const blockKeys = new Set<string>()
    const withExtras = (answer: AssistantAnswer): AssistantAnswer => ({
      ...answer,
      ...(turn?.actions.length ? { actions: turn.actions } : {})
    })
    /** What stands in for an answer the model did not write. A drawing already holds one. */
    const nothingSaid = () =>
      blocks.some(isDrawingBlock) ? SEE_DRAWING : threadAnswered() ? SEE_THREADS : noAnswer(input, Boolean(turn))
    const threadAnswered = () => blocks.some((b) => b.kind === 'thread_ask' && b.status === 'answered')
    /** The text the page holds: every delta since the last reset. */
    let shown = ''
    const say = (text: string) => {
      if (!text) return
      shown += text
      emit?.({ type: 'delta', text })
    }
    const takeBack = () => {
      if (shown) emit?.({ type: 'reset' })
      shown = ''
    }
    /** Sends what the page still lacks of the answer, then the answer itself. */
    const conclude = (answer: AssistantAnswer, status: TurnInput['status'] = 'complete') => {
      final = { ...answer, status }
      say(answer.answer.slice(shown.length))
      emit?.({ type: 'answer', answer })
    }
    try {
      if (context?.actor) turn = await options.actions?.begin(context, caller)
      carryOn()
      let scoped = scopeSnapshot(await options.db.snapshot(), profile!)
      carryOn()
      allowedBookingIds = new Set(scoped.bookings.map((booking) => booking.id))
      /** The newest diagram and document of the saved thread, for a question that asks to change one. */
      let shownBefore = ''
      if (thread) {
        // A saved thread is its own history: the request's is ignored, and so is a turn on a booking now out of reach.
        const sent = thread.earlier
          .filter((t) => t.answer && t.bookingIds.every((id) => allowedBookingIds.has(id)))
          .slice(-MAX_HISTORY_TURNS)
        for (const id of sent.flatMap((t) => t.bookingIds)) used.add(id)
        input = {
          ...input,
          history: sent.map((t) => ({ question: t.question, answer: t.answer.slice(0, MAX_POSTED_ANSWER_CHARS) }))
        }
        if (emit) shownBefore = lastShown(sent)
        for (const id of cited(input.question, allowedBookingIds)) used.add(id)
        for (const id of namedAnywhere(input.question, scoped.bookings)) used.add(id)
      }
      /** The bookings `text` names that this person may see now: one can be handed to them while the model works. */
      const inReach = async (text: string): Promise<string[]> => {
        const ids = text.match(BOOKING_ID) ?? []
        if (ids.some((id) => !allowedBookingIds.has(id))) {
          scoped = scopeSnapshot(await options.db.snapshot(), profile!)
          for (const b of scoped.bookings) allowedBookingIds.add(b.id)
        }
        return ids.filter((id) => allowedBookingIds.has(id))
      }
      // Nothing the model reads or writes is real: see mask-turn.ts. Only bookings this person may see are ever taught.
      const mask = createTurnMask([
        ...NEARBY_PROJECTS.map((p) => p.name),
        // Words of the nearby comparisons that read as names: unit types, ours and theirs.
        'Bed',
        'Bumiputera',
        ...(scoped.projectSettings ?? DEFAULT_PROJECT_SETTINGS).models.map((m) => m.name),
        ...scoped.bookings.flatMap((b) => [b.project, b.legalFirm]),
        ...scoped.applications.map((a) => a.bank)
      ])
      const taught = new Set<string>()
      const teach = (text: string) => {
        for (const id of text.match(BOOKING_ID) ?? []) {
          const booking = taught.has(id) ? undefined : scoped.bookings.find((b) => b.id === id)
          if (!booking) continue
          taught.add(id)
          mask.learnBooking(
            booking,
            scoped.messages.filter((m) => m.bookingId === id),
            scoped.applications.filter((a) => a.bookingId === id)
          )
        }
      }
      if (input.bookingId && allowedBookingIds.has(input.bookingId)) known.add(input.bookingId)
      if (aboutResult && allowedBookingIds.has(aboutResult.block.bookingId)) {
        known.add(aboutResult.block.bookingId)
        used.add(aboutResult.block.bookingId)
      }
      const page = input.page
      if (page?.bookingId) {
        // allowedBookingIds is scopeSnapshot's result, so this is canAccessBooking for the session.
        if (allowedBookingIds.has(page.bookingId)) known.add(page.bookingId)
        else page.bookingId = null
      }
      // The booking the person is looking at, and any the question or history names, are known before the first call.
      // So are the buyers they name: "Gin" and the search's "Gin Tan Jia Yi" must be one person to the model.
      const said = [input.question, shownBefore, ...input.history.flatMap((t) => [t.question, t.answer])].join(' ')
      const asked = buyersNamed(input.question, scoped.bookings)
      for (const id of asked) known.add(id)
      // A follow-up may name what the last answers named, as long as the person may still see it.
      for (const turn of input.history) for (const id of cited(turn.answer, allowedBookingIds)) known.add(id)
      for (const id of cited(shownBefore, allowedBookingIds)) known.add(id)
      for (const id of reach.from ?? []) used.add(id)
      dependenciesRead = true
      teach([...known, ...used, said, ...buyersNamed(said, scoped.bookings)].join(' '))
      const recordBlock = (block: AssistantBlock, redraw?: TurnInput['blocks'][number]) => {
        const key = blockKey(block)
        if (!blockKeys.has(key)) {
          blockKeys.add(key)
          blocks.push(block)
          if (block.kind !== 'analysis') toSave.push(block)
          else if (redraw) toSave.push(redraw)
          emit?.({ type: 'block', block })
        }
      }
      const ledger = createFigureLedger()
      let maxDrawings = MAX_DRAWINGS
      /** Runs one web-only tool, sends what it drew and returns the line the model reads about it. */
      const draw = async (name: string, args: Record<string, unknown>): Promise<string> => {
        const label = toolLabel(name)
        if (label) emit?.({ type: 'tool_call', label })
        const full =
          name !== 'show_document'
            ? drawingsFull(blocks, maxDrawings)
            : blocks.some((b) => b.kind === 'document')
              ? 'An answer shows one document, and it has it. This one was not shown.'
              : null
        const drawing: WebBlockResult = !isComposer(name)
          ? await runWebBlockTool(name, mask.unmaskDeep(args), profile!, options.db, blocks, now(), maxDrawings)
          : full
            ? { block: null, text: full }
            : COMPOSERS[name](args, ledger, mask, known, now())
        const { block, text, bookingIds = [], redraw } = drawing
        carryOn()
        for (const id of bookingIds) used.add(id)
        teach(bookingIds.join(' '))
        if (block) {
          if ('bookingId' in block) for (const id of await inReach(block.bookingId)) known.add(id)
          recordBlock(block, redraw)
        }
        if (label) emit?.({ type: 'tool_result', label })
        return text
      }
      const threads =
        reach.threads && model
          ? createThreadTools({
              db: options.db,
              profile: profile!,
              now,
              async learn(ids) {
                for (const id of ids) used.add(id)
                for (const id of await inReach(ids.join(' '))) known.add(id)
                teach(ids.join(' '))
              },
              read: (text) => shortened(mask.mask(text), MAX_HISTORY_ANSWER_CHARS),
              show(text) {
                const gate = createAnswerGate(mask.restore, known)
                return (gate.push(text) + gate.flush()).trim()
              },
              spend: () => limiter.countThread(),
              send: (block) => emit?.({ type: 'block', block }),
              ask: (bookingId, question) =>
                askThread(
                  bookingId,
                  question,
                  model,
                  profile!,
                  controller.signal,
                  threadTimes(budget, Date.now() - startedAt).child,
                  [...new Set([...used, ...known])]
                )
            })
          : undefined
      // A Forecast card's own question or a first-view row always draws its block before the model is called.
      const card =
        emit && !aboutResult && ANALYSIS_NAMES.find((name) => FORECAST_CARD_QUESTIONS[name] === input.question.trim())
      let drawn = ''
      if (aboutResult) {
        recordBlock(aboutResult.block)
        drawn = aboutResult.text
      } else if (card) {
        drawn = await draw('show_analysis', { analysis: card })
      }
      // What it draws is the whole answer to a card or a row.
      if (drawn) maxDrawings = 1
      if (!model) {
        const text = aboutResult?.fallback ?? nothingSaid()
        const answer = { answer: text, citations: cited(text, known) }
        conclude(answer)
        return withExtras(answer)
      }
      const shape = emit && !drawn ? shapeAsked(input.question) : ''
      const contents: ModelContent[] = [
        ...input.history.flatMap((turn) => [
          { role: 'user' as const, parts: [{ text: mask.maskAsked(turn.question, isOwnQuestion(turn.question)) }] },
          {
            role: 'model' as const,
            parts: [
              { text: shortened(mask.mask(turn.answer), emit ? MAX_WEB_HISTORY_CHARS : MAX_HISTORY_ANSWER_CHARS) }
            ]
          }
        ]),
        {
          role: 'user' as const,
          parts: [
            // The model's own words, like an earlier answer: a name in them may be on no case.
            ...(shownBefore ? [{ text: mask.mask(shownBefore) }] : []),
            ...userParts(input, asked, Boolean(turn), drawn).map((p) => ({
              text: mask.maskAsked(p.text, isOwnQuestion(input.question))
            })),
            ...(shape ? [{ text: shape }] : [])
          ]
        }
      ]

      let proposed = false
      let reminded = false
      /** A document is a card too, so "it is on the card" is true once one is shown; a waiting approval still is not. */
      const claims = (text: string) =>
        claimsCard(blocks.some((b) => b.kind === 'document') ? text.replace(CARD_CLAUSE, documentClause) : text)
      // The reminder below brings two calls of its own, for the tool and its sentence, even after the last round.
      for (let round = 0; round < (emit ? MAX_WEB_TOOL_ROUNDS : MAX_TOOL_ROUNDS) + (reminded ? 2 : 0); round += 1) {
        const gate = createAnswerGate(mask.restore, known)
        // Text is released as it arrives only once a tool has returned: every round after the first.
        let live = false
        let space = ''
        /** Released as the answer will be trimmed, so the pieces join to it exactly. */
        const release = (out: string) => {
          const text = shown ? space + out : (space + out).trimStart()
          const ready = text.trimEnd()
          space = text.slice(ready.length)
          say(ready)
        }
        /** From the piece that completes a claim to a card nobody made, words wait here until the round ends. */
        let held = ''
        const onText = (piece: string) => {
          if (round === 0 || (reminded && !proposed)) return
          live = true
          held += gate.push(piece)
          if (!proposed && claims(shown + space + held)) return
          release(held)
          held = ''
        }
        const response = await callModel(model, {
          // Only the stream route has a reader that draws lists and tables: the web page and modal.
          systemInstruction: systemPrompt(
            input.persona,
            page,
            Boolean(turn),
            todayInMalaysia(now()),
            Boolean(emit),
            Boolean(threads)
          ),
          contents,
          tools: [
            ...TOOL_DECLARATIONS,
            ...(emit ? WEB_BLOCK_DECLARATIONS : []),
            ...(threads ? THREAD_DECLARATIONS : []),
            ...(turn ? WRITE_DECLARATIONS : [])
          ],
          signal: controller.signal,
          fetchImpl: options.fetchImpl,
          // Only the stream route has somewhere to send pieces.
          ...(emit && { onText, maxTokens: WEB_MAX_TOKENS })
        })
        carryOn()
        const candidate = response.candidates?.[0]
        if (!candidate) {
          // Blocked, or nothing came back. The reason is never the caller's to
          // fix, so it is not sent on.
          const answer = { answer: nothingSaid(), citations: [] }
          takeBack()
          conclude(answer)
          return withExtras(answer)
        }
        const parts = candidate.content?.parts ?? []
        const calls = parts.flatMap((part) => (part.functionCall ? [part.functionCall] : []))
        if (calls.length === 0) {
          const rest = held + (live ? '' : gate.push(parts.map((p) => p.text ?? '').join(' '))) + gate.flush()
          const words = (shown + space + rest).trim()
          // Asked again, a model can copy its last answer's "it is on the card" and call nothing.
          if (!proposed && claims(words)) {
            takeBack()
            if (reminded) break
            reminded = true
            contents.push({ role: 'model', parts }, { role: 'user', parts: [{ text: NO_CARD }] })
            continue
          }
          // The same for a shape the question names: "the flowchart is ready", with none drawn, or one refused.
          const made = blocks.some((b) => b.kind === 'diagram' || b.kind === 'document' || b.kind === 'what_if')
          if (shape && !reminded && !made && !CUT_SHORT.test(candidate.finishReason ?? '')) {
            takeBack()
            reminded = true
            contents.push({ role: 'model', parts }, { role: 'user', parts: [{ text: `${NOT_SHOWN} ${shape}` }] })
            continue
          }
          if (live) release(rest)
          const cut = CUT_SHORT.test(candidate.finishReason ?? '')
          const text = cut
            ? `${words} This answer was cut short.`.trim()
            : words || (aboutResult?.fallback ?? nothingSaid())
          const answer = { answer: text, citations: cited(text, known) }
          conclude(answer, cut ? 'cut_short' : 'complete')
          // Follow-up questions come from the model after a finished streamed answer only;
          // `answer` is already sent, so a slow or failed call never delays or spoils it.
          if (emit && !cut && words.length > 0 && !caller?.aborted) {
            suggestions = await generateSuggestions({
              model,
              signal: controller.signal,
              fetchImpl: options.fetchImpl,
              persona: input.persona,
              mask,
              history: input.history,
              question: input.question,
              answer: answer.answer,
              citations: answer.citations,
              isOwnQuestion,
              page
            })
            if (suggestions.length > 0 && !caller?.aborted) emit({ type: 'suggestions', questions: suggestions })
          }
          return withExtras(answer)
        }
        // Words ahead of a tool call are not the answer.
        takeBack()
        const results: { name: string; text: string }[] = []
        /** The threads this round asks, run together once its other tools are done. */
        const asks: { ask: ThreadAsk; result: { name: string; text: string } }[] = []
        for (const call of calls) {
          const name = call.name ?? ''
          // A tool can say something about the booking it was asked for without writing its id back.
          const about = mask.unmaskDeep(call.args ?? {}).bookingId
          if (typeof about === 'string') for (const id of await inReach(about.toUpperCase())) used.add(id)
          if (turn && name.startsWith('propose_')) {
            const args = mask.restoreProposal(call.args ?? {})
            // A title is the model's own words on a card, so it passes the same gate as an answer.
            if (args && typeof call.args?.title === 'string') {
              const gate = createAnswerGate(mask.restore, new Set([...known, String(args.bookingId)]))
              args.title = gate.push(call.args.title) + gate.flush()
            }
            const action = args ? await turn.propose(name, args) : 'Invalid or unavailable action. No change made.'
            carryOn()
            if (typeof action !== 'string') {
              proposed = true
              if (allowedBookingIds.has(action.bookingId)) known.add(action.bookingId)
              emit?.({ type: 'action', action })
            }
            results.push({
              name,
              text:
                typeof action === 'string'
                  ? action
                  : 'Pending approval. The change has not happened. Never describe it as done.'
            })
            continue
          }
          if (emit && isWebBlockTool(name)) {
            results.push({ name, text: await draw(name, call.args ?? {}) })
            continue
          }
          const label = toolLabel(name)
          if (label) emit?.({ type: 'tool_call', label })
          if (threads && isThreadTool(name)) {
            // The question stays masked here: a person sees it, so it passes the answer's gate.
            const read = await threads.use(name, { ...call.args, bookingId: about })
            carryOn()
            const result = { name, text: typeof read === 'string' ? read : '' }
            results.push(result)
            if (typeof read !== 'string') asks.push({ ask: read, result })
            if (label) emit?.({ type: 'tool_result', label })
            continue
          }
          const args = mask.unmaskDeep(call.args ?? {})
          const text = plainWaits(await runTool(name, args as ToolInput, profile!, options.db, Boolean(turn), used))
          carryOn()
          for (const id of await inReach(text)) known.add(id)
          carryOn()
          teach(text)
          results.push({ name, text })
          if (label) emit?.({ type: 'tool_result', label })
        }
        if (asks.length > 0) {
          clearTimeout(timer)
          timer = setTimeout(() => controller.abort(), threadTimes(budget, Date.now() - startedAt).left)
          const done = await Promise.all(asks.map(({ ask }) => ask.run()))
          carryOn()
          done.forEach(({ text, card }, i) => {
            asks[i]!.result.text = text
            blocks.push(card)
            toSave.push(card)
          })
        }
        const read = results.map((r) => ({ name: r.name, result: mask.mask(r.text) }))
        for (const { name, result } of read) ledger.add(name, result)
        contents.push({ role: 'model', parts })
        contents.push({
          role: 'user',
          parts: read.map(({ name, result }) => ({ functionResponse: { name, response: { result } } }))
        })
      }
      // The model was still asking for facts when the cap closed the loop. Its
      // answers so far are not in hand, so say so rather than answer blind.
      const answer = {
        answer: aboutResult?.fallback ?? nothingSaid(),
        citations: cited(aboutResult?.fallback ?? '', known)
      }
      conclude(answer)
      return withExtras(answer)
    } catch (e) {
      // An analysis, a first-view block or a thread's answer already shown answers the question without the model.
      if (!caller?.aborted && (blocks.some((b) => b.kind === 'analysis') || threadAnswered() || Boolean(aboutResult))) {
        console.error('ask mortar:', e instanceof Error ? e.message : String(e))
        takeBack()
        const text = aboutResult?.fallback ?? nothingSaid()
        const answer = { answer: text, citations: cited(text, known) }
        conclude(answer)
        return withExtras(answer)
      }
      // A failure or the deadline: the route sends its fallback next. A person who stopped is sent nothing.
      unfinished = shown
      if (!caller?.aborted) takeBack()
      throw e
    } finally {
      if (caller?.aborted && !final)
        await turn?.withdraw().catch((e) => console.error('ask mortar: could not cancel:', String(e)))
      turn?.close()
      clearTimeout(timer)
      // Last, so a Stop that lands while saving cannot withdraw the proposals of a finished answer.
      if (dependenciesRead) {
        const kept = await thread?.save({
          question: input.question,
          ...(final
            ? {
                answer: final.answer,
                status: final.status,
                citations: final.citations,
                actions: turn?.actions ?? [],
                blocks: toSave,
                suggestions
              }
            : {
                answer: unfinished,
                status: caller?.aborted ? 'stopped' : 'failed',
                citations: [],
                actions: [],
                // A first-view row's drawing was whole before the model began, and it says which row was asked about.
                blocks: aboutResult ? toSave : [],
                suggestions: []
              }),
          bookingIds: [...new Set([...used, ...known])]
        })
        if (kept) emit?.({ type: 'saved' })
      }
    }
  }

  /**
   * Today's question to a booking's thread: the plain answer flow with that thread's own saved turns, saved there. With
   * no `emit`, `conversation` or `reach.threads` it is offered only the read-only tools. It never throws, so a thread
   * that fails costs only its own part.
   */
  async function askThread(
    bookingId: string,
    question: string,
    model: ModelTarget,
    profile: StaffProfile,
    signal: AbortSignal,
    budgetMs: number,
    from: readonly string[]
  ): Promise<ThreadReply> {
    let bookingIds: string[] = []
    try {
      const thread = await openThread(options.db.chats!, profile.id, bookingId, now)
      if (!thread.id) return { answer: null, bookingIds }
      const save: OpenThread['save'] = (turn) => {
        bookingIds = turn.bookingIds
        return thread.save(turn)
      }
      const input = { question, persona: profile.persona, bookingId, history: [], image: null, page: null }
      const kept = { ...thread, save }
      const { answer } = await ask(input, model, signal, undefined, profile, undefined, kept, undefined, {
        budgetMs,
        from
      })
      return { answer, bookingIds }
    } catch (e) {
      if (!signal.aborted) console.error('ask mortar: thread:', e instanceof Error ? e.message : String(e))
      return { answer: null, bookingIds }
    }
  }

  /** `POST /api/assistant`. */
  const handleAssistant: ((ctx: { req: Request; profile: StaffProfile }) => Promise<Response>) & {
    stream?: (ctx: { req: Request; profile: StaffProfile }) => Promise<Response>
  } = async function ({ req, profile }: { req: Request; profile: StaffProfile }): Promise<Response> {
    const posted = await body(req)
    const parsed = readAssistantRequest(posted ? { ...posted, persona: profile.persona } : null)
    if (parsed instanceof Response) return parsed
    if (parsed.bookingId) {
      if (!(await canAccess(parsed.bookingId, profile))) return json({ error: 'booking not found' }, 404)
    }
    if (!target) return json({ fallback: true }, 503)
    const limited = limiter.check(clientIp(req))
    if (limited) return limited
    // A caller who closes the panel should not leave a model call running to
    // the end of its answer, so the deadline is also the request's own signal.
    const disconnect = new AbortController()
    if (req.signal.aborted) disconnect.abort()
    req.signal.addEventListener('abort', () => disconnect.abort(), { once: true })
    try {
      return json(await ask(parsed, target, disconnect.signal, undefined, profile))
    } catch (e) {
      // A model failure is a server fault on our side, so it is logged (the
      // message, never the key, the image or the question) and refused as one.
      console.error('ask mortar:', e instanceof Error ? e.message : String(e))
      return modelErrorResponse(e)
    }
  }
  handleAssistant.stream = async ({ req, profile }: { req: Request; profile: StaffProfile }): Promise<Response> => {
    const posted = await body(req)
    const parsed = readAssistantRequest(posted ? { ...posted, persona: profile.persona } : null, { allowAbout: true })
    if (parsed instanceof Response) return parsed
    if (parsed.bookingId) {
      if (!(await canAccess(parsed.bookingId, profile))) return json({ error: 'booking not found' }, 404)
    }
    let aboutResult: AboutBlockResult | undefined
    if (parsed.about) {
      const resolved = await runAboutBlock(parsed.about, profile, options.db, now(), options.readyEmails)
      if (!resolved) return json({ error: 'not found' }, 404)
      aboutResult = resolved
    }
    if (!target && !aboutResult) return json({ fallback: true }, 503)
    const model = target
    if (model) {
      const limited = limiter.check(clientIp(req))
      if (limited) return limited
    }
    let thread: OpenThread | undefined
    if (posted?.save === true && options.db.chats) {
      thread = await openThread(options.db.chats, profile.id, parsed.bookingId ?? parsed.about?.bookingId ?? null, now)
    }
    const encoder = new TextEncoder()
    const disconnect = new AbortController()
    let canceled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (event: AssistantStreamEvent) => {
          if (!canceled) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        }
        const onAbort = () => disconnect.abort()
        req.signal.addEventListener('abort', onAbort, { once: true })
        if (req.signal.aborted) onAbort()
        const threads = Boolean(thread?.id) && !parsed.bookingId && !aboutResult
        void ask(parsed, model, disconnect.signal, send, profile, undefined, thread, aboutResult, { threads })
          .catch((e) => {
            if (disconnect.signal.aborted) return
            console.error('ask mortar:', e instanceof Error ? e.message : String(e))
            send({ type: 'error', message: 'Mortar AI could not check. Try again.' })
          })
          .finally(() => {
            req.signal.removeEventListener('abort', onAbort)
            if (!canceled) controller.close()
          })
      },
      cancel() {
        canceled = true
        disconnect.abort()
      }
    })
    // Each event is its own chunk, and these stop a proxy from holding or rewriting them.
    const headers = {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no'
    }
    return new Response(stream, { headers })
  }
  async function answerAs(
    profile: StaffProfile,
    question: string,
    key: string,
    write?: WriteContext
  ): Promise<{ answer: string; actions?: AssistantAction[] } | { busy: true } | { unavailable: true }> {
    const parsed = readAssistantRequest({ question, persona: profile.persona })
    if (parsed instanceof Response || !target) return { unavailable: true }
    if (limiter.check(key)) return { busy: true }
    const { answer, actions } = await ask(parsed, target, undefined, undefined, profile, write)
    return actions ? { answer, actions } : { answer }
  }
  return Object.assign(handleAssistant, { answerAs })
}

function toolLabel(name: string): string | null {
  const labels: Record<string, string> = {
    find_bookings: 'Looking Up Bookings',
    get_case: 'Reading A Booking',
    get_my_queue: 'Checking Your Queue',
    get_forecast_summary: 'Checking The Forecast',
    search_playbooks: 'Reading The Playbooks',
    show_buyer_message: 'Drafting A Message To The Buyer',
    show_booking_progress: 'Drawing Booking Progress',
    show_forecast_chart: 'Drawing The Forecast',
    show_analysis: 'Working Out The Figures',
    list_threads: 'Looking Through Your Threads',
    read_thread: 'Reading A Thread',
    ask_thread: 'Asking Your Threads',
    show_projection: 'Projecting The Past Pace',
    show_what_if: 'Working Out The What-If',
    show_figures: 'Drawing The Figures',
    show_diagram: 'Drawing A Diagram',
    show_document: 'Writing The Document'
  }
  return labels[name] ?? null
}

/** Every question Mortar writes on a button. */
const OWN_QUESTIONS = new Set([QUEUE_QUESTION.question, ...ASK_QUESTIONS.map((q) => q.question)])

const wordsIn = (text: string, shortest = 3) =>
  new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= shortest)
  )

/** More bookings than this share a surname, not a person, so the model searches instead. */
const NAMED_LIMIT = 5

/** The bookings whose buyer's name shares the most words with `text`. */
function buyersNamed(text: string, bookings: readonly Booking[]): string[] {
  const words = wordsIn(text)
  const shared = bookings.map((b) => [...wordsIn(b.buyer.name)].filter((w) => words.has(w)).length)
  const best = Math.max(0, ...shared)
  const named = best === 0 ? [] : bookings.filter((_, i) => shared[i] === best)
  return named.length > NAMED_LIMIT ? [] : named.map((b) => b.id)
}

/**
 * Every booking `text` may be about, for what a saved turn depends on: a buyer named by two words or by one that few
 * buyers share, a unit, or an ID however it is written. Wider than `buyersNamed`, which picks whom the model is told about.
 */
function namedAnywhere(text: string, bookings: readonly Booking[]): string[] {
  const flat = (value: string) =>
    ` ${
      value
        .toLowerCase()
        .match(/\p{L}+|\p{N}+/gu)
        ?.join(' ') ?? ''
    } `
  const said = flat(text)
  // Two letters are a whole name for many buyers: Ng, Su, Oh.
  const nameWords = (value: string) => wordsIn(value, 2)
  const words = nameWords(text)
  const byWord = [...words].flatMap((word) => {
    const named = bookings.filter((b) => nameWords(b.buyer.name).has(word))
    return named.length > NAMED_LIMIT ? [] : named
  })
  const written = bookings.filter(
    (b) =>
      [b.buyer.name, b.unit, b.id].some((value) => said.includes(flat(value))) ||
      [...nameWords(b.buyer.name)].filter((word) => words.has(word)).length > 1
  )
  return [...byWord, ...written].map((b) => b.id)
}

/** Title Case reads as names to the masker, so Mortar's own buttons hide only people taught from a case. */
const isOwnQuestion = (question: string) => OWN_QUESTIONS.has(question.trim())

/** What the panel shows when the model gave no answer to ground. */
const WHICH_BOOKING = 'Which booking? Name it by its id, in the form BK-0042, and ask again.'

const asksChange = (question: string) => /\b(add|create|mark|complete|close|confirm|dismiss)\b/i.test(question)

/** A change asked for with no booking to put it on: say what is missing, not that the data lacks it. */
function noAnswer(input: AssistantRequest, canPropose: boolean): string {
  const named = input.bookingId || input.page?.bookingId || /\bBK-\d+/i.test(input.question)
  return canPropose && asksChange(input.question) && !named ? WHICH_BOOKING : NO_ANSWER
}

const SEE_DRAWING = 'Here is what the records show.'
const SEE_THREADS = 'Here is what your threads answered.'
const NO_ANSWER = "Mortar's data does not hold the answer to that. Try asking which bookings it is waiting on."

/**
 * The question itself. An attached image stays on the server: it cannot be
 * masked, so it is not sent until #679 decides how images may reach the model.
 */
function userParts(
  input: AssistantRequest,
  named: readonly string[],
  canPropose: boolean,
  /** What Mortar has already shown for this question. */
  drawn: string
): { text: string }[] {
  const buyer = named.length > 0 ? ` That buyer is on ${named.join(', ')}.` : ''
  // Said beside the request, or the model asks "Shall I?" in words and the person never gets a card to approve.
  const change =
    canPropose && asksChange(input.question) && !input.question.trim().endsWith('?')
      ? ' If one booking fits, propose this now without asking first: the person decides on the card.'
      : ''
  const onCase = input.bookingId ? ` The person is looking at booking ${input.bookingId} on screen.` : ''
  const held = input.image
    ? ' The person attached an image, but images are not sent to you. Say you could not read it.'
    : ''
  return [{ text: `${input.question}${buyer}${onCase}${held}${change}${drawn && `\n\nMortar's analysis: ${drawn}`}` }]
}

/** An answer that says a proposal is waiting. */
const CLAIMS_CARD =
  /\b(?:waiting (?:for|on)|awaiting|pending) your approval\b|\bon the card\b|\bput (?:up )?(?:a|the) card\b|\bI(?:['\u2019]ve| have|['\u2019]m| am) propos(?!\w*\s+(?:nothing|none|no)\b)/i
/** One clause at a time, through bold, and not when the clause denies it first: "nothing is waiting for your approval". */
const claimsCard = (text: string) =>
  text
    .replace(/[*_]/g, '')
    .split(/[.!?,;\n]|\b(?:and|but)\b/i)
    .some((clause) => {
      const at = clause.search(CLAIMS_CARD)
      return at >= 0 && !/\b(?:no|not|nothing|none|never)\b|n['\u2019]t\b/i.test(clause.slice(0, at))
    })
const CARD_CLAUSE = /[^.!?;\n]*\bon the card\b[^.!?;\n]*/gi
/** Drops a clause that says only that one document is on its card. Any other subject, or one more, keeps it. */
const documentClause = (clause: string) =>
  /^\W*(?:(?:the|your|this|that|a) )?(?:(?!and |task|change|update|proposal|reminder)[\w'\u2019-]+ ){0,3}(?:memo|document|email|letter|note|report|checklist|agenda|minutes|procedure|message|draft) (?:is|are|sits) (?:now |ready )?on the card\W*$/i.test(
    clause
  )
    ? ''
    : clause
const NO_CARD =
  'No card exists: no propose tool made one for this question. If you have a propose tool and the person asked for a change, call it now. Otherwise answer again without mentioning a card or a proposal.'
const NOT_SHOWN = 'Nothing was drawn or written yet. If you must ask the person something first, ask only that.'

/** How each provider says an answer hit the length limit. */
const CUT_SHORT = /^(?:max_tokens|length)$/i

/**
 * The booking ids an answer names, for the panel to link. An id is only linked
 * when it is in `known`: handed over by a tool in this request, or one the person
 * may see that the page, the question's buyer or an earlier answer already named.
 */
function cited(answer: string, known: ReadonlySet<string>): string[] {
  const ids = writtenIds(answer)
    .map(plainId)
    .filter((id) => known.has(id))
  return [...new Set(ids)]
}

/**
 * A long earlier answer, cut before the word the limit falls in, so no amount, id or token is halved. Chinese has
 * no spaces between words and is cut where it stands.
 */
const shortened = (answer: string, max: number) =>
  answer.length <= max
    ? answer
    : `${answer
        .slice(0, max)
        .replace(/[^\s\u2e80-\uffff]*$/, '')
        .trimEnd()} ...`

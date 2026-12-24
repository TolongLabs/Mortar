/**
 * Model-written follow-up questions shown under a finished streamed answer.
 *
 * Runs as one small, bounded structured-output call after `answer` is sent.
 * Every returned question is checked against the turn's masking, cited
 * bookings, length limits and prior questions. There is no written fallback
 * list: when none survive the checks (after one retry), nothing is sent.
 */
import { type Persona } from '@mortar/core'
import { createAnswerGate, plainId, writtenIds } from './answer-stream'
import type { AssistantPage, HistoryTurn } from './guardrails'
import { inAWord, WRITTEN_TOKEN, type createTurnMask } from './mask-turn'
import { callModel, type ModelTarget } from './model'

export const SUGGESTIONS_MAX_TOKENS = 128
export const SUGGESTIONS_TIMEOUT_MS = 5_000
export const MAX_SUGGESTIONS = 3
/** Models overshoot the length they are asked for by a word or three, so what is kept is a little longer than that. */
const ASKED_WORDS = 7
export const MAX_SUGGESTION_WORDS = 10
export const MAX_SUGGESTION_CHARS = 60
const MAX_HISTORY_FOR_SUGGESTIONS = 3
const MAX_HISTORY_ANSWER_FOR_SUGGESTIONS = 400
const MAX_CURRENT_ANSWER_FOR_SUGGESTIONS = 2_400
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/
const HIDDEN_WORD = /\bhidden\b/i
const UNAVAILABLE = '[unavailable booking]'

const DESK_SUMMARY: Record<Persona, string> = {
  'sales-admin': 'Sales Admin (buyer relationship, Today list, releasing a unit)',
  'loan-admin': 'Loan Admin (loan paperwork, panel banks, chasing bank applications)',
  'legal-admin': 'Legal Admin (law firms, SPA appointment and signing)',
  manager: 'Manager (oversight of all bookings and follow-through across desks)'
}

/** Strict JSON schema with no unsupported minItems/maxItems/maxLength keywords (enforced in code instead). */
export const SUGGESTIONS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: { type: 'string' }
    }
  },
  required: ['questions'],
  additionalProperties: false
}

const normToken = (written: string) =>
  written
    .toUpperCase()
    .replace(/[[\]\\]/g, '')
    .replace(' ', '_')

const normQuestion = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const shorten = (text: string, max: number) =>
  text.length <= max
    ? text
    : `${text
        .slice(0, max)
        .replace(/[^\s\u2e80-\uffff]*$/, '')
        .trimEnd()} ...`

function systemPrompt(persona: Persona): string {
  return `You write 1 to 3 short follow-up questions a person on a Malaysian property developer's staff might ask next after reading the latest answer.
Desk: ${DESK_SUMMARY[persona] ?? DESK_SUMMARY['sales-admin']}.
Mortar can only look up or work out:
- bookings (search by unit, project, buyer, bank, law firm, stage, or days stalled)
- one booking's details (owners, missing papers, bank applications, financing risk, confirmed events, open tasks, messages)
- the desk's queue (stalled bookings, open tasks, readings awaiting review)
- forecast figures (day-30 SPA outlook, approvals, appointments, waiting groups, turnaround, exits, second-bank outcomes)
- staff playbooks (written guidance for stalls)
- a projection of the past pace, up to 12 months ahead (SPA signings, new bookings, booking value)
- comparisons (with nearby projects, or between bookings, banks, unit types or months), as a chart or a table when asked
- a draft message, plan or summary for the person to use themselves
Rules:
- Each question is about what was just said and asks a different next thing to know, see drawn or have drafted.
- When a page is given, prefer a next thing that fits the work of that page.
- At most ${ASKED_WORDS} words each. A longer one is thrown away.
- End every question with ?.
- Write it as a plain sentence, with capitals only for the first word, names and terms such as SPA, LO and EPF.
- Name a person (using their exact [NAME_1] placeholder) or a booking id (e.g. BK-0042) only if the latest answer used it.
- Never ask to change, add, update, close, confirm, dismiss, approve, send or delete anything.
- Never ask for a promise, prediction guarantee, credit or loan decision, or legal judgement.
- Never repeat the question just asked or any earlier question in the chat.
- Never mention placeholders, "hidden", or internal field names.
- Reply only as JSON: {"questions":["..."]}.`
}

function writtenTokens(text: string): string[] {
  const out: string[] = []
  const re = new RegExp(WRITTEN_TOKEN.source, WRITTEN_TOKEN.flags)
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const token = m[0]
    if (!inAWord(token, text[m.index - 1] ?? '')) out.push(token)
  }
  return out
}

function validateSuggestions(
  candidates: readonly unknown[],
  mask: ReturnType<typeof createTurnMask>,
  answerNameTokens: ReadonlySet<string>,
  citedIds: ReadonlySet<string>,
  asked: ReadonlySet<string>
): string[] {
  const accepted: string[] = []
  const seen = new Set<string>()
  for (const raw of candidates) {
    if (accepted.length >= MAX_SUGGESTIONS) break
    if (typeof raw !== 'string') continue
    const trimmed = raw.trim()
    if (!trimmed || CONTROL_CHARS.test(trimmed)) continue
    // Drop any non-name token, any name token the answer did not use, and any token that cannot restore cleanly.
    const tokens = writtenTokens(trimmed)
    if (
      tokens.some((t) => !normToken(t).startsWith('NAME_') || !answerNameTokens.has(normToken(t)) || !mask.restore(t))
    ) {
      continue
    }
    const gate = createAnswerGate(mask.restore, citedIds)
    const restored = (gate.push(trimmed) + gate.flush()).trim()
    if (!restored) continue
    if (restored.includes(UNAVAILABLE) || restored.includes('[') || restored.includes(']')) continue
    if (writtenTokens(restored).length > 0 || HIDDEN_WORD.test(restored)) continue
    if (!restored.endsWith('?')) continue
    if (restored.length > MAX_SUGGESTION_CHARS) continue
    if (restored.split(/\s+/).filter(Boolean).length > MAX_SUGGESTION_WORDS) continue
    if (writtenIds(restored).some((id) => !citedIds.has(plainId(id)))) continue
    const key = normQuestion(restored)
    if (!key || asked.has(key) || seen.has(key)) continue
    seen.add(key)
    accepted.push(restored)
  }
  return accepted
}

function parseQuestions(text: string): unknown[] | null {
  try {
    const cleaned = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')
    const parsed = JSON.parse(cleaned) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const questions = (parsed as Record<string, unknown>).questions
    return Array.isArray(questions) ? questions : null
  } catch {
    return null
  }
}

export interface GenerateSuggestionsInput {
  model: ModelTarget
  signal: AbortSignal
  fetchImpl?: typeof fetch
  persona: Persona
  mask: ReturnType<typeof createTurnMask>
  history: readonly HistoryTurn[]
  question: string
  answer: string
  citations: readonly string[]
  isOwnQuestion: (question: string) => boolean
  /** The page the person is on, or was on before Mortar AI. Its booking is one they may open. */
  page?: AssistantPage | null
  timeoutMs?: number
}

/**
 * Asks the model for 1 to 3 follow-up questions about the answer just sent.
 * Never throws: failures are logged with one fixed line and return `[]`.
 */
export async function generateSuggestions(input: GenerateSuggestionsInput): Promise<string[]> {
  if (input.signal.aborted) return []
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? SUGGESTIONS_TIMEOUT_MS)
  const onAbort = () => controller.abort()
  input.signal.addEventListener('abort', onAbort, { once: true })

  try {
    const recent = input.history.slice(-MAX_HISTORY_FOR_SUGGESTIONS)
    const maskedAnswer = shorten(input.mask.mask(input.answer), MAX_CURRENT_ANSWER_FOR_SUGGESTIONS)
    const answerNameTokens = new Set(
      writtenTokens(maskedAnswer)
        .map(normToken)
        .filter((t) => t.startsWith('NAME_'))
    )
    const citedIds = new Set(input.citations)
    const asked = new Set([input.question, ...input.history.map((t) => t.question)].map(normQuestion).filter(Boolean))

    const lines: string[] = []
    if (input.page) {
      const { name, bookingId, from } = input.page
      lines.push(
        `${from ? 'Page they were on before this chat' : 'Page they are on'}: ${name}${bookingId ? ` for ${bookingId}` : ''}`
      )
    }
    if (recent.length > 0) {
      lines.push('Earlier turns:')
      for (const turn of recent) {
        lines.push(`Q: ${input.mask.maskAsked(turn.question, input.isOwnQuestion(turn.question))}`)
        lines.push(`A: ${shorten(input.mask.mask(turn.answer), MAX_HISTORY_ANSWER_FOR_SUGGESTIONS)}`)
      }
      lines.push('')
    }
    lines.push(`Latest question: ${input.mask.maskAsked(input.question, input.isOwnQuestion(input.question))}`)
    lines.push(`Latest answer: ${maskedAnswer}`)

    const userText = lines.join('\n')
    const system = systemPrompt(input.persona)

    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (controller.signal.aborted) return []
      const res = await callModel(input.model, {
        systemInstruction: system,
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        tools: [],
        json: SUGGESTIONS_SCHEMA,
        maxTokens: SUGGESTIONS_MAX_TOKENS,
        signal: controller.signal,
        fetchImpl: input.fetchImpl
      })
      if (controller.signal.aborted) return []
      if (res.promptFeedback?.blockReason) return []
      const text = (res.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      const raw = parseQuestions(text)
      if (!raw) {
        console.error('ask mortar: suggestions failed')
        return []
      }
      const kept = validateSuggestions(raw, input.mask, answerNameTokens, citedIds, asked)
      if (kept.length > 0) return kept
    }
    return []
  } catch {
    if (!input.signal.aborted) console.error('ask mortar: suggestions failed')
    return []
  } finally {
    clearTimeout(timer)
    input.signal.removeEventListener('abort', onAbort)
  }
}

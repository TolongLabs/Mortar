import { lstat, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { checkToolCall } from './gates'
import { resolveIdentity } from './identity'
import { filterReply, maskText } from './outputFilter'
import { cleanText, detectInjection, fenceData, newMarker, quarantine, systemRules } from './quarantine'
import { renderReplies, TEMPLATE_GUIDE } from './replies'
import { createSandbox } from './sandbox'
import {
  MAX_CONCURRENT,
  MAX_CONCURRENT_PER_GROUP,
  MAX_TOOL_CALLS,
  MAX_TOOL_ROUNDS,
  QUESTION_TIMEOUT_MS,
  type AgentDeps,
  type ChatMessage,
  type IncomingMessage,
  type Sandbox,
  type SandboxFile,
  type SandboxLimits
} from './types'

const MAX_MEDIA = 6
const MAX_MEDIA_BYTES = 10 * 1024 * 1024
const MEDIA_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.txt'])

/** Test seams only; `AgentDeps` stays as the contract has it. */
export interface AnswerOptions {
  createSandbox?: (files: SandboxFile[], limits?: Partial<SandboxLimits>) => Promise<Sandbox>
  timeoutMs?: number
}

let running = 0
const perGroup = new Map<string, number>()

/** detectInjection reads only the start of a text, so walk the whole of it in overlapping chunks. */
export function scanInjection(raw: string): boolean {
  // Clean first: invisible characters must not push a phrase apart across chunks.
  const text = cleanText(raw)
  const CHUNK = 2000
  const STEP = CHUNK - 200
  for (let i = 0; i === 0 || i < text.length; i += STEP) {
    if (detectInjection(text.slice(i, i + CHUNK)).suspicious) return true
  }
  return false
}

/** `answer` never rejects and a failing logger never changes its result. */
export async function answer(msg: IncomingMessage, deps: AgentDeps, opts: AnswerOptions = {}): Promise<string | null> {
  const safe: AgentDeps = {
    ...deps,
    log: {
      event(name, fields) {
        try {
          deps.log.event(name, fields)
        } catch {
          return // a broken logger must not decide whether a client gets an answer
        }
      }
    }
  }
  try {
    return await answerInner(msg, safe, opts)
  } catch {
    return null
  }
}

async function answerInner(msg: IncomingMessage, deps: AgentDeps, opts: AnswerOptions): Promise<string | null> {
  const identity = resolveIdentity(msg, deps.config)
  if (!identity) {
    deps.log.event('no_identity', {})
    return null
  }
  if (running >= MAX_CONCURRENT || (perGroup.get(msg.chatId) ?? 0) >= MAX_CONCURRENT_PER_GROUP) {
    deps.log.event('busy', { bookingId: identity.bookingId })
    return null
  }
  running += 1
  perGroup.set(msg.chatId, (perGroup.get(msg.chatId) ?? 0) + 1)
  const started = Date.now()
  const stats = { rounds: 0, calls: 0, allowed: 0, refused: 0, edits: 0, media: 0, mediaDropped: 0 }
  let verdict = 'null'
  let sandbox: Sandbox | undefined
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? QUESTION_TIMEOUT_MS)
  try {
    const marker = newMarker()
    const q = quarantine(msg.body, marker)
    const raw = await bounded(deps.mortar.getCase(identity.bookingId), controller.signal)
    // The model never sees the booking ID: swap it, then mask every known name.
    // Word bounds keep BK-10 from eating the start of BK-1001, which must still flag as another booking.
    const idPattern = new RegExp(String.raw`\b${identity.bookingId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\b`, 'gi')
    const swapped = raw.text.replace(idPattern, 'this booking')
    const caseData = { ...raw, text: maskText(swapped, raw.known).text }
    // Scan the swapped text: the own ID is expected, another booking's ID still flags.
    // Words written by people in the case's messages or in sent files reach the model, so no edit may be automatic then.
    // Only the first messages header counts: a message body can hold a forged "recent messages: none" line.
    const lines = swapped.split('\n')
    const header = lines.findIndex((l) => l.startsWith('recent messages:'))
    const othersWords =
      header === -1 ||
      lines[header] !== 'recent messages: none' ||
      lines.slice(header + 1).some((l) => l.trim().length > 0) ||
      msg.mediaPaths.length > 0
    let suspicious = othersWords || q.suspicious || scanInjection(swapped) || scanInjection(caseData.text)

    const media = await safeMedia(msg.mediaPaths, deps.mediaRoot)
    stats.media = media.files.length
    stats.mediaDropped = media.dropped
    const files: SandboxFile[] = [{ name: 'case.txt', content: caseData.text }, ...media.files]
    const creating = (opts.createSandbox ?? createSandbox)(files, deps.limits)
    try {
      sandbox = await bounded(creating, controller.signal)
    } catch (e) {
      // A sandbox that finishes after the timeout would otherwise never be destroyed.
      void creating.then(
        (late) => late.destroy(),
        () => undefined
      )
      throw e
    }

    const messages: ChatMessage[] = [
      { role: 'system', content: `${systemRules(marker)}\n${TEMPLATE_GUIDE}` },
      { role: 'user', content: `The sender is this booking's ${identity.role}.\n${q.block}` }
    ]
    let final = ''
    let capped = false
    while (stats.rounds < MAX_TOOL_ROUNDS && !capped) {
      stats.rounds += 1
      if (controller.signal.aborted) throw new Error('timeout')
      const res = await bounded(deps.model.complete(messages, controller.signal), controller.signal)
      if (res.toolCalls.length === 0) {
        final = res.text
        break
      }
      messages.push({ role: 'assistant', content: res.text, toolCalls: res.toolCalls })
      for (const call of res.toolCalls) {
        let reply: string
        if (stats.calls >= MAX_TOOL_CALLS) {
          capped = true
          reply = 'refused: too many tool calls'
        } else {
          stats.calls += 1
          const decision = checkToolCall(
            { name: call.name, args: call.args },
            { identity, suspicious, current: caseData.current, editsSoFar: stats.edits }
          )
          if (decision.verdict === 'refuse') {
            stats.refused += 1
            reply = `refused: ${decision.reason}`
          } else if (decision.gate === 'read') {
            stats.allowed += 1
            if (controller.signal.aborted) throw new Error('timeout')
            const out = await bounded(sandbox.run(decision.call), controller.signal)
            const masked = maskText(out.output, raw.known).text
            if (scanInjection(out.output) || scanInjection(masked)) suspicious = true
            reply = fenceData('tool output', masked, marker)
          } else {
            if (controller.signal.aborted) throw new Error('timeout')
            await bounded(deps.sink.submit(decision), controller.signal)
            stats.edits += 1
            reply = 'recorded for a staff member to check'
          }
        }
        messages.push({ role: 'tool', content: reply, toolCallId: call.id })
      }
    }
    // The model's text is only ever JSON naming templates; code writes the sentence from checked facts.
    const rendered = renderReplies(final, swapped, { editRecorded: stats.edits > 0 })
    if (rendered === null) {
      verdict = 'bad_template'
      return null
    }
    const filtered = filterReply(rendered, raw.known)
    if (filtered.blocked || !filtered.text.trim()) {
      verdict = filtered.blocked ? 'blocked' : 'empty'
      return null
    }
    verdict = 'sent'
    return filtered.text
  } catch (e) {
    verdict = `error:${e instanceof Error ? e.name : 'unknown'}`
    return null
  } finally {
    clearTimeout(timer)
    running -= 1
    const left = (perGroup.get(msg.chatId) ?? 1) - 1
    if (left <= 0) perGroup.delete(msg.chatId)
    else perGroup.set(msg.chatId, left)
    try {
      await sandbox?.destroy()
    } catch (e) {
      verdict += `;destroy:${e instanceof Error ? e.name : 'unknown'}`
    }
    deps.log.event('question', { bookingId: identity.bookingId, ms: Date.now() - started, verdict, ...stats })
  }
}

/** Rejects when the question timer fires, even if the wrapped call ignores the signal. */
/** Exported for its unit test only; not in index.ts. */
export function bounded<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  // The work was already started; a late rejection must not surface as an unhandled one and stop the host.
  work.catch(() => undefined)
  if (signal.aborted) return Promise.reject(new Error('timeout'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new Error('timeout'))
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

async function safeMedia(paths: string[], mediaRoot: string): Promise<{ files: SandboxFile[]; dropped: number }> {
  const files: SandboxFile[] = []
  let dropped = Math.max(0, paths.length - MAX_MEDIA)
  const root = await realpath(mediaRoot).catch(() => null)
  for (const p of paths.slice(0, MAX_MEDIA)) {
    try {
      if (!root) throw new Error('no root')
      const real = await realpath(p)
      if (real !== root && !real.startsWith(root + path.sep)) throw new Error('outside')
      const info = await lstat(p)
      // lstat on the given path refuses a symlink as the last step; realpath above covers the folders.
      if (!info.isFile() || info.size > MAX_MEDIA_BYTES) throw new Error('not plain')
      const ext = path.extname(p).toLowerCase()
      files.push({
        name: `paper-${files.length + 1}${MEDIA_EXTENSIONS.has(ext) ? ext : ''}`,
        content: await readFile(real)
      })
    } catch {
      dropped += 1
    }
  }
  return { files, dropped }
}

import { createHash } from 'node:crypto'
import { z } from 'zod'
import { waId } from './config.js'

// The gateway's three neighbours: the bridge and the children on this machine, and Mortar's intake.

/** One message as the bridge reports it (`event` in its bridge.js, at the pinned commit). */
const bridgeMessage = z.object({
  messageId: z.string().min(1),
  chatId: z.string(),
  senderId: z.string(),
  isGroup: z.boolean(),
  body: z.string(),
  hasMedia: z.boolean(),
  mediaType: z.string(),
  mediaUrls: z.array(z.string()),
  mentionedIds: z.array(z.string()),
  quotedParticipant: z.string().nullish(),
  botIds: z.array(z.string()),
  /** Seconds. Baileys may write a long integer as an object or a string. */
  timestamp: z
    .union([z.number(), z.string(), z.object({ low: z.number() }).transform((value) => value.low)])
    .transform(Number)
})
export type BridgeMessage = z.infer<typeof bridgeMessage>

/** Someone in a chosen group who is not a member. The bridge passes on who, never what. */
const unknownSender = z.object({
  unknown: z.literal(true),
  chatId: z.string(),
  senderId: z.string(),
  senderName: z.string(),
  ids: z.array(waId).optional()
})
export type UnknownSender = z.infer<typeof unknownSender>

const bridgePerson = z.object({
  ids: z.array(waId).min(1),
  bot: z.boolean()
})
export type BridgePerson = z.infer<typeof bridgePerson>

const bridgeGroup = z.object({
  id: z.string().regex(/^[\d-]{5,40}@g\.us$/),
  name: z.string(),
  people: z.array(bridgePerson)
})
export type BridgeGroup = z.infer<typeof bridgeGroup>

const bridgeGroups = z.object({
  groups: z.array(bridgeGroup)
})

const linkState = z.object({
  state: z.enum(['not_linked', 'waiting_for_scan', 'connected', 'disconnected', 'refused', 'stopped']),
  qr: z.string().optional(),
  qrExpiresAt: z.string().optional(),
  reason: z.string().optional(),
  since: z.string()
})
/** `unsupported` is a bridge from before the link routes. */
export type LinkState = z.infer<typeof linkState> | { state: 'unsupported' }

export function createBridge(baseUrl: string) {
  const get = async (path: string) => {
    const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`bridge answered ${response.status}`)
    return response.json() as Promise<unknown>
  }
  return {
    /** Empties the bridge's queue. `unread` counts entries without an expected shape. */
    async messages(): Promise<{ messages: BridgeMessage[]; strangers: UnknownSender[]; unread: number }> {
      const messages: BridgeMessage[] = []
      const strangers: UnknownSender[] = []
      let unread = 0
      for (const row of z.array(z.unknown()).parse(await get('/messages'))) {
        const stranger = unknownSender.safeParse(row)
        const message = bridgeMessage.safeParse(row)
        if (stranger.success) strangers.push(stranger.data)
        else if (message.success) messages.push(message.data)
        else unread++
      }
      return { messages, strangers, unread }
    },
    /** The phone's link, or one press on it. */
    async link(action?: 'start' | 'stop'): Promise<LinkState> {
      const response = await fetch(new URL(action ? `/link/${action}` : '/link', baseUrl), {
        ...(action ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : {}),
        signal: AbortSignal.timeout(10_000)
      })
      if (response.status === 404) return { state: 'unsupported' }
      if (!response.ok) throw new Error(`bridge answered ${response.status}`)
      return linkState.parse(await response.json())
    },
    async groups(): Promise<BridgeGroup[] | { state: 'unsupported' }> {
      const response = await fetch(new URL('/groups', baseUrl), { signal: AbortSignal.timeout(10_000) })
      if (response.status === 404) return { state: 'unsupported' }
      if (!response.ok) throw new Error(`bridge answered ${response.status}`)
      return bridgeGroups.parse(await response.json()).groups
    },
    async participants(chatId: string): Promise<string[]> {
      const chat = z.object({ participants: z.array(z.string()) })
      return chat.parse(await get(`/chat/${encodeURIComponent(chatId)}`)).participants
    },
    async send(chatId: string, message: string): Promise<void> {
      const response = await fetch(new URL('/send', baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chatId, message }),
        signal: AbortSignal.timeout(70_000)
      })
      if (!response.ok) throw new Error(`bridge answered ${response.status}`)
    }
  }
}
export type Bridge = ReturnType<typeof createBridge>

export interface IntakeItem {
  messageId: string
  /** Seconds. */
  timestamp: number
  role: 'buyer' | 'agent'
  text?: string
  mention?: true
  file?: { name: string; bytes: Uint8Array<ArrayBuffer> }
}

const intakeAnswer = z.object({
  reply: z.string().nullable(),
  facts: z.object({
    filed: z.array(z.string()),
    alreadyOnFile: z.array(z.string()),
    held: z.number(),
    refused: z.number(),
    needed: z.array(z.string())
  })
})
export type IntakeAnswer = z.infer<typeof intakeAnswer>

export class IntakeError extends Error {
  override name = 'IntakeError'
}

/** Sends one batch to Mortar. Tries again on a network error, a 429 or a 5xx, then throws. */
export async function sendToMortar(
  options: { url: string; key: string; retryMs: readonly number[] },
  bookingId: string,
  items: readonly IntakeItem[]
): Promise<IntakeAnswer> {
  const files = items.flatMap((item) => (item.file ? [item.file] : []))
  const messages = items.map(({ messageId, timestamp, file, ...rest }) => ({
    ...rest,
    id: createHash('sha256').update(messageId).digest('hex'),
    sentAt: new Date(timestamp * 1000).toISOString(),
    ...(file ? { file: `file${files.indexOf(file)}` } : {})
  }))
  for (let attempt = 0; ; attempt++) {
    const form = new FormData()
    form.set('payload', JSON.stringify({ bookingId, messages }))
    for (const [index, file] of files.entries()) form.set(`file${index}`, new Blob([file.bytes]), file.name)
    const response = await fetch(options.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${options.key}` },
      body: form,
      redirect: 'error',
      signal: AbortSignal.timeout(90_000)
    }).catch(() => undefined)
    if (response?.ok) return intakeAnswer.parse(await response.json())
    const status = response?.status
    const wait = options.retryMs[attempt]
    if (wait === undefined || (status !== undefined && status !== 429 && status < 500)) {
      throw new IntakeError(status === undefined ? 'mortar cannot be reached' : `mortar answered ${status}`)
    }
    await new Promise((resolve) => setTimeout(resolve, wait))
  }
}

/** Runs one turn in a child. Undefined when it is slow, fails or has nothing to say. */
export async function askChild(
  baseUrl: string,
  turn: { chat: string; sender: string; mid: string; text: string; facts?: IntakeAnswer['facts'] },
  timeoutMs: number
): Promise<string | undefined> {
  const marker = `[HERMES-SCOPE v1 platform=whatsapp kind=group chat=${turn.chat} sender=${turn.sender} mid=${turn.mid}]`
  const response = await fetch(new URL('/v1/chat/completions', baseUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      stream: false,
      messages: [{ role: 'user', content: `${marker}\n${turn.text}` }],
      // Outside the message, because a member can type anything into that.
      ...(turn.facts ? { mortar_facts: turn.facts } : {}),
      // The core reads a request with no tools as a housekeeping call and runs no turn.
      tools: [{ type: 'function', function: { name: 'group', parameters: { type: 'object', properties: {} } } }]
    }),
    signal: AbortSignal.timeout(timeoutMs)
  }).catch(() => undefined)
  if (!response?.ok) return undefined
  const body = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) })
  const parsed = body.safeParse(await response.json().catch(() => undefined))
  const content = parsed.success ? parsed.data.choices[0]?.message.content.trim() : undefined
  return !content || content === 'NO_REPLY' ? undefined : content
}

/** Clears a child's memory. A running turn makes it answer 503, so it is asked again for up to 30 seconds. */
export async function clearChild(baseUrl: string, waitMs = 1_000): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(new URL('/v1/agent/forget', baseUrl), {
      method: 'POST',
      signal: AbortSignal.timeout(10_000)
    })
    if (response.ok) return
    if (response.status !== 503) throw new Error(`child answered ${response.status}`)
    await new Promise((resolve) => setTimeout(resolve, waitMs))
  }
  throw new Error('child stayed busy')
}

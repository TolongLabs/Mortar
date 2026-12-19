import { readFileSync } from 'node:fs'
import type { AgentConfig, Identity, IncomingMessage, Role } from './types'

const CHAT_RE = /^\d{5,30}(-\d{1,20})?@g\.us$/
const SENDER_RE = /^\d{5,20}(:\d{1,3})?@(s\.whatsapp\.net|lid)$/
const CONFIG_SENDER_RE = /^\d{5,20}@(s\.whatsapp\.net|lid)$/
const BOOKING_RE = /^BK-\d{1,8}$/

// lib target predates Object.hasOwn
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k)
const isRole = (v: unknown): v is Role => v === 'buyer' || v === 'agent'
const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The script, never the model, decides whose booking a message may read. Body, time and media are ignored. */
export function resolveIdentity(msg: IncomingMessage, config: AgentConfig): Identity | null {
  if (!isPlain(msg) || !isPlain(config)) return null
  if (msg.isGroup !== true) return null
  if (typeof msg.chatId !== 'string' || !CHAT_RE.test(msg.chatId)) return null
  if (typeof msg.senderId !== 'string' || !SENDER_RE.test(msg.senderId)) return null
  const sender = msg.senderId.replace(/:\d{1,3}(?=@)/, '')
  const groups: unknown = config.groups
  if (!isPlain(groups) || !hasOwn(groups, msg.chatId)) return null
  const group = groups[msg.chatId]
  if (!isPlain(group) || !isPlain(group.senders) || !hasOwn(group.senders, sender)) return null
  const role = group.senders[sender]
  if (!isRole(role) || typeof group.bookingId !== 'string' || !BOOKING_RE.test(group.bookingId)) return null
  return { bookingId: group.bookingId, role }
}

/** Errors name the bad entry by position only: IDs are personal data. */
export function loadConfig(path: string): AgentConfig {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isPlain(raw)) throw new Error('config: top level must be an object')
  const extra = Object.keys(raw).filter((k) => k !== 'groups')
  if (extra.length > 0) throw new Error(`config: ${extra.length} unknown top-level key(s)`)
  if (!isPlain(raw.groups)) throw new Error('config: "groups" must be an object')
  const entries = Object.entries(raw.groups)
  if (entries.length === 0) throw new Error('config: no groups listed')

  const groups: AgentConfig['groups'] = Object.create(null)
  const seen = new Map<string, string>()
  entries.forEach(([chatId, g], gi) => {
    const at = `config: group #${gi + 1}`
    if (!CHAT_RE.test(chatId)) throw new Error(`${at}: bad group ID`)
    if (!isPlain(g)) throw new Error(`${at}: must be an object`)
    const extraKeys = Object.keys(g).filter((k) => k !== 'bookingId' && k !== 'senders')
    if (extraKeys.length > 0) throw new Error(`${at}: unknown key(s)`)
    if (typeof g.bookingId !== 'string' || !BOOKING_RE.test(g.bookingId)) {
      throw new Error(`${at}: bad booking ID`)
    }
    if (!isPlain(g.senders)) throw new Error(`${at}: "senders" must be an object`)
    const senderEntries = Object.entries(g.senders)
    if (senderEntries.length === 0) throw new Error(`${at}: no senders listed`)
    const senders: Record<string, Role> = Object.create(null)
    senderEntries.forEach(([senderId, role], si) => {
      const sat = `${at} sender #${si + 1}`
      if (!CONFIG_SENDER_RE.test(senderId)) throw new Error(`${sat}: bad sender ID`)
      if (!isRole(role)) throw new Error(`${sat}: role must be "buyer" or "agent"`)
      const prior = seen.get(senderId)
      if (prior !== undefined && prior !== g.bookingId) {
        throw new Error(`${sat}: sender is mapped to two different bookings`)
      }
      seen.set(senderId, g.bookingId as string)
      senders[senderId] = role
    })
    groups[chatId] = Object.freeze({ bookingId: g.bookingId, senders: Object.freeze(senders) })
  })
  return Object.freeze({ groups: Object.freeze(groups) })
}

import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { Booking, Message, SenderRole, StaffProfile } from '@mortar/core'
import type { Database, IntakeReason } from '../db/index'
import { digestMcpToken as digest } from './mcp'
import { body, error, isOneOf, isString, json } from './util'

const LIMIT = 1024 * 1024
const path = '/api/connections/email'
type Context = { req: Request; profile: StaffProfile; params: Record<string, string> }
type Route = [string, string, (ctx: Context) => Promise<Response>]
export type MessageInput = Pick<Message, 'senderName' | 'senderRole' | 'body'> & { sentAt?: string }

function validAddress(value: unknown): value is string {
  return isString(value) && value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value)
}

function bookingId(mailbox: unknown, subject: string) {
  if (isString(mailbox) && /^BK-\d{3,6}$/.test(mailbox)) return mailbox
  const ids = new Set(subject.match(/\bBK-\d{3,6}\b/g))
  return ids.size === 1 ? [...ids][0] : null
}

// An oversized delivery may end mid-string. Only parse complete top-level
// fields before the cutoff, never search body text for field names.
function completeFields(raw: string) {
  let depth = 0
  let quoted = false
  let end = 0
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (quoted && c === '\\') i++
    else if (c === '"') quoted = !quoted
    else if (!quoted) {
      if (c === '{' || c === '[') depth++
      if (c === '}' || c === ']') depth--
      if (depth === 1 && c === ',') end = i
      if (depth === 0 && c === '}') return raw.slice(0, i + 1)
    }
  }
  return end ? raw.slice(0, end) + '}' : '{}'
}

function clean(value: unknown) {
  return isString(value) ? value.trim() : ''
}

function parseEmail(fields: Record<string, unknown> | null) {
  const envelope = fields?.envelope as Record<string, unknown> | undefined
  const headers = fields?.headers as Record<string, unknown> | undefined
  if (!headers && !envelope) {
    const from = fields?.FromFull as Record<string, unknown> | undefined
    return {
      fromEmail: clean(from?.Email).toLowerCase(),
      fromName: clean(from?.Name),
      subject: clean(fields?.Subject),
      messageId: clean(fields?.MessageID),
      mailboxHash: clean(fields?.MailboxHash),
      text: clean(fields?.StrippedTextReply) || clean(fields?.TextBody)
    }
  }
  const from = clean(headers?.from)
  const parts = /^([^<>]*)<([^<>]+)>$/.exec(from)
  const sender = clean(envelope?.from) || parts?.[2] || from
  return {
    fromEmail: sender
      .replace(/^<(.+)>$/, '$1')
      .trim()
      .toLowerCase(),
    fromName: parts?.[1].trim().replace(/^"(.*)"$/, '$1') ?? '',
    subject: clean(headers?.subject),
    messageId: clean(headers?.message_id),
    mailboxHash: /^[^+@]+\+([^@]+)@/.exec(clean(envelope?.to))?.[1] ?? '',
    text: clean(fields?.reply_plain) || clean(fields?.plain)
  }
}

async function readEmail(req: Request) {
  const reader = req.body?.getReader()
  if (!reader) return null
  const chunks: Uint8Array[] = []
  let size = 0
  let large = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value.subarray(0, LIMIT - size))
      size += value.byteLength
      if (size > LIMIT) {
        large = true
        void reader.cancel().catch(() => undefined)
        break
      }
    }
  } finally {
    reader.releaseLock()
  }
  const raw = Buffer.concat(chunks).toString()
  let fields: Record<string, unknown> | null
  try {
    fields = JSON.parse(large ? completeFields(raw) : raw)
  } catch {
    if (!large) return null
    fields = null
  }
  const email = parseEmail(fields)
  if (!large && !email.messageId) return null
  const id = digest(email.messageId || 'prefix:' + raw).toString('hex')
  return { ...email, id, large }
}

export function createIntake(
  db: Database,
  now: () => Date,
  roles: readonly SenderRole[],
  maxName: number,
  maxBody: number,
  record: (booking: Booking, input: MessageInput, deliveryId: string) => Promise<Response>,
  emailIntakeKey?: string
) {
  const store = db.intake
  if (store) {
    const purge = () => void store.purge().catch(() => console.error('email intake: cleanup failed'))
    purge()
    setInterval(purge, 60_000).unref()
  }
  const env = emailIntakeKey?.trim()
  const envHash = env && digest(env).toString('hex')
  const key = async () => envHash || (await store?.key())
  let windowKey = ''
  let until = 0
  let count = 0

  async function receive(req: Request) {
    const hash = await key()
    if (!store || !hash) return error(404, 'not found')
    const basic = /^Basic ([a-zA-Z0-9+/]+={0,2})$/i.exec(req.headers.get('authorization') ?? '')
    const credentials = basic ? Buffer.from(basic[1], 'base64').toString() : ''
    if (
      !credentials.startsWith('intake:') ||
      !/^[a-f0-9]{64}$/.test(hash) ||
      !timingSafeEqual(digest(credentials.slice(7)), Buffer.from(hash, 'hex'))
    )
      return error(401, 'invalid credentials')
    const time = now().getTime()
    if (time >= until || windowKey !== hash) {
      until = time + 60000
      windowKey = hash
      count = 0
    }
    if (++count > 60) return error(429, 'too many requests')
    await store.purge()
    const email = await readEmail(req)
    if (!email) return error(400, 'expected an email with a message ID')
    const { id, fromEmail, fromName, subject, large, mailboxHash, text } = email
    const address = fromEmail.slice(0, 255)
    const skip = async (reason: IntakeReason) => {
      await store.reject(id, address, subject.slice(0, 200), reason)
      return json(reason === 'too_large' ? { skipped: reason } : { ok: true })
    }
    if (large) return skip('too_large')
    // Avoid another case read and snapshot invalidation on ordinary retries.
    // The unique constraint still handles simultaneous deliveries.
    if (await store.delivered(id)) return json({ ok: true })
    const code = bookingId(mailboxHash, subject)
    const booking = code && (await db.getBooking(code))
    if (!booking) return skip('no_booking')
    if (!text) return error(400, 'expected plain text')
    const sender = await store.sender(address)
    if (!sender) {
      const hold = validAddress(address)
        ? { bookingId: booking.id, fromName: fromName.slice(0, maxName), body: text.slice(0, maxBody).trim() }
        : undefined
      await store.reject(id, address, subject.slice(0, 200), 'unknown_sender', hold)
      return json({ ok: true })
    }
    return record(
      booking,
      { senderName: sender.name, senderRole: sender.role, body: text.trim().slice(0, maxBody) },
      id
    )
  }

  async function settings({ req, profile, params }: Context) {
    if (profile.persona !== 'manager') return error(403, 'manager profile required')
    if (!store) return error(503, 'intake unavailable')
    let webhook: string | undefined
    let authorization: string | undefined
    if (req.method === 'PUT' || (req.method === 'POST' && params.id)) {
      const input = await body(req)
      if (!isString(input?.name) || input.name.length > maxName || !isOneOf(input.role, roles))
        return error(400, 'Check the name and role.')
      const name = input.name.trim()
      const role = input.role
      if (params.id) {
        const held = await store.held(params.id)
        if (!held) return error(409, 'This email is no longer held. Refresh the list.')
        const booking = await db.getBooking(held.bookingId)
        if (!booking) return error(409, 'Booking no longer available.')
        const response = await record(
          booking,
          { senderName: name, senderRole: role, body: held.body },
          'held:' + params.id
        )
        if (!response.ok) return response
      } else {
        if (!validAddress(input.address)) return error(400, 'Check the email address.')
        await store.save({ address: input.address.toLowerCase(), name, role })
      }
    } else if (params.id) await store.discard(params.id)
    else if (params.address) await store.remove(params.address)
    else if (req.method !== 'GET') {
      if (envHash) return error(409, 'set by the server environment')
      if (req.method === 'POST') {
        const secret = randomBytes(32).toString('hex')
        await store.setKey(digest(secret).toString('hex'))
        authorization = 'Basic ' + Buffer.from('intake:' + secret).toString('base64')
        webhook = `https://${new URL(req.url).host}/api/intake/email`
      } else await store.setKey(null)
    }
    return Response.json(
      { ...(await store.list()), enabled: Boolean(await key()), locked: Boolean(envHash), webhook, authorization },
      { headers: { 'cache-control': 'no-store' } }
    )
  }
  const routes: Route[] = [
    ['GET', path, settings],
    ['POST', path, settings],
    ['DELETE', path, settings],
    ['PUT', path + '/senders', settings],
    ['DELETE', path + '/senders/:address', settings],
    ['POST', path + '/rejects/:id/record', settings],
    ['DELETE', path + '/rejects/:id', settings]
  ]
  return {
    routes,
    enabled: async () => Boolean(store && (await key())),
    receive: (req: Request) =>
      receive(req).catch(() => {
        console.error('email intake: request failed')
        return error(500, 'internal error')
      })
  }
}

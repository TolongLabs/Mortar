import { randomBytes, timingSafeEqual } from 'node:crypto'
import { looksLikeOffer, offerTerms, readDocument, simNow, todayInMalaysia } from '@mortar/core'
import type { Booking, FlowOffer, Message, SenderRole, StaffProfile } from '@mortar/core'
import type { AiSettings } from './assistant/model'
import type { Database, IntakeReason } from '../db/index'
import { extractText } from './documents/extract'
import { espaKnownValues } from './flow/espaKnown'
import { askOfferAi, OFFER_FIELDS } from './flow/offerIntakeAi'
import { offerFromText } from './flow/offers'
import { flowId, toStored } from './flow/records'
import { digestMcpToken as digest } from './mcp'
import { body, error, isOneOf, isString, json, newId } from './util'

const LIMIT = 1024 * 1024
const path = '/api/connections/email'
type Context = { req: Request; profile: StaffProfile; params: Record<string, string> }
type Route = [string, string, (ctx: Context) => Promise<Response>]
export interface OfferIntake {
  assistant?: AiSettings
}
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

/** The sender's file name reduced to a plain base name: no directory part and no control characters. */
function attachmentName(value: unknown): string {
  const base = clean(value).split(/[\\/]/).pop() ?? ''
  const name = [...base]
    .filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127)
    .join('')
    .trim()
    .slice(0, 120)
  return name || 'offer.pdf'
}

/** The first PDF of either provider's attachment list, decoded; the 1 MB body limit already caps its size. */
function firstPdf(fields: Record<string, unknown> | null): { name: string; bytes: Uint8Array } | null {
  for (const a of [fields?.attachments, fields?.Attachments]) {
    if (!Array.isArray(a)) continue
    for (const f of a as Record<string, unknown>[]) {
      const type = clean(f?.content_type ?? f?.ContentType).toLowerCase()
      const content = f?.content ?? f?.Content
      if (type !== 'application/pdf' || !isString(content)) continue
      const bytes = Buffer.from(content, 'base64')
      if (bytes.length > 0 && bytes.length <= LIMIT) return { name: attachmentName(f?.file_name ?? f?.Name), bytes }
    }
  }
  return null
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
      text: clean(fields?.StrippedTextReply) || clean(fields?.TextBody),
      pdf: firstPdf(fields)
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
    text: clean(fields?.reply_plain) || clean(fields?.plain),
    pdf: firstPdf(fields)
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
  emailIntakeKey?: string,
  offers?: OfferIntake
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

  /**
   * Reads one offer out of a known banker's mail, after the webhook has answered. The booking is fixed by the
   * intake address, so an emailed PDF is stored straight onto it and never matched to a buyer by IC (that match
   * could attach a wrongly sent letter to another buyer's booking). A PDF whose IC is not this buyer's is not
   * stored at all. Logs say nothing about the buyer or the mail.
   */
  /** Reads one offer; when the work fails after the PDF's claim, the claim is given back so a resend reads it. */
  async function readOffer(
    booking: Booking,
    sender: { name: string },
    mail: { subject: string; text: string; pdf: { name: string; bytes: Uint8Array } | null },
    claimedAt: Date
  ): Promise<boolean> {
    const claimed: { key: string | null } = { key: null }
    try {
      return await readOfferOnce(booking, sender, mail, claimedAt, claimed)
    } catch (e) {
      if (claimed.key) await store!.release(claimed.key)
      throw e
    }
  }

  async function readOfferOnce(
    booking: Booking,
    sender: { name: string },
    mail: { subject: string; text: string; pdf: { name: string; bytes: Uint8Array } | null },
    claimedAt: Date,
    claimed: { key: string | null }
  ): Promise<boolean> {
    const flow = db.flow
    if (!flow) return false
    const banks = (await db.caseData()).applications.filter((a) => a.bookingId === booking.id).map((a) => a.bank)
    let source: { text: string; stored: Uint8Array | null; method?: string } | null = null
    if (mail.pdf) {
      const { text, method } = await extractText(mail.pdf.bytes, 'application/pdf').catch(() => ({
        text: '',
        method: 'pdf-text' as const
      }))
      const reading = readDocument(text)
      const ics = reading.ics.map((i) => i.value)
      // A labelled IC that is not this buyer's counts too, even when it is masked (000000-00-XXXX) and so is no readable IC.
      // Dots are separators too, so the comparison is on digits (and X) only.
      const flat = (v: string) => v.replace(/[\s.-]/g, '').toUpperCase()
      const labelled = [
        ...text.matchAll(/\b(?:NRIC|MyKad|IC)\s*(?:No\.?|Number)?\s*[:\-]?\s*([0-9X*][0-9X*.\- ]{7,})/gi)
      ].map((m) => flat(m[1]))
      if (ics.some((i) => i !== booking.buyer.ic) || labelled.some((i) => i !== flat(booking.buyer.ic))) return false
      // A PDF counts only when the shared reader classifies it as a letter of offer; the wording-plus-terms
      // fallback below is for the email text alone, so a payslip mentioning an offer letter makes no offer.
      if (text.trim() && reading.docType?.value === 'letter_of_offer') source = { text, stored: mail.pdf.bytes, method }
    }
    if (!source) {
      const text = `${mail.subject}\n${mail.text}`
      const terms = offerTerms(text, banks)
      // A text source needs real terms, not only the words "letter of offer" in a reply subject.
      if (mail.text && looksLikeOffer(text, terms) && (terms.amountRm !== null || terms.ratePct !== null))
        source = { text, stored: null }
    }
    if (!source) return false
    // The offer is dated when its delivery was claimed, not when this slow read finished, so an older
    // scanned letter never sorts after a newer revision that arrived while it was being read.
    const at = claimedAt
    let documentId: string | null = null
    if (source.stored && mail.pdf) {
      const sha256 = new Bun.CryptoHasher('sha256').update(source.stored).digest('hex')
      // One read per PDF per booking, even from two different deliveries at once: the claim is one insert
      // that only the first wins, so a second copy never stores a second document or offer.
      const key = `offer-pdf:${booking.id}:${sha256}`
      if (!(await store!.claim(key))) return true
      claimed.key = key
      const same = (await db.linkedDocumentsBySha(sha256)).find((d) => d.bookingId === booking.id)
      documentId = same?.id ?? newId('DOC')
      if (!same) {
        await db.insertDocument(
          {
            id: documentId,
            fileName: 'Letter Of Offer.pdf',
            mime: 'application/pdf',
            size: source.stored.length,
            sha256,
            uploadedBy: sender.name,
            uploadedById: 'email',
            uploadedAt: at.toISOString()
          },
          source.stored
        )
        await db.setDocumentRead(documentId, source.method ?? 'pdf-text', 'letter_of_offer')
        await flow.linkDocument(documentId, booking.id)
      }
    }
    const receivedAt = simNow(todayInMalaysia(at), at)
    if (documentId && (await flow.list(booking.id)).some((r) => r.kind === 'offer' && r.data.documentId === documentId))
      return true
    const offer = offerFromText({
      booking,
      documentId,
      text: source.text,
      reading: readDocument(source.text),
      banks,
      source: 'email',
      createdBy: sender.name,
      receivedAt
    })
    if (OFFER_FIELDS.some((f) => offer[f] === null)) {
      const b = booking.buyer
      const ai = await askOfferAi({
        text: source.text,
        known: [
          { kind: 'name', value: b.name },
          { kind: 'ic', value: b.ic },
          { kind: 'phone', value: b.phone },
          ...espaKnownValues(await flow.listEspaDetails([booking.id]))
        ],
        unit: booking.unit,
        assistant: offers?.assistant
      })
      for (const f of OFFER_FIELDS) {
        const v = ai?.[f]
        if (offer[f] === null && v != null) {
          ;(offer as Record<string, unknown>)[f] = v
          offer.aiRead = [...offer.aiRead, f]
        }
      }
    }
    const id = flowId()
    await flow.insert(
      toStored(
        booking.id,
        { kind: 'offer', id, createdAt: receivedAt as FlowOffer['receivedAt'], offer: { id, ...offer } },
        sender.name
      )
    )
    return true
  }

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
    const pdf = offers ? email.pdf : null
    if (!text && !pdf) return error(400, 'expected plain text')
    const sender = await store.sender(address)
    if (!sender) {
      const hold =
        validAddress(address) && text
          ? { bookingId: booking.id, fromName: fromName.slice(0, maxName), body: text.slice(0, maxBody).trim() }
          : undefined
      await store.reject(id, address, subject.slice(0, 200), 'unknown_sender', hold)
      return json({ ok: true })
    }
    const banker = Boolean(offers) && sender.role === 'banker'
    if (!text && !banker) return error(400, 'expected plain text')
    // One offer read per delivery, across retries, simultaneous copies and server processes: the claim is
    // one insert that only the first copy wins. A PDF-only mail has no message to claim, so this is its guard.
    if (banker && (await store.claim(`offer:${id}`))) {
      const claimedAt = now()
      setTimeout(() => {
        void readOffer(booking, sender, { subject, text, pdf }, claimedAt)
          .catch(() => {
            console.error('email intake: offer failed')
            return false
          })
          // A PDF-only mail that gave no offer would leave nothing behind, so a Manager sees it in Settings.
          .then((read) => (!read && !text ? store.reject(id, address, subject.slice(0, 200), 'not_read') : undefined))
          .catch(() => console.error('email intake: offer failed'))
      }, 0)
    }
    if (!text) return json({ ok: true })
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

/**
 * Web-only tools that return typed UI blocks rendered inside a streamed Mortar
 * AI answer. Kept outside `TOOL_DECLARATIONS` so MCP, Slack,
 * `POST /api/assistant` and the WhatsApp agent are never offered them.
 */
import { papersRequestDraft, scopeSnapshot, usualPapers, type StaffProfile } from '@mortar/core'
import type { Database } from '../../db/index'
import { casesFor } from './tools'

export type BuyerMessageBlock = {
  kind: 'buyer_message'
  bookingId: string
  en: string
  ms: string
}

export type AssistantBlock = BuyerMessageBlock

export const WEB_BLOCK_DECLARATIONS = [
  {
    name: 'show_buyer_message',
    description:
      'Show a ready-to-copy message asking the buyer for the papers this booking still needs. ' +
      'Mortar builds the message itself; never write or repeat the message text.',
    parameters: {
      type: 'object',
      properties: { bookingId: { type: 'string', description: 'The booking id, e.g. BK-0042' } },
      required: ['bookingId']
    }
  }
] as const

const WEB_BLOCK_NAMES: ReadonlySet<string> = new Set(WEB_BLOCK_DECLARATIONS.map((d) => d.name))

export const isWebBlockTool = (name: string): boolean => WEB_BLOCK_NAMES.has(name)

/**
 * Builds one block from current scoped records and returns a short plain line
 * for the model without the block's message text.
 */
export async function runWebBlockTool(
  name: string,
  args: { bookingId?: unknown },
  profile: StaffProfile,
  db: Database
): Promise<{ block: AssistantBlock | null; text: string }> {
  if (name !== 'show_buyer_message') {
    return { block: null, text: `There is no block tool called ${name}.` }
  }
  const bookingId = typeof args.bookingId === 'string' ? args.bookingId.trim().toUpperCase() : ''
  const scoped = scopeSnapshot(await db.snapshot(), profile)
  const booking = bookingId ? scoped.bookings.find((b) => b.id === bookingId) : undefined
  const summary = booking ? casesFor(scoped).find((c) => c.bookingId === booking.id) : undefined
  if (!booking || !summary) {
    return { block: null, text: 'That booking is not available. No message was shown.' }
  }
  const needed = usualPapers(
    booking,
    summary,
    scoped.events.filter((e) => e.bookingId === booking.id)
  )
    .filter((p) => p.state === 'needed')
    .map((p) => p.document)
  const en = papersRequestDraft(booking, needed, 'en')
  const ms = papersRequestDraft(booking, needed, 'ms')
  if (!en || !ms) {
    return { block: null, text: 'No paper is missing for this booking. No message was shown.' }
  }
  return {
    block: { kind: 'buyer_message', bookingId: booking.id, en: en.text, ms: ms.text },
    text: `Shown a ready-to-copy message for ${booking.id} (${needed.length} paper${needed.length === 1 ? '' : 's'} missing). Do not write or repeat the message text.`
  }
}

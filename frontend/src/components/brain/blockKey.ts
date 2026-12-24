import type { AssistantBlock } from '@/lib/api'

/** What makes two blocks the same drawing. The server's `blockKey` reads them alike. */
export function blockKey(block: AssistantBlock): string {
  if ('bookingId' in block) return `${block.kind}:${block.bookingId}`
  if (block.kind === 'analysis') return `${block.kind}:${block.name}`
  if (block.kind === 'projection') return `${block.kind}:${block.measure}:${block.months.length}`
  if (block.kind === 'figures') return `${block.kind}:${block.title}`
  return block.kind
}

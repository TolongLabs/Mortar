import { useMemo } from 'react'
import type { Booking } from '@mortar/core'
import type { AssistantAbout } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { waitingReadings } from '@/components/bookings/MessagesPanel'
import { formatDate } from '@/components/case/format'
import type { useBrief } from './useBrief'
import type { useQueue } from './useQueue'

/** One thing on a person's day. Pressing it asks about it in its booking's thread. */
export type TodayRow = {
  key: string
  bookingId: string
  booking?: Booking
  /** Why it is here in a few words, for one line beside the name. */
  reason: string
  /** The same in full. */
  line: string
  /** What pressing it does, for a screen reader, where the name and the reason do not say. */
  action?: string
  question: string
  about?: AssistantAbout
}

/** Today's lists from what the page holds: the first view and the panel draw the same rows. */
export function useToday(brief: ReturnType<typeof useBrief>, queue: ReturnType<typeof useQueue>) {
  const { snapshot, error, refresh } = useSnapshot()
  const read = brief.brief
  const lists = useMemo(() => {
    if (!queue) return null
    const { bookings, actions, tasks } = queue
    const nameOf = (id: string) => bookings.get(id)?.buyer.name ?? id
    const row = (kind: string, bookingId: string) => ({
      key: `${kind}:${bookingId}`,
      bookingId,
      booking: bookings.get(bookingId)
    })

    const emails = (read?.ready ?? []).map(({ bookingId, bank, banks, email, sentence }): TodayRow => ({
      ...row('email', bookingId),
      reason: 'Bank Email Ready',
      line: !email ? sentence : banks > 1 ? `Bank Email Ready · To ${banks} Banks` : `Bank Email Ready · To ${bank}`,
      action: 'Check Bank Email',
      question: `Show the bank email for ${nameOf(bookingId)}`,
      about: { kind: 'bank_email', bookingId }
    }))
    const readings = waitingReadings(snapshot)
      .filter(({ message }) => bookings.has(message.bookingId))
      .sort((a, b) => b.message.sentAt.localeCompare(a.message.sentAt))
      .map(({ message, event, label }): TodayRow => {
        const { bookingId, senderName, senderRole, channel } = message
        const via = channel === 'email' ? ' · Email' : channel === 'whatsapp' ? ' · WhatsApp' : ''
        return {
          ...row(event.id, bookingId),
          reason: label.split(' · ')[0]!,
          line: `${senderName}${via} · ${label}`,
          action: 'Review Reading',
          question: `What did ${senderName} send us${senderRole === 'buyer' ? '' : ` about ${nameOf(bookingId)}`}?`,
          about: { kind: 'reading', bookingId, eventId: event.id }
        }
      })

    const next = (bookingId: string) => ({
      question: `What is next for ${nameOf(bookingId)}?`,
      about: { kind: 'next_step' as const, bookingId }
    })
    const needsYou: TodayRow[] = [
      ...actions.map(({ bookingId, reason, line }) => ({
        ...row('action', bookingId),
        reason,
        line,
        ...next(bookingId)
      })),
      ...tasks.map(({ id, bookingId, title, dueOn }) => ({
        ...row(id, bookingId),
        reason: title,
        line: `${title} · Due ${formatDate(dueOn)}`,
        ...next(bookingId)
      }))
    ]

    // Those in the queue first and in its order. The server sends newest first, and the sort keeps that for the rest.
    const urgency = new Map(actions.map((a, i) => [a.bookingId, i]))
    const place = (id: string) => urgency.get(id) ?? urgency.size
    const changed = [...(read?.rows ?? [])]
      .sort((a, b) => place(a.bookingId) - place(b.bookingId))
      .map(({ bookingId, line }): TodayRow => ({
        ...row('changed', bookingId),
        reason: line,
        line,
        question: 'What changed recently?'
      }))
    return { waiting: [...emails, ...readings], needsYou, changed }
  }, [snapshot, read, queue])

  return {
    waiting: lists?.waiting,
    needsYou: lists?.needsYou,
    changed: lists?.changed,
    /** The first visit reaches back to yesterday. */
    first: !!read?.first,
    /** What the server adds to the lists: still on its way, or not read. A later read that fails keeps what is here. */
    brief: read ? ('here' as const) : brief.failed ? ('failed' as const) : ('loading' as const),
    retryBrief: brief.retry,
    failed: !queue && !!error,
    retry: () => void refresh()
  }
}

export type Today = ReturnType<typeof useToday>

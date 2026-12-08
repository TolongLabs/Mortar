/** AC-A34: Messages lists the newest message first, whatever order the list arrives in. */
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Message } from '@mortar/core'
import { MessagesPanel } from '@/components/bookings/MessagesPanel'

vi.mock('@/lib/api', async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import('@/lib/api')>()).ApiError,
  extractMessage: vi.fn(async () => ({})),
  reviewEvent: vi.fn(async () => ({}))
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

const message = (id: string, sentAt: string, body: string): Message => ({
  id,
  bookingId: 'BK-9001',
  senderRole: 'buyer',
  senderName: 'Test Buyer',
  language: 'en',
  sentAt,
  body,
  origin: 'live'
})
const FIRST = message('MSG-1', '2026-09-10T09:00:00+08:00', 'First message body')
const SECOND = message('MSG-2', '2026-09-12T09:00:00+08:00', 'Second message body')
const THIRD = message('MSG-3', '2026-09-17T21:05:00+08:00', 'Third message body')

function bodiesInOrder(messages: Message[]) {
  render(
    <MessagesPanel
      messages={messages}
      extractions={new Map()}
      events={[]}
      applications={[]}
      reviewer="Nurul Aina"
      onChanged={vi.fn(async () => {})}
    />
  )
  return screen
    .getAllByRole('listitem')
    .map((item) => /(First|Second|Third) message body/.exec(item.textContent ?? '')?.[1])
}

describe('MessagesPanel order', () => {
  it('puts the newest message at the top when the list arrives oldest first', () => {
    expect(bodiesInOrder([FIRST, SECOND, THIRD])).toEqual(['Third', 'Second', 'First'])
  })
  it('gives the same order when the list arrives in any other order', () => {
    expect(bodiesInOrder([SECOND, THIRD, FIRST])).toEqual(['Third', 'Second', 'First'])
  })
})

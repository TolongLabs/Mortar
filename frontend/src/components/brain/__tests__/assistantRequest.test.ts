import { afterEach, expect, it, vi } from 'vitest'
import { askAssistant, askAssistantStream } from '@/lib/api'

vi.mock('@/lib/session', () => ({
  activeProfileId: () => 'sales-nurul-aina',
  ensureSession: vi.fn().mockResolvedValue(undefined),
  invalidateSession: vi.fn()
}))

afterEach(() => vi.unstubAllGlobals())

const input = {
  question: 'What is blocking this booking?',
  persona: 'sales-admin',
  page: { name: 'Case', bookingId: 'BK-9001' }
} as const
const answer = { answer: 'The booking is waiting on documents.', citations: [] }

it('posts the page context in the plain assistant request body', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json(answer))
  vi.stubGlobal('fetch', fetch)

  await expect(askAssistant(input)).resolves.toEqual(answer)
  expect(fetch.mock.calls[0][0]).toBe('/api/assistant')
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual(input)
})

it('posts the page context in the streaming assistant request body', async () => {
  const event = { type: 'answer', answer }
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(`data: ${JSON.stringify(event)}\n\n`))
  vi.stubGlobal('fetch', fetch)
  const onEvent = vi.fn()

  await askAssistantStream(input, onEvent)

  expect(onEvent).toHaveBeenCalledWith(event)
  expect(fetch.mock.calls[0][0]).toBe('/api/assistant/stream')
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual(input)
})

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { STORIES } from '@mortar/core'
import type { JevCache } from '@mortar/core'
import { createJevService } from '@mortar/jev'
import { maskForAi } from '../documents/mask'

const REPLY = {
  model: 'jev-1.14.0',
  answers: {
    responsiveness: {
      type: 'score',
      score: 1.03,
      confidence: 0.22,
      legend: { '0': 'Unresponsive', '1': 'Slow', '2': 'Prompt' },
      probabilities: { '0': 0.24, '1': 0.48, '2': 0.28 }
    },
    hesitation: {
      type: 'score',
      score: 0.08,
      confidence: 0.88,
      legend: { '0': 'Committed', '1': 'Some doubts', '2': 'Strong doubts' },
      probabilities: { '0': 0.92, '1': 0.08, '2': 0 }
    }
  },
  usage: { input_tokens: 565, output_tokens: 35 }
}

const noCache: JevCache = { get: () => Promise.resolve(null), put: () => Promise.resolve() }
const previousBaseUrl = process.env.TYPESAFE_BASE_URL
let api: ReturnType<typeof Bun.serve>
const bodies: string[] = []

beforeAll(() => {
  api = Bun.serve({
    port: 0,
    fetch: async (req) => {
      bodies.push(await req.text())
      return Response.json(REPLY)
    }
  })
  process.env.TYPESAFE_BASE_URL = `http://127.0.0.1:${api.port}`
})

afterAll(async () => {
  if (previousBaseUrl === undefined) delete process.env.TYPESAFE_BASE_URL
  else process.env.TYPESAFE_BASE_URL = previousBaseUrl
  await api.stop(true)
})

// The TypeSafe SDK read a network reply in a way Bun refused, so every live
// call fell back. This runs the real SDK over real HTTP on Bun.
test('a live TypeSafe reply over HTTP reaches the caller on Bun', async () => {
  const jev = createJevService({ apiKey: 'test-key', cache: noCache, mask: maskForAi })
  const story = STORIES[0]

  const answer = await jev.signals({ bookingId: story.booking.id, messages: story.messages })

  expect(answer.meta.source).toBe('live')
  expect(answer.hesitation).toEqual({ score: 0.08, confidence: 0.88 })
})

test('the HTTP request to TypeSafe carries no name, IC or phone from a message body', async () => {
  const jev = createJevService({
    apiKey: 'test-key',
    cache: noCache,
    mask: maskForAi,
    knownFor: () => [
      { kind: 'name', value: 'Zulkifli Hakimi Ramli' },
      { kind: 'ic', value: '000000-00-5678' },
      { kind: 'phone', value: '+60 00-000 6789' }
    ]
  })
  const story = STORIES[0]
  const buyerMessage = {
    ...story.messages.find((m) => m.senderRole === 'buyer')!,
    body: 'Saya Zulkifli Hakimi Ramli, IC 000000-00-5678, tel +60 00-000 6789.'
  }
  bodies.length = 0

  await jev.signals({ bookingId: story.booking.id, messages: [buyerMessage] })

  expect(bodies).toHaveLength(1)
  for (const real of ['Zulkifli', '000000-00-5678', '000 6789']) expect(bodies[0]).not.toContain(real)
})

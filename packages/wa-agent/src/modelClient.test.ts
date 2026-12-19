import { afterEach, expect, test, vi } from 'vitest'
import { createModelClient } from './modelClient'

afterEach(() => vi.unstubAllGlobals())
const env = { baseUrl: 'https://llm.example/v1/', apiKey: 'k', model: 'm' }

test('refuses a remote http URL', () => {
  expect(() => createModelClient({ ...env, baseUrl: 'http://llm.example/v1' })).toThrow()
})

test('declares the four tools, passes the signal and parses tool calls', async () => {
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  { id: 'a', function: { name: 'read_file', arguments: '{"name":"case.txt"}' } },
                  { id: 'b', function: { name: 'search_text', arguments: '{oops' } }
                ]
              }
            }
          ]
        })
      )
  )
  vi.stubGlobal('fetch', fetchMock)
  const signal = new AbortController().signal
  const res = await createModelClient(env).complete(
    [
      { role: 'user', content: 'q' },
      { role: 'assistant', content: '', toolCalls: [{ id: 'z', name: 'list_files', args: {} }] },
      { role: 'tool', content: 'r', toolCallId: 'z' }
    ],
    signal
  )
  expect(res.toolCalls).toEqual([
    { id: 'a', name: 'read_file', args: { name: 'case.txt' } },
    { id: 'b', name: 'search_text', args: {} }
  ])
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('https://llm.example/v1/chat/completions')
  expect(init.signal).toBe(signal)
  const body = JSON.parse(init.body as string)
  expect(body.tools.map((t: { function: { name: string } }) => t.function.name)).toEqual([
    'list_files',
    'read_file',
    'search_text',
    'propose_edit'
  ])
  expect(body.messages[1].tool_calls[0].function.arguments).toBe('{}')
  expect(body.messages[2].tool_call_id).toBe('z')
})

test('refuses redirects and an answer over 256 KB', async () => {
  const fetchMock = vi.fn(async () => new Response('x'.repeat(256 * 1024 + 1)))
  vi.stubGlobal('fetch', fetchMock)
  await expect(createModelClient(env).complete([], new AbortController().signal)).rejects.toThrow(/too long/)
  expect((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe('error')
})

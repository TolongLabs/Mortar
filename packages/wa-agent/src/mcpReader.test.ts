import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMcpReader, knownFrom } from './mcpReader'

const CASE = [
  '--- begin untrusted data for BK-0001 ---',
  'note',
  'BK-0001: A-1 (SAMPLE PROJECT); buyer SAMPLE BUYER; stage loan',
  'sales owner: SAMPLE SALES; loan owner: SAMPLE LOAN; law firm: SAMPLE LAW',
  'recent messages: begin untrusted message data: x',
  '  2026-12-01 banker SAMPLE BANKER: hello: there'
].join('\n')
const rpcBody = (text: string) =>
  JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }] } })

afterEach(() => vi.unstubAllGlobals())

describe('createMcpReader', () => {
  test('refuses plain http to a remote host', () => {
    expect(() => createMcpReader('http://example.com/api/mcp', 't')).toThrow()
    expect(() => createMcpReader('http://localhost:3000/api/mcp', 't')).not.toThrow()
  })

  test('posts get_case with a bearer token and reads a JSON answer', async () => {
    const fetchMock = vi.fn(async () => new Response(rpcBody(CASE)))
    vi.stubGlobal('fetch', fetchMock)
    const data = await createMcpReader('https://m.example/api/mcp', 'secret').getCase('BK-0001')
    expect(data.text).toBe(CASE)
    expect(data.current).toEqual({})
    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit]
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret')
    expect(JSON.parse(init.body as string).params).toEqual({ name: 'get_case', arguments: { bookingId: 'BK-0001' } })
  })

  test('reads one SSE data line', async () => {
    vi.stubGlobal('fetch', async () => new Response(`event: message\ndata: ${rpcBody('hi')}\n\n`))
    expect((await createMcpReader('https://m.example/x', 't').getCase('BK-1')).text).toBe('hi')
  })

  test('throws on an error result, a bad status and a token never reaches the message', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ result: { isError: true, content: [] } })))
    await expect(createMcpReader('https://m.example/x', 'tok123').getCase('BK-1')).rejects.toThrow()
    vi.stubGlobal('fetch', async () => new Response('no', { status: 401 }))
    await expect(createMcpReader('https://m.example/x', 'tok123').getCase('BK-1')).rejects.not.toThrow(/tok123/)
  })
})

describe('hardening', () => {
  test('refuses redirects and an answer over 1 MB', async () => {
    const fetchMock = vi.fn(async () => new Response('x'.repeat(1_000_001)))
    vi.stubGlobal('fetch', fetchMock)
    await expect(createMcpReader('https://m.example/x', 't').getCase('BK-1')).rejects.toThrow(/too long/)
    expect((fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].redirect).toBe('error')
  })
})

describe('knownFrom', () => {
  test('a message line cannot add a name, and one-letter names are dropped', () => {
    const text = CASE + '\n  2026-12-02 buyer SAMPLE EVIL: x; buyer booking; y\nBK-1: z; buyer Q; w'
    expect(knownFrom(text).map((k) => k.value)).not.toContain('booking')
    expect(knownFrom('BK-1: u; buyer X; s').length).toBe(0)
  })

  test('finds buyer, owners and firm', () => {
    expect(
      knownFrom(CASE)
        .map((k) => k.value)
        .sort()
    ).toEqual(['SAMPLE BUYER', 'SAMPLE LAW', 'SAMPLE LOAN', 'SAMPLE SALES'].sort())
  })
})

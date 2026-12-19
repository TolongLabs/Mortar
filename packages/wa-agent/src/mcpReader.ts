import type { CaseData, KnownValue, MortarReader } from './types'

const MAX_RESPONSE_BYTES = 1_000_000

/** Mortar's MCP route is stateless, so one `tools/call` needs no `initialize` first. */
export function createMcpReader(url: string, token: string, timeoutMs = 8000): MortarReader {
  const parsed = URL.canParse(url) ? new URL(url) : null
  const local = parsed?.hostname === 'localhost' || parsed?.hostname === '127.0.0.1'
  if (!parsed || (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:'))) {
    throw new Error('the Mortar MCP URL must be https, or localhost')
  }
  return {
    async getCase(bookingId) {
      const res = await fetch(parsed, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'get_case', arguments: { bookingId } }
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (!res.ok) throw new Error(`mortar answered ${res.status}`)
      const raw = await readCapped(res, MAX_RESPONSE_BYTES)
      const text = readText(raw)
      return { text, known: knownFrom(text), current: {} } satisfies CaseData
    }
  }
}

function readText(raw: string): string {
  const json = raw.trimStart().startsWith('{')
    ? raw
    : raw
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .pop()
        ?.slice(5)
  if (!json) throw new Error('mortar answer had no data')
  const body = JSON.parse(json) as { result?: { isError?: boolean; content?: { type?: string; text?: string }[] } }
  const result = body.result
  if (!result || result.isError) throw new Error('mortar tool error')
  const text = (result.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n')
  if (!text) throw new Error('mortar answer was empty')
  return text
}

/** shortcut: parses the text layout of `get_case`; breaks if that layout changes, then read structured data instead. */
export function knownFrom(text: string): KnownValue[] {
  const names = new Set<string>()
  for (const line of text.split('\n')) {
    // Message lines are written by outsiders: read names from the header only.
    if (line.startsWith('recent messages:')) break
    const buyer = /;\s*buyer ([^;]+?)(?:;|$)/.exec(line)
    if (buyer) names.add(buyer[1]!.trim())
    const owners = /^sales owner: (.+?); loan owner: (.+?); law firm: (.+)$/.exec(line)
    if (owners) for (const n of owners.slice(1)) names.add(n.trim())
  }
  return [...names]
    .filter((n) => (n.match(/\p{L}/gu) ?? []).length >= 2)
    .map((value) => ({ kind: 'name' as const, value }))
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let bytes = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > maxBytes) {
      void reader.cancel().catch(() => undefined)
      throw new Error('answer too long')
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

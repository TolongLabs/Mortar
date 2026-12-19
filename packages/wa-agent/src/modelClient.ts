import { EDIT_TOOLS, READ_TOOLS, type ChatMessage, type ModelClient, type ToolCall } from './types'

const MAX_RESPONSE_BYTES = 256 * 1024
const str200 = { type: 'string', maxLength: 200 }
const fn = (name: string, description: string, properties: object, required: string[]) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } }
})

const TOOLS = [
  fn('list_files', 'List the files you may read.', {}, []),
  fn('read_file', 'Read one file by its bare name.', { name: { type: 'string', maxLength: 120 } }, ['name']),
  fn('search_text', 'Search the files for a plain text, case-insensitive.', { query: str200 }, ['query']),
  fn(
    'propose_edit',
    'Ask a staff member to change one field. Nothing changes until a person checks it.',
    { field: str200, newValue: str200, reason: str200 },
    ['field', 'newValue', 'reason']
  )
]
// Keeps the schema list and the contract's tool names from drifting apart.
if (TOOLS.length !== READ_TOOLS.length + EDIT_TOOLS.length) throw new Error('tool list out of step with types.ts')

export function createModelClient(env: { baseUrl: string; apiKey: string; model: string }): ModelClient {
  const base = URL.canParse(env.baseUrl) ? new URL(env.baseUrl) : null
  const local = base?.hostname === 'localhost' || base?.hostname === '127.0.0.1'
  if (!base || (base.protocol !== 'https:' && !(local && base.protocol === 'http:'))) {
    throw new Error('the model URL must be https, or localhost')
  }
  const endpoint = `${env.baseUrl.replace(/\/+$/, '')}/chat/completions`

  return {
    async complete(messages, signal) {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.apiKey}` },
        body: JSON.stringify({ model: env.model, messages: messages.map(toWire), tools: TOOLS }),
        redirect: 'error',
        signal
      })
      if (!res.ok) throw new Error(`model answered ${res.status}`)
      const body = JSON.parse(await readCapped(res, MAX_RESPONSE_BYTES)) as {
        choices?: { message?: { content?: string | null; tool_calls?: WireCall[] } }[]
      }
      const message = body.choices?.[0]?.message
      if (!message) throw new Error('model answered nothing')
      return {
        text: message.content ?? '',
        toolCalls: (message.tool_calls ?? []).map((c, i) => ({
          id: c.id || `call-${i}`,
          name: c.function?.name ?? '',
          args: parseArgs(c.function?.arguments)
        }))
      }
    }
  }
}

interface WireCall {
  id?: string
  function?: { name?: string; arguments?: string }
}

function toWire(m: ChatMessage) {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
  if (m.role === 'assistant' && m.toolCalls?.length) {
    return {
      role: 'assistant',
      content: m.content || null,
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.name, arguments: JSON.stringify(c.args) }
      }))
    }
  }
  return { role: m.role, content: m.content }
}

/** Bad JSON becomes empty args, which the gate refuses. */
function parseArgs(raw: string | undefined): ToolCall['args'] {
  try {
    const v: unknown = JSON.parse(raw || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as ToolCall['args']) : {}
  } catch {
    return {}
  }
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

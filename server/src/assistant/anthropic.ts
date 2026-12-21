/**
 * The Anthropic adapter: one Messages API call over `fetch`, with no new
 * dependency. It translates the shapes in `model.ts` into messages and back: a
 * model turn's tool calls become `tool_use` blocks, and the tool results in the
 * next turn become `tool_result` blocks paired with those calls in order, which
 * is the order the assistant loop writes them in.
 *
 * The key travels in the `x-api-key` header and reaches nothing else.
 */
import { isAbort, TOO_SLOW, type ModelCall, type ModelContent, type ModelPart, type ModelResponse } from './model'

const ENDPOINT = 'https://api.anthropic.com/v1/messages'
const API_VERSION = '2026-10-21'
const MAX_TOKENS = 2_048

export interface AnthropicOptions extends ModelCall {
  apiKey: string
  model: string
}

type Block =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string }
interface Message {
  role: 'user' | 'assistant'
  content: Block[]
}
interface MessagesResponse {
  content?: { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> }[]
  stop_reason?: string
}

/**
 * One model turn, inside the caller's deadline. What it throws is logged, so it
 * names the failure and nothing else: never the reply, which may quote the
 * request, and never the runtime's own message, which quotes a malformed key.
 */
export async function callAnthropic(options: AnthropicOptions): Promise<ModelResponse> {
  const doFetch = options.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch(ENDPOINT, {
      method: 'POST',
      // A redirect would carry the key to another address.
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        'x-api-key': options.apiKey,
        'anthropic-version': API_VERSION
      },
      // No `temperature`: the model refuses one.
      body: JSON.stringify({
        model: options.model,
        max_tokens: MAX_TOKENS,
        thinking: { type: 'disabled' },
        system: options.systemInstruction,
        messages: toMessages(options.contents),
        ...(options.json
          ? { output_config: { format: { type: 'json_schema', schema: options.json } } }
          : {
              tools: options.tools.map(({ name, description, parameters }) => ({
                name,
                description,
                input_schema: parameters
              }))
            })
      }),
      signal: options.signal
    })
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    throw new Error('anthropic request failed')
  }
  if (!res.ok) throw new Error(`anthropic ${res.status}`)
  try {
    return fromResponse((await res.json()) as MessagesResponse)
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    throw new Error('anthropic answer was not JSON')
  }
}

function toMessages(contents: readonly ModelContent[]): Message[] {
  let pending: string[] = []
  return contents.map((content, turn) => {
    const calls: string[] = []
    let result = 0
    const blocks = content.parts.flatMap((part): Block[] => {
      const out: Block[] = []
      if (part.inlineData) {
        const { mimeType, data } = part.inlineData
        out.push({ type: 'image', source: { type: 'base64', media_type: mimeType, data } })
      }
      // The API refuses an empty text block.
      if (part.text?.trim()) out.push({ type: 'text', text: part.text })
      if (part.functionCall) {
        const id = part.functionCall.id ?? `call_${turn}_${calls.length}`
        calls.push(id)
        out.push({ type: 'tool_use', id, name: part.functionCall.name ?? '', input: part.functionCall.args ?? {} })
      }
      if (part.functionResponse) {
        out.push({
          type: 'tool_result',
          tool_use_id: pending[result++]!,
          content: part.functionResponse.response.result
        })
      }
      return out
    })
    pending = calls
    // Nor does it take a message with no blocks, which a blank turn of history would be.
    if (blocks.length === 0) blocks.push({ type: 'text', text: '(empty)' })
    return { role: content.role === 'model' ? 'assistant' : 'user', content: blocks }
  })
}

/** Blocks are read by `type`, so one this adapter does not know is ignored. */
function fromResponse(response: MessagesResponse): ModelResponse {
  if (response.stop_reason === 'refusal') return { promptFeedback: { blockReason: 'refusal' } }
  const blocks = response.content ?? []
  // A call cut off by the token cap may hold half its arguments, so it never runs.
  if (response.stop_reason !== 'tool_use' && blocks.some((block) => block.type === 'tool_use')) return {}
  const parts = blocks.flatMap((block): ModelPart[] => {
    if (block.type === 'text' && block.text) return [{ text: block.text }]
    if (block.type === 'tool_use') return [{ functionCall: { id: block.id, name: block.name, args: block.input } }]
    return []
  })
  return { candidates: [{ content: { parts }, finishReason: response.stop_reason }] }
}

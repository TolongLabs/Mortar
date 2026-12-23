/**
 * The Anthropic adapter: one Messages API call over `fetch`, with no new
 * dependency. It translates the shapes in `model.ts` into messages and back: a
 * model turn's tool calls become `tool_use` blocks, and the tool results in the
 * next turn become `tool_result` blocks paired with those calls in order, which
 * is the order the assistant loop writes them in.
 *
 * With `onText` the reply is read as server-sent events, rebuilt into the same
 * message the JSON reply holds, and read by the same function.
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
interface ReplyBlock {
  type: string
  text?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
}
interface MessagesResponse {
  content?: ReplyBlock[]
  stop_reason?: string
}
interface StreamEvent {
  type: string
  index: number
  content_block?: ReplyBlock
  delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string }
  error?: { type?: string }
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
        max_tokens: options.maxTokens ?? MAX_TOKENS,
        thinking: { type: 'disabled' },
        ...(options.onText && { stream: true }),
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
    return fromResponse(
      options.onText ? await readStream(res, options.onText) : ((await res.json()) as MessagesResponse)
    )
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    if (e instanceof StreamFailure) throw e
    throw new Error('anthropic answer was not JSON')
  }
}

class StreamFailure extends Error {}

/**
 * Reads the events of one streamed reply, passing each piece of text on as it
 * arrives, a space between two text blocks as `fromResponse`'s parts are
 * joined. A tool's arguments arrive as pieces of JSON, read only once the reply
 * says it stopped to call the tool: cut off by the token cap, they are half a
 * value.
 */
async function readStream(res: Response, onText: (piece: string) => void): Promise<MessagesResponse> {
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  const blocks: ReplyBlock[] = []
  const inputs: string[] = []
  let stopReason: string | undefined
  let buffered = ''
  let spoke: number | undefined
  const say = (index: number, piece: string) => {
    if (!piece) return
    blocks[index]!.text += piece
    onText(spoke === undefined || spoke === index ? piece : ` ${piece}`)
    spoke = index
  }
  try {
    for (;;) {
      const { value, done } = await reader.read().catch((e) => {
        throw isAbort(e) ? e : new StreamFailure('anthropic stream failed')
      })
      if (done) throw new StreamFailure('anthropic stream ended early')
      // `stream: true` keeps a character split across two chunks until both are in.
      buffered += decoder.decode(value, { stream: true })
      const lines = buffered.split('\n')
      buffered = lines.pop()!
      for (const line of lines) {
        // Each event's JSON is on one `data:` line and names its own type, so the other lines are not needed.
        if (!line.startsWith('data:')) continue
        const event = JSON.parse(line.slice(5)) as StreamEvent
        const delta = event.delta
        if (event.type === 'content_block_start') {
          const block = event.content_block!
          blocks[event.index] = { ...block, text: '' }
          inputs[event.index] = ''
        } else if (event.type === 'content_block_delta') {
          if (delta?.type === 'text_delta') say(event.index, delta.text ?? '')
          if (delta?.type === 'input_json_delta') inputs[event.index] += delta.partial_json ?? ''
        } else if (event.type === 'message_delta') {
          stopReason = delta?.stop_reason ?? stopReason
        } else if (event.type === 'error') {
          const kind = /^[a-z_]+$/.exec(event.error?.type ?? '')?.[0] ?? 'error'
          throw new StreamFailure(`anthropic stream ${kind}`)
        } else if (event.type === 'message_stop') {
          if (stopReason === 'tool_use') {
            blocks.forEach((block, i) => {
              if (block.type === 'tool_use' && inputs[i]) block.input = JSON.parse(inputs[i]!)
            })
          }
          return { content: blocks, stop_reason: stopReason }
        }
      }
    }
  } finally {
    // Ends the upstream request when the reply is left early.
    void reader.cancel().catch(() => {})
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

/**
 * The OpenAI-compatible adapter: one `POST {AI_BASE_URL}/chat/completions` call
 * over `fetch`, with no new dependency. Hosted services and self-hosted model
 * servers speak this format, so one adapter covers both.
 *
 * It translates the shapes in `model.ts` into chat messages and back:
 * a model turn's tool calls become `tool_calls`, and the tool results in the
 * next turn become `tool` messages paired with those calls in order, which is
 * the order the assistant loop writes them in.
 *
 * The key, when there is one, travels in the `authorization` header and
 * reaches nothing else. The address is never part of an error.
 */
import { isAbort, TOO_SLOW, type ModelCall, type ModelContent, type ModelPart, type ModelResponse } from './model'

export interface OpenAiCompatibleOptions extends ModelCall {
  baseUrl: string
  apiKey: string | null
  model: string
}

type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
interface ChatToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}
type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ChatContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

interface ChatResponse {
  choices?: {
    message?: {
      content?: string | null
      tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[]
    }
    finish_reason?: string
  }[]
}

/** The same caps the Gemini adapter sends, so both providers answer at the same length. */
const MAX_TOKENS = 1_024

/**
 * One model turn, inside the caller's deadline. What it throws is logged, so it
 * names the failure and nothing else: never the address (a failed lookup's own
 * message names the host) and never the endpoint's reply (a self-hosted server
 * may echo the request, which carries tool results, back in its error).
 */
export async function callOpenAiCompatible(options: OpenAiCompatibleOptions): Promise<ModelResponse> {
  const doFetch = options.fetchImpl ?? fetch
  let res: Response
  try {
    res = await doFetch(`${options.baseUrl}/chat/completions`, {
      method: 'POST',
      // A redirect could move the conversation to an address the boot check
      // never saw, plain http included, so one is a failure, not a hop.
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {})
      },
      body: JSON.stringify({
        model: options.model,
        messages: toMessages(options.systemInstruction, options.contents),
        ...(options.json
          ? { response_format: { type: 'json_object' }, temperature: 0 }
          : {
              tools: options.tools.map((declaration) => ({ type: 'function', function: declaration })),
              // `auto`, as on Gemini: the model asks for facts until it has
              // enough, then answers.
              tool_choice: 'auto',
              temperature: 0.2
            }),
        // `max_tokens`, not `max_completion_tokens`: self-hosted servers read
        // the older name, and the cap is the same either way.
        max_tokens: options.maxTokens ?? MAX_TOKENS
      }),
      signal: options.signal
    })
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    throw new Error('openai-compatible request failed')
  }
  if (!res.ok) throw new Error(`openai-compatible ${res.status}`)
  try {
    return fromResponse((await res.json()) as ChatResponse)
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    throw new Error('openai-compatible answer was not JSON')
  }
}

/** The conversation as chat messages. A tool result is paired with the call that asked for it, in order. */
function toMessages(system: string, contents: readonly ModelContent[]): ChatMessage[] {
  const messages: ChatMessage[] = [{ role: 'system', content: system }]
  let pending: string[] = []
  contents.forEach((content, turn) => {
    if (content.role === 'model') {
      const calls = content.parts.flatMap((part) => (part.functionCall ? [part.functionCall] : []))
      const toolCalls = calls.map((call, index) => ({
        id: call.id ?? `call_${turn}_${index}`,
        type: 'function' as const,
        function: { name: call.name ?? '', arguments: JSON.stringify(call.args ?? {}) }
      }))
      pending = toolCalls.map((call) => call.id)
      messages.push({
        role: 'assistant',
        content: textOf(content.parts) || null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {})
      })
      return
    }
    const results = content.parts.flatMap((part) => (part.functionResponse ? [part.functionResponse] : []))
    if (results.length > 0) {
      results.forEach((result, index) => {
        messages.push({
          role: 'tool',
          tool_call_id: pending[index]!,
          content: result.response.result
        })
      })
      pending = []
      return
    }
    const image = content.parts.some((part) => part.inlineData)
    messages.push({
      role: 'user',
      content: image
        ? content.parts.flatMap((part): ChatContentPart[] => [
            ...(part.inlineData
              ? [
                  {
                    type: 'image_url' as const,
                    image_url: { url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` }
                  }
                ]
              : []),
            ...(part.text ? [{ type: 'text' as const, text: part.text }] : [])
          ])
        : textOf(content.parts)
    })
  })
  return messages
}

const textOf = (parts: readonly ModelPart[]) =>
  parts
    .map((part) => part.text ?? '')
    .filter(Boolean)
    .join('\n')

/**
 * The first choice in the shapes the callers read. Arguments that are not a
 * JSON object become no arguments: the tools validate what they are given, so a
 * malformed call asks a narrower question rather than failing the request.
 */
function fromResponse(response: ChatResponse): ModelResponse {
  const choice = response.choices?.[0]
  if (!choice) return {}
  if (choice.finish_reason === 'content_filter') return { promptFeedback: { blockReason: 'content_filter' } }
  const message = choice.message ?? {}
  const parts: ModelPart[] = []
  if (message.content) parts.push({ text: message.content })
  for (const call of message.tool_calls ?? []) {
    parts.push({
      functionCall: {
        ...(call.id ? { id: call.id } : {}),
        name: call.function?.name,
        args: parseArgs(call.function?.arguments)
      }
    })
  }
  return {
    candidates: [{ content: { parts }, ...(choice.finish_reason ? { finishReason: choice.finish_reason } : {}) }]
  }
}

function parseArgs(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

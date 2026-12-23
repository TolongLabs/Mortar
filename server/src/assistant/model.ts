/**
 * The seam between Mortar's AI features and whichever model serves them. Ask
 * Mortar AI and the document AI backup both speak the shapes below and call
 * `callModel`; an adapter turns them into one provider's request and back.
 *
 * Three adapters: Gemini (`gemini.ts`, the default), Anthropic
 * (`anthropic.ts`) and any endpoint that speaks the OpenAI-compatible chat
 * completions format (`openai.ts`), which a self-hosted model can serve. The
 * server picks one at boot from `AI_PROVIDER`; nothing a screen sends can
 * change it.
 *
 * The shapes are Gemini's, because Gemini came first and they carry everything
 * the adapters need: text, an inline image, a tool call and a tool result.
 */
import { error } from '../util'
import { callAnthropic } from './anthropic'
import { callGemini } from './gemini'
import { callOpenAiCompatible } from './openai'

/**
 * The whole request, tool loop included, is bounded by this. The timer is the
 * caller's, not an adapter's: a fresh timer per call would let four rounds run
 * for four times this while the browser has already given up.
 */
export const ASSISTANT_TIMEOUT_MS = 30_000

/**
 * A flash-lite model, measured on this desk's prompts against the same
 * question set the Jev proxy runs: correct at a fifth of the latency, and
 * cheap enough that a whole desk can ask all morning.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

export const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-5-5'

export const AI_PROVIDERS = ['gemini', 'anthropic', 'openai-compatible'] as const
export type AiProviderName = (typeof AI_PROVIDERS)[number]

export interface ModelFunctionCall {
  /** Set by providers that pair a result with its call by id. */
  id?: string
  name?: string
  args?: Record<string, unknown>
}
export interface ModelPart {
  text?: string
  inlineData?: { mimeType: string; data: string }
  functionCall?: ModelFunctionCall
  functionResponse?: { name: string; response: { result: string } }
}
export interface ModelContent {
  role: 'user' | 'model'
  parts: ModelPart[]
}
export interface ModelResponse {
  candidates?: {
    content?: { parts?: ModelPart[] }
    finishReason?: string
  }[]
  /** A prompt or a tool turn the provider refused, with the reason. */
  promptFeedback?: { blockReason?: string }
}

/** A tool the model may call. `parameters` is a JSON Schema. */
export interface ToolDeclaration {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/** One model turn, whatever serves it. */
export interface ModelCall {
  systemInstruction: string
  contents: ModelContent[]
  tools: readonly ToolDeclaration[]
  /**
   * Text-only JSON answer in this JSON Schema, with no tools. Anthropic holds
   * the answer to it; the other adapters only turn JSON output on, so every
   * caller still checks what it gets. Anthropic takes only objects that list
   * every key as `required` and set `additionalProperties: false`.
   */
  json?: Record<string, unknown>
  /** Optional cap on output tokens; defaults to each adapter's own cap. */
  maxTokens?: number
  /**
   * Asks for the reply as it is written, each piece of text passed here as it
   * arrives. Only Anthropic streams; the other adapters ignore it and the text
   * is read from the reply, whole.
   */
  onText?: (piece: string) => void
  /** The request's own deadline. Required: the timeout belongs to the request, not to one turn. */
  signal: AbortSignal
  fetchImpl?: typeof fetch
}

/**
 * The AI settings as `server/src/index.ts` read them from the environment.
 * `provider` unset means Gemini, so a server configured before the seam
 * existed runs exactly as it did.
 */
export interface AiSettings {
  provider?: AiProviderName
  apiKey: string | null
  model?: string
  /** The OpenAI-compatible endpoint, up to and including its version path, such as `/v1`. */
  baseUrl?: string
  timeoutMs?: number
  /** Injected in tests so the model call can be faked. */
  fetchImpl?: typeof fetch
}

/** A provider that has everything it needs to answer. */
export interface ModelTarget {
  provider: AiProviderName
  model: string
  apiKey: string | null
  baseUrl: string | null
}

/**
 * The model a request will reach, or `null` when none is configured, in which
 * case the assistant answers 503 with a fallback and the document backup is
 * skipped. Gemini and Anthropic need a key. An OpenAI-compatible endpoint needs an address
 * and a model; its key is optional, because a self-hosted model may take none.
 */
export function modelTarget(settings: AiSettings | undefined): ModelTarget | null {
  if (!settings) return null
  if (settings.provider === 'openai-compatible') {
    if (!settings.baseUrl || !settings.model) return null
    return {
      provider: 'openai-compatible',
      model: settings.model,
      apiKey: settings.apiKey || null,
      baseUrl: settings.baseUrl
    }
  }
  if (!settings.apiKey) return null
  if (settings.provider === 'anthropic') {
    return {
      provider: 'anthropic',
      model: settings.model || DEFAULT_ANTHROPIC_MODEL,
      apiKey: settings.apiKey,
      baseUrl: null
    }
  }
  return { provider: 'gemini', model: settings.model || DEFAULT_GEMINI_MODEL, apiKey: settings.apiKey, baseUrl: null }
}

/** One model turn on the configured provider. */
export function callModel(target: ModelTarget, call: ModelCall): Promise<ModelResponse> {
  if (target.provider === 'openai-compatible') {
    return callOpenAiCompatible({ ...call, baseUrl: target.baseUrl!, apiKey: target.apiKey, model: target.model })
  }
  if (target.provider === 'anthropic') {
    return callAnthropic({ ...call, apiKey: target.apiKey!, model: target.model })
  }
  return callGemini({ ...call, apiKey: target.apiKey!, model: target.model })
}

/** `AI_PROVIDER` as read at boot. Unset or empty is Gemini; anything else unknown stops the server. */
export function readAiProvider(raw: string | undefined): AiProviderName {
  if (!raw) return 'gemini'
  if ((AI_PROVIDERS as readonly string[]).includes(raw)) return raw as AiProviderName
  throw new Error(`AI_PROVIDER must be one of ${AI_PROVIDERS.join(', ')}`)
}

/**
 * `AI_BASE_URL` as read at boot: https anywhere, or http on this machine only,
 * so a key and masked document text never cross a network in the clear. The
 * address itself is never part of the error, the log or `/api/health`.
 */
export function readAiBaseUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('AI_BASE_URL is not a valid address')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('AI_BASE_URL must use https, or http on localhost only')
  }
  if (url.username || url.password) throw new Error('AI_BASE_URL must not carry a user name or password')
  return raw.replace(/\/+$/, '')
}

/**
 * The AI settings from the environment, for the server and `live-check.ts`.
 * `AI_*` wins over the older `GEMINI_*` names, which keep working. `||`, not
 * `??`, because .env.example ships these empty. Anthropic reads only its own
 * key, so a key left over from another provider is never sent to it.
 */
export function readAiSettings(env: Record<string, string | undefined>): AiSettings {
  const provider = readAiProvider(env.AI_PROVIDER)
  if (provider === 'openai-compatible') {
    return {
      provider,
      apiKey: env.AI_API_KEY || null,
      model: env.AI_MODEL || undefined,
      baseUrl: env.AI_BASE_URL ? readAiBaseUrl(env.AI_BASE_URL) : undefined
    }
  }
  if (provider === 'anthropic') {
    return { provider, apiKey: env.ANTHROPIC_API_KEY || null, model: env.AI_MODEL || undefined }
  }
  return {
    provider,
    apiKey: env.AI_API_KEY || env.GEMINI_API_KEY || null,
    model: env.AI_MODEL || env.GEMINI_MODEL || undefined
  }
}

/** Whether a rejection is our deadline firing, whether the runtime says `AbortError` or `TimeoutError`. */
export function isAbort(e: unknown): boolean {
  return e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')
}

/** The one message an adapter throws when the deadline fires. */
export const TOO_SLOW = 'the model took too long to answer'

/** What the route sends back on a call that could not be made. */
export function modelErrorResponse(e: unknown): Response {
  const aborted = e instanceof Error && e.message === TOO_SLOW
  return error(503, aborted ? 'Mortar AI took too long. Try again.' : 'Mortar AI could not check. Try again.')
}

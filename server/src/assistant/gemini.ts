/**
 * The Gemini adapter: one `generateContent` call over `fetch`, with no new
 * dependency. The key travels in the `x-goog-api-key` header and reaches
 * nothing else: not the browser, not the log, not the tool results.
 *
 * The shapes in `model.ts` are the parts of the REST API the assistant uses.
 * Anything it does not recognise is ignored rather than guessed at, so a new
 * field in a response cannot break a parse.
 */
import { isAbort, TOO_SLOW, type ModelCall, type ModelResponse } from './model'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

export interface GeminiOptions extends ModelCall {
  apiKey: string
  model: string
}

/**
 * One model turn, inside the caller's deadline. A non-2xx is read for Google's
 * own error text, which says what to do about it ("API key not valid"), but the
 * key itself is never part of that text and the whole error is never returned
 * to the browser.
 */
export async function callGemini(options: GeminiOptions): Promise<ModelResponse> {
  const doFetch = options.fetchImpl ?? fetch
  try {
    const res = await doFetch(`${ENDPOINT}/${encodeURIComponent(options.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': options.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.systemInstruction }] },
        contents: options.contents,
        ...(options.json ? {} : { tools: [{ functionDeclarations: options.tools }] }),
        // `AUTO`, not `ANY`: `ANY` requires a function call on every turn, so
        // the model could never sit down and write the answer. It asks for
        // facts until it has enough, then answers.
        ...(options.json ? {} : { toolConfig: { functionCallingConfig: { mode: 'AUTO' } } }),
        generationConfig: options.json
          ? { maxOutputTokens: options.maxTokens ?? 1_024, temperature: 0, responseMimeType: 'application/json' }
          : { maxOutputTokens: options.maxTokens ?? 1_024, temperature: 0.2 }
      }),
      signal: options.signal
    })
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      // `await res.json()` on a Google error is not worth the bytes; the status
      // line carries the reason and the key is never in the body.
      throw new Error(`gemini ${res.status} ${res.statusText}${detail ? `: ${detail.slice(0, 200)}` : ''}`.trim())
    }
    return (await res.json()) as ModelResponse
  } catch (e) {
    if (isAbort(e)) throw new Error(TOO_SLOW)
    throw e
  }
}

/**
 * The provider seam: which model a configuration reaches, what boot refuses,
 * and the OpenAI-compatible adapter against a real HTTP server standing in for
 * a self-hosted model.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { askDocumentAi } from '../../documents/ai'
import { askSay, askUpdateAssist } from '../../assist/ai'
import { askOfferAi } from '../../flow/offerIntakeAi'
import {
  callModel,
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_GEMINI_MODEL,
  modelTarget,
  readAiBaseUrl,
  readAiProvider,
  readAiSettings,
  type AiSettings,
  type ModelContent
} from '../model'

describe('modelTarget', () => {
  test('an unset provider is Gemini, with the default model, when a key is set', () => {
    expect(modelTarget({ apiKey: 'k' })).toEqual({
      provider: 'gemini',
      model: DEFAULT_GEMINI_MODEL,
      apiKey: 'k',
      baseUrl: null
    })
  })

  test('Gemini without a key, or no settings at all, is no model', () => {
    expect(modelTarget({ apiKey: null })).toBeNull()
    expect(modelTarget(undefined)).toBeNull()
  })

  test('Anthropic runs its default model on a key, and is no model without one', () => {
    expect(modelTarget({ provider: 'anthropic', apiKey: 'k' })).toEqual({
      provider: 'anthropic',
      model: DEFAULT_ANTHROPIC_MODEL,
      apiKey: 'k',
      baseUrl: null
    })
    expect(modelTarget({ provider: 'anthropic', apiKey: null })).toBeNull()
  })

  test('an OpenAI-compatible endpoint needs an address and a model, and no key', () => {
    expect(
      modelTarget({ provider: 'openai-compatible', apiKey: null, model: 'm', baseUrl: 'http://localhost:1/v1' })
    ).toEqual({ provider: 'openai-compatible', model: 'm', apiKey: null, baseUrl: 'http://localhost:1/v1' })
    expect(modelTarget({ provider: 'openai-compatible', apiKey: 'k', model: 'm' })).toBeNull()
    expect(modelTarget({ provider: 'openai-compatible', apiKey: 'k', baseUrl: 'https://x.test/v1' })).toBeNull()
  })
})

describe('boot checks', () => {
  test('AI_PROVIDER unset or empty is Gemini, and an unknown name is refused', () => {
    expect(readAiProvider(undefined)).toBe('gemini')
    expect(readAiProvider('')).toBe('gemini')
    expect(readAiProvider('openai-compatible')).toBe('openai-compatible')
    expect(readAiProvider('anthropic')).toBe('anthropic')
    expect(() => readAiProvider('claude')).toThrow('AI_PROVIDER must be one of gemini, anthropic, openai-compatible')
  })

  test('each provider reads its own key, so no key is sent to another provider', () => {
    const env = { AI_API_KEY: 'ai', GEMINI_API_KEY: 'g', GEMINI_MODEL: 'gemini-x', ANTHROPIC_API_KEY: 'a' }
    expect(readAiSettings({ ...env, AI_PROVIDER: 'anthropic' })).toEqual({
      provider: 'anthropic',
      apiKey: 'a',
      model: undefined
    })
    expect(readAiSettings({ ...env, AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: '' }).apiKey).toBeNull()
    expect(readAiSettings({ ...env, AI_PROVIDER: 'anthropic', AI_MODEL: 'claude-x' }).model).toBe('claude-x')
    expect(readAiSettings({ ...env, AI_PROVIDER: '' })).toEqual({ provider: 'gemini', apiKey: 'ai', model: 'gemini-x' })
    expect(readAiSettings({ GEMINI_API_KEY: 'g', AI_API_KEY: '' }).apiKey).toBe('g')
  })

  test('AI_BASE_URL takes https anywhere and http on localhost only', () => {
    expect(readAiBaseUrl('https://models.example.test/v1/')).toBe('https://models.example.test/v1')
    expect(readAiBaseUrl('http://localhost:11434/v1')).toBe('http://localhost:11434/v1')
    expect(readAiBaseUrl('http://127.0.0.1:8000/v1')).toBe('http://127.0.0.1:8000/v1')
    expect(() => readAiBaseUrl('http://10.0.0.5:8000/v1')).toThrow('must use https, or http on localhost only')
    expect(() => readAiBaseUrl('http://localhost.example.test/v1')).toThrow('must use https')
    expect(() => readAiBaseUrl('ftp://localhost/v1')).toThrow('must use https')
    expect(() => readAiBaseUrl('not an address')).toThrow('not a valid address')
  })

  test('a refused address is never repeated in the error', () => {
    expect(() => readAiBaseUrl('http://secret-host.internal:8000/v1')).not.toThrow(/secret-host/)
    expect(() => readAiBaseUrl('https://user:pass@models.test/v1')).toThrow('must not carry a user name or password')
  })
})

describe('OpenAI-compatible adapter over HTTP', () => {
  const requests: { path: string; auth: string | null; body: Record<string, unknown> }[] = []
  const replies: unknown[] = []
  const server = Bun.serve({
    port: 0,
    async fetch(req): Promise<Response> {
      const path = new URL(req.url).pathname
      if (path.startsWith('/redirect/')) {
        return new Response(null, {
          status: 307,
          headers: { location: `http://127.0.0.1:${new URL(req.url).port}/v1/chat/completions` }
        })
      }
      if (path.startsWith('/echo/')) return new Response(`bad request: ${await req.text()}`, { status: 400 })
      requests.push({
        path: new URL(req.url).pathname,
        auth: req.headers.get('authorization'),
        body: (await req.json()) as Record<string, unknown>
      })
      return Response.json(replies.shift() ?? { choices: [] })
    }
  })
  afterAll(() => server.stop(true))
  const target = {
    provider: 'openai-compatible' as const,
    model: 'local-test',
    apiKey: 'local-key',
    baseUrl: `http://localhost:${server.port}/v1`
  }
  const signal = () => AbortSignal.timeout(5_000)

  test('a tool call, its result paired by id, and the answer', async () => {
    requests.length = 0
    replies.push(
      {
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: 'call_a',
                  type: 'function',
                  function: { name: 'get_case', arguments: '{"bookingId":"BK-9001"}' }
                },
                { id: 'call_b', type: 'function', function: { name: 'get_my_queue', arguments: 'not json' } }
              ]
            },
            finish_reason: 'tool_calls'
          }
        ]
      },
      { choices: [{ message: { content: 'BK-9001 waits on a payslip.' }, finish_reason: 'stop' }] }
    )
    const tools = [{ name: 'get_case', description: 'One booking', parameters: { type: 'object', properties: {} } }]
    const contents = [{ role: 'user' as const, parts: [{ text: 'What is BK-9001 waiting on?' }] }]

    const first = await callModel(target, { systemInstruction: 'You are Mortar.', contents, tools, signal: signal() })
    const parts = first.candidates?.[0]?.content?.parts ?? []
    expect(parts.map((p) => p.functionCall)).toEqual([
      { id: 'call_a', name: 'get_case', args: { bookingId: 'BK-9001' } },
      // Arguments that do not parse become none, and the tool validates what it gets.
      { id: 'call_b', name: 'get_my_queue', args: {} }
    ])

    const second = await callModel(target, {
      systemInstruction: 'You are Mortar.',
      contents: [
        ...contents,
        { role: 'model', parts },
        {
          role: 'user',
          parts: [
            { functionResponse: { name: 'get_case', response: { result: 'BK-9001: payslip missing' } } },
            { functionResponse: { name: 'get_my_queue', response: { result: 'queue: 1 case' } } }
          ]
        }
      ],
      tools,
      signal: signal()
    })
    expect(second.candidates?.[0]?.content?.parts).toEqual([{ text: 'BK-9001 waits on a payslip.' }])

    expect(requests.map((r) => r.path)).toEqual(['/v1/chat/completions', '/v1/chat/completions'])
    expect(requests[0].auth).toBe('Bearer local-key')
    expect(requests[0].body).toMatchObject({
      model: 'local-test',
      tool_choice: 'auto',
      tools: [{ type: 'function', function: tools[0] }],
      messages: [
        { role: 'system', content: 'You are Mortar.' },
        { role: 'user', content: 'What is BK-9001 waiting on?' }
      ]
    })
    expect((requests[1].body.messages as unknown[]).slice(2)).toEqual([
      {
        role: 'assistant',
        content: null,
        tool_calls: [
          { id: 'call_a', type: 'function', function: { name: 'get_case', arguments: '{"bookingId":"BK-9001"}' } },
          { id: 'call_b', type: 'function', function: { name: 'get_my_queue', arguments: '{}' } }
        ]
      },
      { role: 'tool', tool_call_id: 'call_a', content: 'BK-9001: payslip missing' },
      { role: 'tool', tool_call_id: 'call_b', content: 'queue: 1 case' }
    ])
  })

  test('an image travels as a data URL beside the question', async () => {
    requests.length = 0
    replies.push({ choices: [{ message: { content: 'A payslip.' } }] })
    await callModel(target, {
      systemInstruction: 's',
      contents: [
        {
          role: 'user',
          parts: [{ text: 'Read this.', inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { text: 'What is it?' }]
        }
      ],
      tools: [],
      signal: signal()
    })
    expect((requests[0].body.messages as unknown[])[1]).toEqual({
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
        { type: 'text', text: 'Read this.' },
        { type: 'text', text: 'What is it?' }
      ]
    })
  })

  test('no key sends no authorization header', async () => {
    requests.length = 0
    replies.push({ choices: [{ message: { content: 'ok' } }] })
    await callModel(
      { ...target, apiKey: null },
      { systemInstruction: 's', contents: [{ role: 'user', parts: [{ text: 'q' }] }], tools: [], signal: signal() }
    )
    expect(requests[0].auth).toBeNull()
  })

  test('a refusal by the content filter is a block, not an answer', async () => {
    replies.push({ choices: [{ message: { content: '' }, finish_reason: 'content_filter' }] })
    const res = await callModel(target, {
      systemInstruction: 's',
      contents: [{ role: 'user', parts: [{ text: 'q' }] }],
      tools: [],
      signal: signal()
    })
    expect(res).toEqual({ promptFeedback: { blockReason: 'content_filter' } })
  })

  test('a redirect is a failure, never a hop to an address the boot check did not see', async () => {
    requests.length = 0
    const call = callModel(
      { ...target, baseUrl: `http://localhost:${server.port}/redirect/v1` },
      { systemInstruction: 's', contents: [{ role: 'user', parts: [{ text: 'q' }] }], tools: [], signal: signal() }
    )
    expect(call).rejects.toThrow('openai-compatible request failed')
    await call.catch(() => undefined)
    expect(requests).toHaveLength(0)
  })

  test('a failure names neither the address nor what the endpoint echoed back', async () => {
    const unreachable = callModel(
      // Nothing listens on port 1, so it is refused at once, with no name lookup to wait for.
      { ...target, baseUrl: 'http://127.0.0.1:1/v1' },
      { systemInstruction: 's', contents: [{ role: 'user', parts: [{ text: 'q' }] }], tools: [], signal: signal() }
    )
    const refused = await unreachable.catch((e: Error) => e.message)
    expect(refused).toBe('openai-compatible request failed')

    const echoed = await callModel(
      { ...target, baseUrl: `http://localhost:${server.port}/echo/v1` },
      {
        systemInstruction: 's',
        contents: [{ role: 'user', parts: [{ text: 'Test Buyer 9001' }] }],
        tools: [],
        signal: signal()
      }
    ).catch((e: Error) => e.message)
    expect(echoed).toBe('openai-compatible 400')
  })

  test('the document AI backup asks for JSON with no tools, masked, and stays low confidence', async () => {
    requests.length = 0
    replies.push({
      choices: [
        {
          message: {
            content: JSON.stringify({
              docType: 'payslip',
              ics: ['[IC_1]'],
              name: '[NAME_1]',
              unit: null,
              bank: null,
              dates: [],
              appointmentDate: null
            })
          }
        }
      ]
    })
    const reading = await askDocumentAi({
      text: 'Payslip for Raymond Tan Wei Hong, IC 000000-00-9001',
      known: [
        { kind: 'name', value: 'Raymond Tan Wei Hong' },
        { kind: 'ic', value: '000000-00-9001' }
      ],
      assistant: { provider: 'openai-compatible', apiKey: null, model: 'local-test', baseUrl: target.baseUrl }
    })
    expect(reading).toMatchObject({
      docType: { value: 'payslip', confidence: 'low' },
      ics: [{ value: '000000-00-9001', confidence: 'low' }],
      name: { value: 'Raymond Tan Wei Hong', confidence: 'low' }
    })
    const body = requests[0].body
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.tools).toBeUndefined()
    // Masking runs before the text leaves: neither value reaches the model.
    expect(JSON.stringify(body)).not.toContain('000000-00-9001')
    expect(JSON.stringify(body)).not.toContain('Raymond Tan Wei Hong')
  })
})

describe('Anthropic adapter against a Messages API stub', () => {
  interface Schema {
    type?: string
    anyOf?: Schema[]
    items?: Schema
    enum?: unknown[]
    properties?: Record<string, Schema>
    required?: string[]
    additionalProperties?: boolean
  }
  interface Sent {
    url: string
    headers: Headers
    body: {
      max_tokens?: number
      messages: { role: string; content: { type: string; text?: string; [key: string]: unknown }[] }[]
      tools?: unknown[]
      output_config?: { format: { type: string; schema: Schema } }
    }
  }
  /** Refuses what the real API refuses for this model, so a bad request fails here first. */
  function stub(...replies: { content?: unknown[]; stop_reason: string }[]) {
    const sent: Sent[] = []
    const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Sent['body']
      sent.push({ url: String(url), headers: new Headers(init?.headers), body })
      const blocks = body.messages.flatMap((m) => m.content)
      const refused =
        'temperature' in body ||
        !(Number(body.max_tokens) >= 2048) ||
        body.messages[body.messages.length - 1]?.role !== 'user' ||
        body.messages.some((m) => m.content.length === 0) ||
        blocks.some((b) => b.type === 'text' && !b.text?.trim()) ||
        (body.output_config && !strict(body.output_config.format.schema))
      if (refused) return Response.json({ type: 'error', error: { message: 'Test Buyer 9001' } }, { status: 400 })
      const reply = replies.shift()
      const schema = body.output_config?.format.schema
      const answer = (reply?.content?.[0] as { text?: string } | undefined)?.text
      // The real API holds the answer to the schema, so one that does not fit means the caller sent the wrong schema.
      if (schema && !fits(schema, JSON.parse(answer!)))
        return new Response('answer outside the schema', { status: 400 })
      return Response.json(reply)
    }) as typeof fetch
    return { sent, fetchImpl }
  }
  function fits(schema: Schema, value: unknown): boolean {
    if (schema.anyOf) return schema.anyOf.some((option) => fits(option, value))
    if (schema.enum && !schema.enum.includes(value)) return false
    if (schema.type === 'null') return value === null
    if (schema.type === 'integer') return Number.isInteger(value)
    if (schema.type === 'array') return Array.isArray(value) && value.every((item) => fits(schema.items!, item))
    if (schema.type !== 'object') return typeof value === schema.type
    if (!value || typeof value !== 'object') return false
    const keys = Object.keys(schema.properties!)
    return (
      Object.keys(value).length === keys.length &&
      keys.every((key) => key in value && fits(schema.properties![key], (value as Record<string, unknown>)[key]))
    )
  }
  /** Every object lists all its keys and closes itself, as structured output requires. */
  function strict(schema: Schema): boolean {
    if (schema.anyOf) return schema.anyOf.every(strict)
    if (schema.type === 'array') return strict(schema.items!)
    if (schema.type !== 'object') return true
    const keys = Object.keys(schema.properties!)
    return (
      schema.additionalProperties === false &&
      keys.every((key) => schema.required?.includes(key)) &&
      Object.values(schema.properties!).every(strict)
    )
  }
  const target = modelTarget({ provider: 'anthropic', apiKey: 'test-key' })!
  const contents: ModelContent[] = [{ role: 'user', parts: [{ text: 'What is BK-9001 waiting on?' }] }]
  const call = { systemInstruction: 'You are Mortar.', contents, tools: [], signal: AbortSignal.timeout(5_000) }
  const text = (value: unknown) => ({
    content: [{ type: 'text', text: JSON.stringify(value) }],
    stop_reason: 'end_turn'
  })

  test('tool calls, their results paired by id, and the answer', async () => {
    const { sent, fetchImpl } = stub(
      {
        content: [
          { type: 'thinking', thinking: '', signature: 's' },
          { type: 'text', text: 'Looking.' },
          { type: 'tool_use', id: 'toolu_a', name: 'get_case', input: { bookingId: 'BK-9001' } },
          { type: 'tool_use', id: 'toolu_b', name: 'get_my_queue', input: {} }
        ],
        stop_reason: 'tool_use'
      },
      { content: [{ type: 'text', text: 'BK-9001 waits on a payslip.' }], stop_reason: 'end_turn' }
    )
    const parameters = { type: 'object', properties: {} }
    const tools = [{ name: 'get_case', description: 'One booking', parameters }]
    const first = await callModel(target, { ...call, tools, fetchImpl })
    const parts = first.candidates![0].content!.parts!
    expect(parts).toEqual([
      { text: 'Looking.' },
      { functionCall: { id: 'toolu_a', name: 'get_case', args: { bookingId: 'BK-9001' } } },
      { functionCall: { id: 'toolu_b', name: 'get_my_queue', args: {} } }
    ])
    const second = await callModel(target, {
      ...call,
      tools,
      fetchImpl,
      contents: [
        ...contents,
        { role: 'model', parts },
        {
          role: 'user',
          parts: [
            { functionResponse: { name: 'get_case', response: { result: 'payslip missing' } } },
            { functionResponse: { name: 'get_my_queue', response: { result: 'queue: 1 case' } } }
          ]
        }
      ]
    })
    expect(second.candidates![0].content!.parts).toEqual([{ text: 'BK-9001 waits on a payslip.' }])

    expect(sent[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(sent[0].headers.get('x-api-key')).toBe('test-key')
    expect(sent[0].headers.get('anthropic-version')).toBeTruthy()
    expect(sent[0].body).toMatchObject({
      model: 'claude-haiku-5-5',
      thinking: { type: 'disabled' },
      system: 'You are Mortar.',
      tools: [{ name: 'get_case', description: 'One booking', input_schema: parameters }]
    })
    expect(sent[1].body.messages.slice(1)).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Looking.' },
          { type: 'tool_use', id: 'toolu_a', name: 'get_case', input: { bookingId: 'BK-9001' } },
          { type: 'tool_use', id: 'toolu_b', name: 'get_my_queue', input: {} }
        ]
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'toolu_a', content: 'payslip missing' },
          { type: 'tool_result', tool_use_id: 'toolu_b', content: 'queue: 1 case' }
        ]
      }
    ])
  })

  test('an image travels as a base64 block beside the question', async () => {
    const { sent, fetchImpl } = stub(text('A payslip.'))
    const parts = [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }, { text: 'What is it?' }]
    await callModel(target, { ...call, contents: [{ role: 'user', parts }], fetchImpl })
    expect(sent[0].body.messages[0].content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
      { type: 'text', text: 'What is it?' }
    ])
  })

  test('a refusal is no answer, and a call cut off by the token cap never runs', async () => {
    const { fetchImpl } = stub(
      { content: [{ type: 'text', text: 'partial' }], stop_reason: 'refusal' },
      { content: [{ type: 'tool_use', id: 't', name: 'propose_add_task', input: {} }], stop_reason: 'max_tokens' }
    )
    expect(await callModel(target, { ...call, fetchImpl })).toEqual({ promptFeedback: { blockReason: 'refusal' } })
    expect(await callModel(target, { ...call, fetchImpl })).toEqual({})
  })

  test('a failure carries the status and nothing the API quoted back', async () => {
    const fetchImpl = (async () => new Response('Test Buyer 9001', { status: 400 })) as unknown as typeof fetch
    expect(await callModel(target, { ...call, fetchImpl }).catch((e: Error) => e.message)).toBe('anthropic 400')
  })

  test('a malformed key is never repeated in the error', async () => {
    // The real `fetch` refuses this header before it opens a connection.
    const broken = { ...target, apiKey: 'fake\u200bkey' }
    expect(await callModel(broken, call).catch((e: Error) => e.message)).toBe('anthropic request failed')
  })

  test('a blank turn of history still makes a message the API takes', async () => {
    const { sent, fetchImpl } = stub(text('ok'))
    const blank: ModelContent = { role: 'model', parts: [{ text: ' ' }] }
    await callModel(target, { ...call, contents: [...contents, blank, ...contents], fetchImpl })
    expect(sent[0].body.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
  })

  test('every JSON caller sends a schema the API takes, masked text and no tools, and reads the answer', async () => {
    const known = [{ kind: 'name' as const, value: 'Raymond Tan Wei Hong' }]
    const { sent, fetchImpl } = stub(
      text({
        docType: 'payslip',
        ics: [],
        name: '[NAME_1]',
        unit: null,
        bank: null,
        dates: [],
        appointmentDate: null
      }),
      text({ rewrite: '[NAME_1] will send a payslip.', followUpKind: 'none', days: 1 }),
      text({ say: 'Hello [NAME_1].' }),
      text({ ratePct: 4.1, acceptBy: null })
    )
    const assistant: AiSettings = { provider: 'anthropic', apiKey: 'test-key', fetchImpl }
    const line = 'Raymond Tan Wei Hong will send a payslip'
    expect((await askDocumentAi({ text: line, known, assistant }))?.name).toEqual({
      value: 'Raymond Tan Wei Hong',
      confidence: 'low'
    })
    expect((await askUpdateAssist(assistant, line, known))?.rewrite).toBe('Raymond Tan Wei Hong will send a payslip.')
    expect(await askSay(assistant, line, known)).toBe('Hello Raymond Tan Wei Hong.')
    expect(await askOfferAi({ text: line, known, unit: '', assistant })).toEqual({ ratePct: 4.1, acceptBy: null })
    expect(sent).toHaveLength(4)
    for (const { body } of sent) {
      expect(body.output_config?.format.type).toBe('json_schema')
      expect(body.tools).toBeUndefined()
      expect(JSON.stringify(body)).not.toContain('Raymond')
    }
  })
})

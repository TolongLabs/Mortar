/**
 * The provider seam: which model a configuration reaches, what boot refuses,
 * and the OpenAI-compatible adapter against a real HTTP server standing in for
 * a self-hosted model.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { askDocumentAi } from '../../documents/ai'
import { callModel, DEFAULT_GEMINI_MODEL, modelTarget, readAiBaseUrl, readAiProvider } from '../model'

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
    expect(() => readAiProvider('anthropic')).toThrow('AI_PROVIDER must be one of gemini, openai-compatible')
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

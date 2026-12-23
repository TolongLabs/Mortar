// Loopback-only stub for Mortar (/api/mcp and /api/intake/whatsapp) and Anthropic (/v1/messages).
import { createServer } from 'node:http'

const PORT = Number(process.env.STUB_PORT || 18080)
const KEYS = new Set(
  [process.env.MORTAR_KEY, process.env.WHATSAPP_INTAKE_KEY].filter((v) => typeof v === 'string' && v.length > 0)
)
const LLM_KEY = process.env.LLM_API_KEY || ''

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

const TOOLS = [
  {
    name: 'get_papers',
    description: 'Stub get_papers',
    inputSchema: { type: 'object', properties: { bookingId: { type: 'string' } }, required: ['bookingId'] }
  },
  {
    name: 'get_case',
    description: 'Stub get_case',
    inputSchema: { type: 'object', properties: { bookingId: { type: 'string' } }, required: ['bookingId'] }
  },
  {
    name: 'find_bookings',
    description: 'Stub find_bookings',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' }, stage: { type: 'string' } } }
  },
  { name: 'get_my_queue', description: 'Stub get_my_queue', inputSchema: { type: 'object', properties: {} } }
]

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`)
  const raw = await readBody(req)

  if (url.pathname === '/health') return sendJson(res, 200, { status: 'ok' })

  if (url.pathname === '/api/mcp') {
    const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (KEYS.size > 0 && !KEYS.has(auth)) return sendJson(res, 401, { error: 'unauthorized' })
    let rpc
    try {
      rpc = JSON.parse(raw || '{}')
    } catch {
      return sendJson(res, 400, { error: 'invalid_json' })
    }
    if (rpc.method === 'initialize') {
      return sendJson(res, 200, {
        jsonrpc: '2.0',
        id: rpc.id ?? null,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: { name: 'mortar-stub', version: '1.0.0' }
        }
      })
    }
    if (rpc.method === 'notifications/initialized') {
      res.writeHead(202).end()
      return
    }
    if (rpc.method === 'tools/list') {
      return sendJson(res, 200, { jsonrpc: '2.0', id: rpc.id ?? null, result: { tools: TOOLS } })
    }
    if (rpc.method === 'tools/call') {
      const name = rpc.params?.name
      const bookingId = rpc.params?.arguments?.bookingId || 'BK-9009'
      const text =
        name === 'find_bookings'
          ? '1 booking(s) match.\nBK-9009: A-12-03 (Demo); stage loan_applied'
          : name === 'get_case'
            ? `${bookingId}: A-12-03 (Demo)\ndocuments still outstanding: Payslip, Tax Form\npapers on file: IC Copy (received 3 Dec 2026)`
            : 'Payslip: needed\nTax Form: needed\nEPF Statement: on file\nBank Statement: on file\nIC Copy: on file\nEmployment Letter: on file'
      return sendJson(res, 200, {
        jsonrpc: '2.0',
        id: rpc.id ?? null,
        result: { content: [{ type: 'text', text }] }
      })
    }
    return sendJson(res, 404, { error: 'unknown_method' })
  }

  if (url.pathname === '/api/intake/whatsapp') {
    const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (KEYS.size > 0 && !KEYS.has(auth)) return sendJson(res, 401, { error: 'unauthorized' })
    const contentType = req.headers['content-type'] || ''
    if (!contentType.includes('multipart/form-data')) return sendJson(res, 400, { error: 'payload_required' })
    return sendJson(res, 200, {
      reply: 'Still needed: Payslip, Tax Form.',
      facts: {
        filed: [],
        alreadyOnFile: ['EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter'],
        held: 0,
        refused: 0,
        needed: ['Payslip', 'Tax Form']
      }
    })
  }

  if (url.pathname === '/v1/messages') {
    // The SDK sends a bearer token, and setup.sh doctor sends x-api-key.
    const apiKey = req.headers['x-api-key'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (LLM_KEY && apiKey !== LLM_KEY) return sendJson(res, 401, { error: 'unauthorized' })
    // Like the real model: look the papers up first, then answer from the result.
    const body = JSON.parse(raw || '{}')
    const lookup = (body.tools || []).find((tool) => /get_(papers|case)$/.test(tool.name || ''))
    const looked = (body.messages || []).some(
      (message) => Array.isArray(message.content) && message.content.some((part) => part.type === 'tool_result')
    )
    const content =
      lookup && !looked
        ? [{ type: 'tool_use', id: 'toolu_stub_1', name: lookup.name, input: { bookingId: 'BK-9009' } }]
        : [{ type: 'text', text: 'Still needed: Payslip, Tax Form.' }]
    return sendJson(res, 200, {
      id: 'msg_stub_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content,
      stop_reason: content[0].type === 'tool_use' ? 'tool_use' : 'end_turn',
      usage: { input_tokens: 10, output_tokens: 8 }
    })
  }

  return sendJson(res, 404, { error: 'not_found' })
})

server.listen(PORT, '127.0.0.1')

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.closeAllConnections()
    server.close(() => process.exit(0))
  })
}

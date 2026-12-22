import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { afterEach } from 'vitest'
import { z } from 'zod'

// A stand-in for Mortar's `/api/mcp` with its two agent keys: made-up bookings, no session.

export const EXTERNAL_KEY = 'stub-external-key-000000000000001'
export const INTERNAL_KEY = 'stub-internal-key-000000000000001'

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })

export async function startMortarStub(port = 0) {
  const calls: { key: string; tool: string; args: unknown }[] = []
  const server = createServer(async (req, res) => {
    const key = req.headers.authorization?.replace('Bearer ', '')
    if (key !== EXTERNAL_KEY && key !== INTERNAL_KEY) {
      res.writeHead(401).end()
      return
    }
    const mcp = new McpServer({ name: 'mortar-stub', version: '1.0.0' })
    const booking = { bookingId: z.string() }
    // Mortar decides what each key may read. The stub offers every tool to both keys, so the child's own list is tested.
    for (const tool of ['get_papers', 'get_case', 'find_bookings', 'get_my_queue', 'propose_task']) {
      mcp.registerTool(tool, { description: `Stub ${tool}`, inputSchema: booking }, (args) => {
        calls.push({ key, tool, args })
        return text(
          args.bookingId === 'BK-9009'
            ? `${tool} for [NAME_1], IC [IC_1]\nPayslip: needed`
            : `${args.bookingId} is not in Mortar`
        )
      })
    }
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    await mcp.connect(transport as Parameters<typeof mcp.connect>[0])
    await transport.handleRequest(req, res)
  })
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))
  const close = () => {
    server.closeAllConnections()
    server.close()
  }
  closers.push(close)
  const bound = (server.address() as AddressInfo).port
  return { url: `http://127.0.0.1:${bound}/api/mcp`, port: bound, calls, close }
}

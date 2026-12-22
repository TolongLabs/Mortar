import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { Logger } from '../records/logger.js'
import type { ToolRegistry } from './registry.js'

const MAX_DESCRIPTION_CHARS = 500
const MAX_ERROR_CHARS = 200
const HTTP_RETRY_MS = 30_000

interface McpServerBase {
  id: string
  tools: string[]
  chats: string[]
  timeoutMs: number
}

export type McpServerConfig =
  | (McpServerBase & { transport: 'stdio'; command: string[] })
  | (McpServerBase & { transport: 'http'; url: string; keyEnv: string })

export interface McpConnectOptions {
  /** Where an HTTP server's key is read from. */
  env?: Record<string, string | undefined>
  /** Wait between attempts to reach an HTTP server that was down at start. */
  httpRetryMs?: number
  /** Rewrites a result's text before the model or a record sees it. */
  mapResult?: (text: string) => string
}

export interface McpServerState {
  id: string
  status: 'connected' | 'unavailable'
  tools: string[]
  error?: string
}

export interface McpHost {
  /** One entry per configured server. */
  states(): McpServerState[]
  /** Calls one registered allowlisted tool directly through the existing MCP connection. */
  callTool(serverId: string, tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string>
  /** Closes every connection and stops every server process. */
  close(): Promise<void>
}

function shortError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.slice(0, MAX_ERROR_CHARS) || 'unknown error'
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), timeoutMs)
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Connects to each configured server and registers its allowlisted tools. Never throws for a server fault. */
export async function connectMcpServers(
  servers: McpServerConfig[],
  registry: ToolRegistry,
  logger: Logger,
  options: McpConnectOptions = {}
): Promise<McpHost> {
  const serverStates: McpServerState[] = []
  const clients = new Set<Client>()
  const retries = new Set<ReturnType<typeof setTimeout>>()
  const seenIds = new Set<string>()
  const serverById = new Map<string, McpServerConfig>()
  const invokers = new Map<string, (args: Record<string, unknown>, signal: AbortSignal) => Promise<string>>()
  let closed = false

  const clearInvokers = (serverId: string) => {
    const prefix = `${serverId}.`
    for (const key of invokers.keys()) {
      if (key.startsWith(prefix)) invokers.delete(key)
    }
  }

  const transportFor = (server: McpServerConfig): Transport => {
    if (server.transport === 'http') {
      const key = options.env?.[server.keyEnv]
      if (!key) throw new Error(`${server.keyEnv} is not set`)
      return new StreamableHTTPClientTransport(new URL(server.url), {
        requestInit: { headers: { Authorization: `Bearer ${key}` }, redirect: 'error' }
      }) as Transport
    }
    const [command, ...args] = server.command
    if (!command) throw new Error('empty command')
    return new StdioClientTransport({ command, args, stderr: 'pipe' })
  }

  const connect = async (server: McpServerConfig, state: McpServerState): Promise<void> => {
    const client = new Client({ name: 'aira', version: '0.0.0' })

    client.onclose = () => {
      if (state.status === 'connected') {
        state.status = 'unavailable'
        state.error ??= 'connection closed'
      }
    }
    client.onerror = (err) => {
      logger.warn('mcp_client_error', { serverId: server.id, error: shortError(err) })
    }

    clients.add(client)
    try {
      await withTimeout(
        client.connect(transportFor(server), { timeout: server.timeoutMs }),
        server.timeoutMs,
        'connect timed out'
      )
      const listed = await withTimeout(
        client.listTools(undefined, { timeout: server.timeoutMs }),
        server.timeoutMs,
        'list tools timed out'
      )

      const offeredByName = new Map(listed.tools.map((tool) => [tool.name, tool]))
      const allowlist = new Set(server.tools)
      for (const allowed of allowlist) {
        if (!offeredByName.has(allowed)) {
          logger.warn('mcp_missing_tool', { serverId: server.id, tool: allowed })
        }
      }

      const registeredTools: string[] = []
      clearInvokers(server.id)
      for (const tool of listed.tools) {
        if (!allowlist.has(tool.name)) continue
        const fullName = `${server.id}.${tool.name}`
        const invoke = async (toolArgs: unknown, signal: AbortSignal): Promise<string> => {
          if (state.status !== 'connected') {
            throw new Error(`mcp server ${server.id} is unavailable`)
          }
          const res = await client.callTool(
            { name: tool.name, arguments: toolArgs as Record<string, unknown> },
            undefined,
            // The registry owns the time limit and aborts through the signal. The client's own timer is set later,
            // so one slow call always ends as a timeout, never as a failure of the server.
            { signal, timeout: server.timeoutMs + 5000 }
          )
          if (res.isError) {
            throw new Error(`mcp tool ${fullName} returned an error`)
          }
          const parts: string[] = []
          if (Array.isArray(res.content)) {
            for (const item of res.content) {
              if (item.type === 'text' && typeof item.text === 'string') {
                parts.push(item.text)
              }
            }
          }
          const text = parts.join('\n')
          return options.mapResult ? options.mapResult(text) : text
        }
        registry.registerExternal({
          name: fullName,
          // One line: a server's description must not be able to add a line to the prompt.
          description: (tool.description ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION_CHARS),
          parameters: tool.inputSchema as Record<string, unknown>,
          feature: `mcp.${server.id}`,
          chats: server.chats,
          timeoutMs: server.timeoutMs,
          invoke
        })
        invokers.set(fullName, invoke)
        registeredTools.push(fullName)
      }

      state.status = 'connected'
      state.tools = registeredTools
      delete state.error
    } catch (err) {
      clearInvokers(server.id)
      state.status = 'unavailable'
      state.tools = []
      state.error = shortError(err)
      logger.warn('mcp_server_unavailable', { serverId: server.id, error: state.error })
      clients.delete(client)
      try {
        await client.close()
      } catch {
        // Ignore close errors after a failed connection.
      }
      // A program that fails to start is a fault in the install. A site that is down comes back.
      if (server.transport === 'http' && !closed) {
        const retry = setTimeout(() => {
          retries.delete(retry)
          void connect(server, state)
        }, options.httpRetryMs ?? HTTP_RETRY_MS)
        retry.unref()
        retries.add(retry)
      }
    }
  }

  for (const server of servers) {
    if (seenIds.has(server.id)) {
      const error = `duplicate server id: ${server.id}`
      logger.warn('mcp_duplicate_server_id', { serverId: server.id })
      serverStates.push({ id: server.id, status: 'unavailable', tools: [], error })
      continue
    }
    seenIds.add(server.id)
    serverById.set(server.id, server)

    const state: McpServerState = { id: server.id, status: 'unavailable', tools: [] }
    serverStates.push(state)
    await connect(server, state)
  }

  return {
    states(): McpServerState[] {
      return serverStates.map((s) => ({ ...s, tools: [...s.tools] }))
    },
    async callTool(
      serverId: string,
      tool: string,
      args: Record<string, unknown>,
      signal?: AbortSignal
    ): Promise<string> {
      const invoke = invokers.get(`${serverId}.${tool}`)
      const server = serverById.get(serverId)
      if (!invoke || !server) throw new Error(`mcp tool ${serverId}.${tool} is unavailable`)
      const timeout = AbortSignal.timeout(server.timeoutMs)
      return invoke(args, signal ? AbortSignal.any([signal, timeout]) : timeout)
    },
    async close(): Promise<void> {
      if (closed) return
      closed = true
      invokers.clear()
      for (const retry of retries) clearTimeout(retry)
      for (const state of serverStates) {
        if (state.status === 'connected') {
          state.status = 'unavailable'
          state.error ??= 'closed'
        }
      }
      await Promise.allSettled([...clients].map((client) => client.close()))
    }
  }
}

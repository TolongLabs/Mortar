import { afterEach, describe, expect, it, vi } from 'vitest'
import { configSchema } from '../../src/config/schema.js'
import { createLogger } from '../../src/records/logger.js'
import { createRedactor } from '../../src/records/redact.js'
import { connectMcpServers, type McpHost, type McpServerConfig } from '../../src/tools/mcp-client.js'
import { createToolRegistry } from '../../src/tools/registry.js'
import { EXTERNAL_KEY as KEY, startMortarStub } from '../support/mortar-stub.js'
import { tmpStorage } from '../support/tmp.js'

const closers: (() => Promise<unknown> | unknown)[] = []

afterEach(async () => {
  while (closers.length > 0) await closers.pop()?.()
})

function setup() {
  const logs: string[] = []
  const logger = createLogger({ level: 'warn', module: 'mcp-http-test', sink: (line) => logs.push(line) })
  const registry = createToolRegistry({
    storage: tmpStorage(),
    config: { tools: { defaultTimeoutMs: 500 } },
    logger,
    redactor: createRedactor()
  })
  return { logs, logger, registry }
}

const target = (url: string): McpServerConfig => ({
  id: 'mortar',
  transport: 'http',
  url,
  keyEnv: 'MORTAR_KEY',
  tools: ['get_papers'],
  chats: ['*'],
  timeoutMs: 2_000
})

const track = (host: McpHost): McpHost => {
  closers.push(() => host.close())
  return host
}

describe('MCP over Streamable HTTP', () => {
  it('sends the key from the environment and registers only allowlisted tools', async () => {
    const { url } = await startMortarStub()
    const { registry, logger } = setup()
    const host = track(await connectMcpServers([target(url)], registry, logger, { env: { MORTAR_KEY: KEY } }))
    expect(host.states()).toEqual([{ id: 'mortar', status: 'connected', tools: ['mortar.get_papers'] }])
    expect(registry.toolNames()).toContain('mortar.get_papers')
    expect(registry.toolNames()).not.toContain('mortar.get_case')
  })

  it('marks the server unavailable on a wrong or missing key and never logs the key', async () => {
    const { url } = await startMortarStub()
    const { registry, logger, logs } = setup()
    const wrong = track(await connectMcpServers([target(url)], registry, logger, { env: { MORTAR_KEY: 'wrong-key' } }))
    const missing = track(await connectMcpServers([target(url)], registry, logger, { env: {} }))
    expect(wrong.states()[0]?.status).toBe('unavailable')
    expect(missing.states()[0]?.error).toBe('MORTAR_KEY is not set')
    expect(logs.join('\n')).not.toContain('wrong-key')
  })

  it('connects later when the server was down at start', async () => {
    const first = await startMortarStub()
    first.close()
    const { registry, logger } = setup()
    const host = track(
      await connectMcpServers([target(first.url)], registry, logger, { env: { MORTAR_KEY: KEY }, httpRetryMs: 50 })
    )
    expect(host.states()[0]?.status).toBe('unavailable')
    await startMortarStub(first.port)
    await vi.waitFor(() => expect(host.states()[0]?.status).toBe('connected'), { timeout: 3_000 })
    expect(registry.toolNames()).toContain('mortar.get_papers')
  })

  it('refuses plain HTTP to another machine in config', () => {
    const mcp = configSchema.shape.mcp
    const parse = (url: string) => mcp.safeParse({ servers: [target(url)] }).success
    expect(parse('https://mortar.example/api/mcp')).toBe(true)
    expect(parse('http://127.0.0.1:3000/api/mcp')).toBe(true)
    expect(parse('http://mortar.example/api/mcp')).toBe(false)
    expect(parse('http://localhost.example/api/mcp')).toBe(false)
  })
})

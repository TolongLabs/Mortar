import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { z } from 'zod'
import { siteFile } from '../api/server.js'
import { hostAllowed, originAllowed } from '../api/writes.js'
import { COMMANDS, type CommandName } from './commands.js'
import { type Group, type GroupGatewayConfig, idKey } from './config.js'
import type { GroupState } from './state.js'

// One dashboard for both children (docs/trd/agent.md#dashboard). It listens on 127.0.0.1 only.

const PAGES = /^\/(overview|chats|memory|system(\/(health|settings|appearance))?)$/
/** What the dashboard may ask of a child's owner API. Everything else there stays closed. */
const CHILD_READS = new Set(['health', 'config', 'chats', 'activity', 'memory', 'deployment-settings', 'model-status'])
const MAX_BODY = 4 * 1024

const names = Object.keys(COMMANDS) as [CommandName, ...CommandName[]]
const forgetBody = z.strictObject({ chat: z.string() })
const commandBody = z.strictObject({ chat: z.string(), command: z.enum(names), on: z.boolean() })

export interface DashboardOptions {
  config: GroupGatewayConfig
  state: GroupState
  clear: (group: Group) => Promise<void>
  ownerToken: string
  siteDir: string
}

const lastFour = (id: string) => `…${idKey(id).slice(-4)}`

export function createDashboard(options: DashboardOptions): Server {
  const { config, state } = options

  const authorized = (request: IncomingMessage): boolean => {
    const token = Buffer.from(String(request.headers['x-tolongai-token'] ?? ''))
    const own = Buffer.from(options.ownerToken)
    return token.length === own.length && timingSafeEqual(token, own)
  }

  const groups = () =>
    config.groups.map((group) => ({
      chat: group.chat,
      scope: group.scope,
      about: group.scope === 'external' ? group.bookingId : group.profileId,
      muted: state.muted(group.id),
      members: group.members.map((member) => ({
        role: member.role,
        name: member.names[0] ?? null,
        ids: member.ids.map(lastFour)
      })),
      commands: names.map((name) => ({
        name,
        staffOnly: COMMANDS[name].staffOnly,
        on: state.enabled(group.id, name)
      }))
    }))

  const answers = async (url: string, headers: Record<string, string> = {}): Promise<boolean> => {
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(3_000) })
      const body = (await response.json()) as { status?: unknown }
      return response.ok && (body.status === 'ready' || body.status === 'connected')
    } catch {
      return false
    }
  }

  const services = async () => {
    const targets: [string, string][] = [
      ['WhatsApp bridge', new URL('/health', config.bridge).href],
      ...config.groups.map((group): [string, string] => [`${group.chat} child`, new URL('/health', group.child).href])
    ]
    const states = await Promise.all(targets.map(([, url]) => answers(url)))
    return {
      gateway: 'active',
      ...Object.fromEntries(targets.map(([name], i) => [name, states[i] ? 'active' : 'down']))
    }
  }

  async function api(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    const reply = (status: number, body: unknown) => json(response, status, body)
    if (
      !hostAllowed(request.headers.host) ||
      !originAllowed(request.headers.origin, [], request.headers.host) ||
      request.headers['sec-fetch-site'] === 'cross-site'
    )
      return reply(403, { error: 'origin_refused' })
    if (!authorized(request)) return reply(401, { error: 'owner_token_required' })

    const [, , target = '', route = '', ...rest] = url.pathname.split('/')
    if (rest.length > 0) return reply(404, { error: 'not_found' })

    if (target === 'gateway') {
      if (request.method === 'GET' && route === 'groups') return reply(200, { groups: groups() })
      if (request.method === 'GET' && route === 'services') return reply(200, { services: await services() })
      if (request.method !== 'POST' || (route !== 'forget' && route !== 'command'))
        return reply(404, { error: 'not_found' })
      const body = await readBody(request)
      if (route === 'forget') {
        const parsed = forgetBody.safeParse(body)
        const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
        if (!group) return reply(400, { error: 'invalid_body' })
        try {
          await options.clear(group)
          return reply(200, { cleared: true })
        } catch {
          return reply(502, { error: 'not_cleared' })
        }
      }
      const parsed = commandBody.safeParse(body)
      const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
      if (!group) return reply(400, { error: 'invalid_body' })
      state.setEnabled(group.id, parsed.data.command, parsed.data.on)
      return reply(200, { on: state.enabled(group.id, parsed.data.command) })
    }

    const group = config.groups.find((item) => item.scope === target)
    if (!group || !CHILD_READS.has(route)) return reply(404, { error: 'not_found' })
    if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
    try {
      const upstream = await fetch(new URL(`/owner-api/core/${route}${url.search}`, group.childApi), {
        headers: { 'x-tolongai-token': options.ownerToken },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
      })
      // The page treats 401 as its own token being wrong, and it is not: the child holds another one.
      return reply(upstream.status === 401 ? 502 : upstream.status, await upstream.json())
    } catch {
      return reply(502, { error: 'child_unavailable' })
    }
  }

  async function page(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return json(response, 405, { error: 'method_not_allowed' })
    if (url.pathname === '/' || url.pathname === '/app' || url.pathname === '/app/') {
      response.writeHead(302, { location: '/overview' }).end()
      return
    }
    const isPage = PAGES.test(url.pathname)
    const path = isPage ? '/app/preview.html' : url.pathname
    const file = path.startsWith('/app/') ? await siteFile(options.siteDir, path) : undefined
    if (!file || (!isPage && file.type.startsWith('text/html'))) return json(response, 404, { error: 'not_found' })
    response.writeHead(200, {
      'content-type': file.type,
      'cache-control': path.startsWith('/app/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY'
    })
    const body = isPage
      ? file.body
          .toString('utf8')
          .replace('<html ', '<html data-aira-install-mode="agent" ')
          .replace(/<title>[^<]*<\/title>/, '<title>Mortar Agent</title>')
          .replace('/app/dashboard/glyph.svg', '/app/dashboard/mortar.svg')
      : file.body
    response.end(request.method === 'HEAD' ? undefined : body)
  }

  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const work = url.pathname.startsWith('/api/') ? api(request, response, url) : page(request, response, url)
    work.catch(() => json(response, 500, { error: 'internal' }))
  })
}

function json(response: ServerResponse, status: number, body: unknown): void {
  if (response.headersSent) return
  response
    .writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    .end(JSON.stringify(body))
}

/** The JSON body, or undefined. A form cannot send this content type from another site. */
async function readBody(request: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(\s*;|$)/i.test(request.headers['content-type'] ?? '')) return undefined
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) return undefined
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

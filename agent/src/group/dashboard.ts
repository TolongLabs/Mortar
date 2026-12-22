import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { LOCKED_SETTINGS, OWNER_SETTINGS } from '../agent/scope.js'
import { siteFile } from '../api/server.js'
import { CARD_ID, holdsReservedKey, moodsVoiceOf, voiceOf } from '../api/studio-card.js'
import { hostAllowed, originAllowed } from '../api/writes.js'
import { createBridge } from './clients.js'
import { COMMANDS, type CommandName } from './commands.js'
import { type Group, type GroupGatewayConfig, idKey } from './config.js'
import type { GroupState } from './state.js'

// One dashboard for both children (docs/trd/agent.md#dashboard). It listens on 127.0.0.1 only.

const PAGES = /^\/(overview|phone|chats|characters|memory|system(\/(health|settings|appearance))?)$/
/** What the dashboard may ask of a child's owner API. Everything else there stays closed. */
const CHILD_READS = new Set([
  'health',
  'config',
  'chats',
  'activity',
  'memory',
  'deployment-settings',
  'model-status',
  'bookings'
])
const MAX_BODY = 4 * 1024
const MAX_CARD_BODY = 64 * 1024

const names = Object.keys(COMMANDS) as [CommandName, ...CommandName[]]
const pressBody = z.strictObject({ since: z.string().max(40).optional() })
const forgetBody = z.strictObject({ chat: z.string() })
const commandBody = z.strictObject({ chat: z.string(), command: z.enum(names), on: z.boolean() })
const muteBody = z.strictObject({ chat: z.string(), on: z.boolean() })
const optionsBody = z.strictObject({
  key: z.string().min(1).max(100),
  value: z.unknown(),
  expectedRevision: z.string().regex(/^[0-9a-f]{64}$/)
})

export interface DashboardOptions {
  config: GroupGatewayConfig
  state: GroupState
  clear: (group: Group) => Promise<void>
  ownerToken: string
  siteDir: string
}

const revision = z.string().regex(/^[0-9a-f]{64}$/)
const cardPatch = z.strictObject({ expectedRevision: revision, patch: z.record(z.string(), z.unknown()) })
const cardRemoval = z.strictObject({ expectedRevision: revision })

interface ChildCard {
  inUse: 'default' | 'edited'
  revision: string
  defaultChanged: boolean
  broken: boolean
  unknown: boolean
  stuck: boolean
  card: Record<string, unknown>
  moods: Record<string, unknown>
  rules: string
}

const sameCards = (a: ChildCard, b: ChildCard) =>
  isDeepStrictEqual(
    [a.inUse, voiceOf(a.card), moodsVoiceOf(a.moods)],
    [b.inUse, voiceOf(b.card), moodsVoiceOf(b.moods)]
  )

const lastFour = (id: string) => `…${idKey(id).slice(-4)}`

export function createDashboard(options: DashboardOptions): Server {
  const { config, state } = options
  const bridge = createBridge(config.bridge)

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

  const childJson = async (
    group: Group,
    path: string,
    init: RequestInit = {}
  ): Promise<{ status: number; body: unknown } | undefined> => {
    try {
      const upstream = await fetch(new URL(`/owner-api/core/${path}`, group.childApi), {
        ...init,
        headers: {
          'x-tolongai-token': options.ownerToken,
          ...(init.headers as Record<string, string> | undefined)
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000)
      })
      // The page treats 401 as its own token being wrong, and it is not: the child holds another one.
      return { status: upstream.status === 401 ? 502 : upstream.status, body: await upstream.json() }
    } catch {
      return undefined
    }
  }

  const childChat = async (
    group: Group
  ): Promise<{ chatId: string; revision: string; effective: Record<string, { value?: unknown }> } | undefined> => {
    const res = await childJson(group, 'chats')
    if (res?.status !== 200 || typeof res.body !== 'object' || res.body === null) return undefined
    const chats = (
      res.body as {
        chats?: {
          chatId?: unknown
          waId?: unknown
          settingsRevision?: unknown
          settings?: Record<string, { value?: unknown }>
        }[]
      }
    ).chats
    const chat = chats?.find((item) => item.waId === group.chat)
    if (
      !chat ||
      typeof chat.chatId !== 'string' ||
      typeof chat.settingsRevision !== 'string' ||
      typeof chat.settings !== 'object' ||
      chat.settings === null
    )
      return undefined
    return { chatId: chat.chatId, revision: chat.settingsRevision, effective: chat.settings }
  }

  const childCard = async (group: Group): Promise<ChildCard | undefined> => {
    const res = await childJson(group, `characters/${CARD_ID}/studio`)
    return res?.status === 200 ? (res.body as ChildCard) : undefined
  }

  const writeCard = (group: Group, method: 'PUT' | 'DELETE', body: unknown) =>
    childJson(group, `characters/${CARD_ID}/studio`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })

  /** Writes the buyer's child, then the staff one. A failed second write puts the first back. */
  async function saveCard(
    groups: [Group, Group],
    expectedRevision: string,
    patch: Record<string, unknown> | undefined
  ): Promise<{ status: number; body: unknown }> {
    const unavailable = { status: 502, body: { error: 'child_unavailable' } }
    const [first, second] = groups
    const [a, b] = await Promise.all(groups.map(childCard))
    if (!a || !b) return unavailable
    if (a.stuck || b.stuck) return { status: 409, body: { error: 'needs_repair' } }
    if (a.unknown || b.unknown) return { status: 409, body: { error: 'unknown_files' } }
    if (a.revision !== expectedRevision) return { status: 409, body: { error: 'stale_revision' } }
    const method = patch ? 'PUT' : 'DELETE'
    const written = await writeCard(first, method, { expectedRevision, ...(patch ? { patch } : {}) })
    if (!written) return unavailable
    if (written.status !== 200) return written
    const saved = written.body as { revision: string; changed: boolean }

    // A save that changes nothing on the default is no reason to touch the second's own card.
    if (patch && a.inUse === 'default' && !saved.changed)
      return { status: 200, body: { revision: saved.revision, changed: false, same: sameCards(a, b) } }

    const writeSecond = async () => {
      if (!patch) return writeCard(second, method, { expectedRevision: b.revision })
      if (sameCards(a, b)) return writeCard(second, method, { expectedRevision: b.revision, patch })
      // The two differ, and one patch on each would keep them apart: the second takes the first's whole voice.
      const now = await childCard(first)
      if (!now) return undefined
      const voice = { card: voiceOf(now.card), moods: moodsVoiceOf(now.moods) }
      return writeCard(second, method, { expectedRevision: b.revision, voice })
    }
    const other = await writeSecond()
    if (other?.status === 200) {
      const changed = saved.changed || (other.body as { changed: boolean }).changed
      // Null when a child cannot be read back: the writes are good, and nothing is claimed about the pair.
      const [x, y] = await Promise.all(groups.map(childCard))
      const same = x && y ? sameCards(x, y) : null
      return { status: 200, body: { revision: saved.revision, changed, same } }
    }
    // An unchanged first write has nothing to put back.
    if (saved.changed) {
      const back = await writeCard(first, 'PUT', { expectedRevision: saved.revision, undo: true })
      if (back?.status !== 200) return { status: 502, body: { error: 'cards_differ' } }
    }
    // What the second child refuses as invalid would be refused again: its reason goes to the owner.
    return other?.status === 400 ? other : unavailable
  }

  // One save at a time: two could leave each child with a different card.
  let saving: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = saving.then(work, work)
    saving = next
    return next
  }

  async function card(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const reply = (status: number, body: unknown) => json(response, status, body)
    const external = config.groups.find((item) => item.scope === 'external')
    const internal = config.groups.find((item) => item.scope === 'internal')
    if (!external || !internal) return reply(502, { error: 'child_unavailable' })
    if (request.method === 'GET') {
      const [a, b] = await Promise.all([external, internal].map(childCard))
      if (!a || !b) return reply(502, { error: 'child_unavailable' })
      return reply(200, {
        inUse: a.inUse,
        revision: a.revision,
        defaultChanged: a.defaultChanged || b.defaultChanged,
        broken: a.broken || b.broken,
        unknown: a.unknown || b.unknown,
        stuck: a.stuck || b.stuck,
        same: sameCards(a, b),
        otherEdited: b.inUse === 'edited',
        card: a.card,
        moods: a.moods,
        rules: { external: a.rules, internal: b.rules }
      })
    }
    if (request.method !== 'PUT' && request.method !== 'DELETE') return reply(405, { error: 'method_not_allowed' })
    const schema = request.method === 'PUT' ? cardPatch : cardRemoval
    const body = await readBody(request, MAX_CARD_BODY)
    // Before the schema, whose record drops such a key without a word.
    if (holdsReservedKey(body)) return reply(403, { error: 'field_locked' })
    const parsed = schema.safeParse(body)
    if (!parsed.success) return reply(400, { error: 'invalid_body' })
    const { expectedRevision } = parsed.data
    const patch = 'patch' in parsed.data ? (parsed.data.patch as Record<string, unknown>) : undefined
    const result = await inTurn(() => saveCard([external, internal], expectedRevision, patch))
    return reply(result.status, result.body)
  }

  /** The phone's link. Only here: no child route reaches it, and the QR code is never cached. */
  async function phone(request: IncomingMessage, response: ServerResponse, route: string): Promise<void> {
    const action = route === 'start' || route === 'stop' ? route : undefined
    if (route !== '' && !action) return json(response, 404, { error: 'not_found' })
    if (request.method !== (action ? 'POST' : 'GET')) return json(response, 405, { error: 'method_not_allowed' })
    // A start names the state it was pressed on, and so may a stop: an old page must not try again after a refusal it has
    // not shown, nor cancel a code that was just scanned.
    const pressed = action && pressBody.safeParse(await readBody(request))
    if (pressed && (!pressed.success || (action === 'start' && !pressed.data.since)))
      return json(response, 400, { error: 'invalid_body' })
    try {
      const since = pressed?.data?.since
      if (since) {
        const now = await bridge.link()
        if ('since' in now && now.since !== since) return json(response, 409, { error: 'state_changed' })
      }
      return json(response, 200, await bridge.link(action))
    } catch {
      return json(response, 502, { error: 'bridge_unavailable' })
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
    if (target === 'card' && route === '') return card(request, response)
    if (target === 'phone') return phone(request, response, route)

    if (target === 'gateway') {
      if (request.method === 'GET' && route === 'groups') return reply(200, { groups: groups() })
      if (request.method === 'GET' && route === 'services') return reply(200, { services: await services() })
      if (request.method !== 'POST' || (route !== 'forget' && route !== 'command' && route !== 'mute'))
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
      if (route === 'mute') {
        const parsed = muteBody.safeParse(body)
        const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
        if (!group) return reply(400, { error: 'invalid_body' })
        state.setMuted(group.id, parsed.data.on)
        return reply(200, { muted: state.muted(group.id) })
      }
      const parsed = commandBody.safeParse(body)
      const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
      if (!group) return reply(400, { error: 'invalid_body' })
      state.setEnabled(group.id, parsed.data.command, parsed.data.on)
      return reply(200, { on: state.enabled(group.id, parsed.data.command) })
    }

    const group = config.groups.find((item) => item.scope === target)
    if (!group) return reply(404, { error: 'not_found' })
    if (route === 'options') {
      if (request.method === 'GET') {
        const chat = await childChat(group)
        if (!chat) return reply(502, { error: 'child_unavailable' })
        return reply(200, {
          revision: chat.revision,
          open: Object.keys(OWNER_SETTINGS).map((key) => ({ key, value: chat.effective[key]?.value })),
          locked: Object.keys(LOCKED_SETTINGS).map((key) => ({ key, value: chat.effective[key]?.value }))
        })
      }
      if (request.method !== 'PUT') return reply(405, { error: 'method_not_allowed' })
      const raw = await readBody(request)
      const parsed = optionsBody.safeParse(raw)
      if (!parsed.success || typeof raw !== 'object' || raw === null || !('value' in raw)) {
        return reply(400, { error: 'invalid_body' })
      }
      const { key, value, expectedRevision } = parsed.data
      if (!Object.hasOwn(OWNER_SETTINGS, key)) return reply(403, { error: 'locked_setting' })
      if (!OWNER_SETTINGS[key]!.schema.safeParse(value).success) return reply(400, { error: 'invalid_setting' })
      const chat = await childChat(group)
      if (!chat) return reply(502, { error: 'child_unavailable' })
      const written = await childJson(group, 'settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ level: 'chat', scope: chat.chatId, key, value, expectedRevision })
      })
      if (!written) return reply(502, { error: 'child_unavailable' })
      if (written.status !== 200) return reply(written.status, written.body)
      const saved = written.body as { changed?: unknown; revision?: unknown }
      return reply(200, { revision: saved.revision, changed: saved.changed === true })
    }
    if (!CHILD_READS.has(route)) return reply(404, { error: 'not_found' })
    if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
    const res = await childJson(group, `${route}${url.search}`)
    if (!res) return reply(502, { error: 'child_unavailable' })
    return reply(res.status, res.body)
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
async function readBody(request: IncomingMessage, limit = MAX_BODY): Promise<unknown> {
  if (!/^application\/json(\s*;|$)/i.test(request.headers['content-type'] ?? '')) return undefined
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > limit) return undefined
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { LOCKED_SETTINGS, OWNER_SETTINGS } from '../agent/scope.js'
import { siteFile } from '../api/server.js'
import { CARD_ID, holdsReservedKey, moodsVoiceOf, voiceOf } from '../api/studio-card.js'
import { hostAllowed, originAllowed } from '../api/writes.js'
import type { Logger } from '../records/logger.js'
import { type BridgePerson, createBridge } from './clients.js'
import { COMMANDS, type CommandName, type Role } from './commands.js'
import {
  type Group,
  type GroupGatewayConfig,
  groupRevision,
  idKey,
  type Member,
  memberKey,
  memberKeySchema,
  nextMemberCounter,
  validateGroupConfig,
  withoutFormer
} from './config.js'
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
const MAX_MEMBERS_BODY = 16 * 1024
const MAX_CARD_BODY = 64 * 1024

const names = Object.keys(COMMANDS) as [CommandName, ...CommandName[]]
const revision = z.string().regex(/^[0-9a-f]{64}$/)
const handleSchema = z.string().regex(/^[0-9a-f]{32}$/)
const memberRow = z
  .strictObject({
    key: memberKeySchema.optional(),
    handle: handleSchema.optional(),
    role: z.enum(['buyer', 'banker', 'solicitor', 'agent']),
    names: z.array(z.string().trim().min(2).max(80)).min(1),
    address: z.string().trim().min(2).max(40).optional()
  })
  .refine((row) => (row.key !== undefined) !== (row.handle !== undefined), {
    message: 'a row must have a key or a handle, not both'
  })
const membersBody = z.strictObject({
  chat: z.string().min(1),
  expectedRevision: revision,
  members: z.array(memberRow).min(1)
})
const groupBody = z.strictObject({
  chat: z.string().min(1),
  expectedRevision: revision,
  group: handleSchema,
  members: z.array(memberRow).min(1)
})
const pressBody = z.strictObject({ since: z.string().max(40).optional() })
const forgetBody = z.strictObject({ chat: z.string() })
const commandBody = z.strictObject({ chat: z.string(), command: z.enum(names), on: z.boolean() })
const muteBody = z.strictObject({ chat: z.string(), on: z.boolean() })
const optionsBody = z.strictObject({
  key: z.string().min(1).max(100),
  value: z.unknown(),
  expectedRevision: revision
})

const ALLOWED_ROLES: Readonly<Record<Group['scope'], readonly Role[]>> = {
  external: ['buyer', 'banker', 'solicitor', 'agent'],
  internal: ['agent']
}

export interface DashboardOptions {
  config: GroupGatewayConfig
  state: GroupState
  clear: (group: Group) => Promise<void>
  ownerToken: string
  siteDir: string
  logger?: Logger
  strangers?: (groupId: string) => { id: string; ids: string[]; name: string }[]
  applyMembers?: (group: Group, nextConfig: GroupGatewayConfig, nextGroup: Group) => Promise<void>
  switchGroup?: (
    group: Group,
    nextConfig: GroupGatewayConfig,
    nextGroup: Group
  ) => Promise<{ error: 'not_cleared' | 'not_saved' } | undefined>
}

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

const canonicalPersonId = (ids: readonly string[]) =>
  [...ids].sort((a, b) => {
    const aPhone = a.endsWith('@s.whatsapp.net') ? 0 : 1
    const bPhone = b.endsWith('@s.whatsapp.net') ? 0 : 1
    return aPhone - bPhone || a.localeCompare(b)
  })[0] ?? ''

const normName = (name: string) => name.trim().toLowerCase()
const memberNames = (members: readonly Member[]) =>
  members.flatMap((m) => [...m.names, ...(m.address ? [m.address] : [])])

export function createDashboard(options: DashboardOptions): Server {
  const { config, state } = options
  const bridge = createBridge(config.bridge)
  const handleSecret = randomBytes(32)
  const groupHandle = (id: string) => createHmac('sha256', handleSecret).update(`g:${id}`).digest('hex').slice(0, 32)
  const personHandle = (groupId: string, ids: readonly string[]) =>
    createHmac('sha256', handleSecret)
      .update(`p:${groupId}:${canonicalPersonId(ids)}`)
      .digest('hex')
      .slice(0, 32)

  // One config write at a time: concurrent updates or resets must not overwrite each other.
  let configWriting: Promise<unknown> = Promise.resolve()
  const inConfigTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = configWriting.then(work, work)
    configWriting = next
    return next
  }

  const resolveMembers = (
    currentGroup: Group,
    targetGroupId: string,
    targetPeople: readonly BridgePerson[],
    rows: z.infer<typeof memberRow>[]
  ):
    | { status: number; error: string }
    | { members: Member[]; nextMember: number; added: number; removed: number; changed: number } => {
    if (rows.some((row) => !ALLOWED_ROLES[currentGroup.scope].includes(row.role))) {
      return { status: 400, error: 'role_not_allowed' }
    }
    let nextCounter = nextMemberCounter(currentGroup)
    const members: Member[] = []
    const usedKeys = new Set<string>()
    const usedIds = new Set<string>()
    const keptExisting = new Set<string>()
    let added = 0
    let changed = 0

    for (const row of rows) {
      let key: string
      let ids: string[]
      let existing: Member | undefined
      if (row.key !== undefined) {
        const index = currentGroup.members.findIndex((m, i) => memberKey(m, i) === row.key)
        if (index === -1) return { status: 400, error: 'unknown_member' }
        existing = currentGroup.members[index]!
        key = row.key
        const existingKeys = new Set(existing.ids.map(idKey))
        const match = targetPeople.find((p) => !p.bot && p.ids.some((id) => existingKeys.has(idKey(id))))
        ids = [...existing.ids]
        if (match) {
          for (const id of match.ids) if (!ids.includes(id)) ids.push(id)
        }
        keptExisting.add(key)
      } else {
        const person = targetPeople.find((p) => personHandle(targetGroupId, p.ids) === row.handle)
        if (!person) return { status: 400, error: 'unknown_person' }
        if (person.bot) return { status: 400, error: 'bot_not_allowed' }
        key = `member-${nextCounter++}`
        ids = [...person.ids]
        added++
      }

      if (usedKeys.has(key)) return { status: 400, error: 'duplicate_member' }
      usedKeys.add(key)
      for (const id of ids) {
        const k = idKey(id)
        if (usedIds.has(k)) return { status: 400, error: 'duplicate_member' }
        usedIds.add(k)
      }

      const nextMember: Member = {
        key,
        role: row.role,
        ids,
        names: row.names,
        ...(row.address !== undefined ? { address: row.address } : {})
      } as Member
      if (
        existing &&
        !isDeepStrictEqual(
          [existing.role, existing.names, existing.address ?? null],
          [nextMember.role, nextMember.names, nextMember.address ?? null]
        )
      ) {
        changed++
      }
      members.push(nextMember)
    }

    const removed = currentGroup.members.filter((m, i) => !keptExisting.has(memberKey(m, i))).length
    return { members, nextMember: nextCounter, added, removed, changed }
  }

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
    if (result.status === 200) {
      const changed = (result.body as { changed?: unknown }).changed === true
      options.logger?.info(patch ? 'gateway.card_save' : 'gateway.card_reset', { changed })
    }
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
      const result = await bridge.link(action)
      if (action) options.logger?.info(`gateway.phone_${action}`, { state: result.state })
      return json(response, 200, result)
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
      if (route === 'groups') {
        if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
        return reply(200, { groups: groups() })
      }
      if (route === 'services') {
        if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
        return reply(200, { services: await services() })
      }
      if (route === 'found') {
        if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
        try {
          const found = await bridge.groups()
          if (!Array.isArray(found)) return reply(200, found)
          return reply(200, {
            groups: found.map((g) => ({
              handle: groupHandle(g.id),
              name: g.name,
              people: g.people.length,
              scope: config.groups.find((item) => item.id === g.id)?.scope ?? null
            }))
          })
        } catch {
          return reply(502, { error: 'bridge_unavailable' })
        }
      }
      if (route === 'roster') {
        if (request.method !== 'GET') return reply(405, { error: 'method_not_allowed' })
        const keys = [...url.searchParams.keys()]
        if (
          keys.some((key) => key !== 'chat' && key !== 'group') ||
          url.searchParams.getAll('chat').length !== 1 ||
          url.searchParams.getAll('group').length > 1
        ) {
          return reply(400, { error: 'invalid_body' })
        }
        const chatName = url.searchParams.get('chat')!
        const requestedHandle = url.searchParams.get('group')
        if (requestedHandle !== null && !handleSchema.safeParse(requestedHandle).success) {
          return reply(400, { error: 'invalid_body' })
        }
        const currentGroup = config.groups.find((item) => item.chat === chatName)
        if (!currentGroup) return reply(400, { error: 'invalid_body' })
        let found: Awaited<ReturnType<typeof bridge.groups>>
        try {
          found = await bridge.groups()
        } catch {
          return reply(502, { error: 'bridge_unavailable' })
        }
        if (!Array.isArray(found)) return reply(200, found)
        const targetGroup =
          requestedHandle !== null
            ? found.find((g) => groupHandle(g.id) === requestedHandle)
            : found.find((g) => g.id === currentGroup.id)
        if (requestedHandle !== null && !targetGroup) return reply(404, { error: 'group_not_found' })
        const knownStrangers = targetGroup ? (options.strangers?.(targetGroup.id) ?? []) : []
        const people = (targetGroup?.people ?? []).map((person) => {
          const personKeys = new Set(person.ids.map(idKey))
          const stranger = knownStrangers.find((entry) => entry.ids.some((id) => personKeys.has(idKey(id))))
          const memberIndex = person.bot
            ? -1
            : currentGroup.members.findIndex((m) => m.ids.some((id) => personKeys.has(idKey(id))))
          return {
            handle: personHandle(targetGroup!.id, person.ids),
            lastFour: lastFour(canonicalPersonId(person.ids)),
            name: stranger?.name ?? null,
            bot: person.bot,
            memberKey: memberIndex === -1 ? null : memberKey(currentGroup.members[memberIndex]!, memberIndex)
          }
        })
        const nonBot = (targetGroup?.people ?? []).filter((person) => !person.bot)
        const presentKeys = new Set(nonBot.flatMap((person) => person.ids.map(idKey)))
        const members = currentGroup.members.map((m, i) => ({
          key: memberKey(m, i),
          role: m.role,
          name: m.names[0] ?? null,
          otherNames: m.names.slice(1),
          address: m.address ?? null,
          present: m.ids.some((id) => presentKeys.has(idKey(id)))
        }))
        const hasBot = (targetGroup?.people ?? []).some((person) => person.bot)
        const everyPersonIsMember = nonBot.every((person) =>
          currentGroup.members.some((m) => m.ids.some((id) => person.ids.some((pid) => idKey(id) === idKey(pid))))
        )
        const everyMemberIsPresent = members.every((m) => m.present)
        return reply(200, {
          revision: groupRevision(currentGroup),
          group: {
            handle: groupHandle(targetGroup?.id ?? currentGroup.id),
            name: targetGroup?.name ?? null
          },
          people,
          members,
          exact: Boolean(targetGroup) && hasBot && everyPersonIsMember && everyMemberIsPresent
        })
      }
      if (route === 'members' || route === 'group') {
        if (request.method !== 'PUT') return reply(405, { error: 'method_not_allowed' })
        const raw = await readBody(request, MAX_MEMBERS_BODY)
        if (holdsReservedKey(raw)) return reply(400, { error: 'invalid_body' })
        const schema = route === 'members' ? membersBody : groupBody
        const parsed = schema.safeParse(raw)
        if (!parsed.success) return reply(400, { error: 'invalid_body' })
        const currentGroup = config.groups.find((item) => item.chat === parsed.data.chat)
        if (!currentGroup) return reply(400, { error: 'invalid_body' })
        return inConfigTurn(async () => {
          if (groupRevision(currentGroup) !== parsed.data.expectedRevision) {
            return reply(409, { error: 'stale_revision' })
          }
          let found: Awaited<ReturnType<typeof bridge.groups>>
          try {
            found = await bridge.groups()
          } catch {
            return reply(502, { error: 'bridge_unavailable' })
          }
          if (!Array.isArray(found)) return reply(200, found)

          if (route === 'members') {
            const bridgeGroup = found.find((g) => g.id === currentGroup.id)
            const resolved = resolveMembers(
              currentGroup,
              currentGroup.id,
              bridgeGroup?.people ?? [],
              parsed.data.members
            )
            if ('error' in resolved) return reply(resolved.status, { error: resolved.error })
            const keepNew = new Set(memberNames(resolved.members).map(normName))
            const former = [...(currentGroup.former ?? [])]
            const seenFormer = new Set(former.map(normName))
            for (const name of memberNames(currentGroup.members)) {
              const key = normName(name)
              if (!keepNew.has(key) && !seenFormer.has(key)) {
                seenFormer.add(key)
                former.push(name)
              }
            }
            const nextGroup: Group = {
              ...currentGroup,
              members: resolved.members as Group['members'],
              nextMember: resolved.nextMember,
              ...(former.length ? { former } : {})
            } as Group
            if (!former.length) delete nextGroup.former
            const nextGroups = config.groups.map((item) =>
              item.chat === currentGroup.chat ? nextGroup : item
            ) as GroupGatewayConfig['groups']
            let nextConfig: GroupGatewayConfig
            try {
              nextConfig = validateGroupConfig({ ...config, groups: nextGroups })
            } catch {
              return reply(400, { error: 'invalid_body' })
            }
            try {
              if (!options.applyMembers) throw new Error('missing applyMembers')
              await options.applyMembers(currentGroup, nextConfig, nextGroup)
            } catch {
              options.logger?.error('gateway.members_failed', { chat: currentGroup.chat, error: 'not_saved' })
              return reply(502, { error: 'not_saved' })
            }
            options.logger?.info('gateway.members', {
              chat: currentGroup.chat,
              added: resolved.added,
              removed: resolved.removed,
              changed: resolved.changed
            })
            return reply(200, {
              revision: groupRevision(currentGroup),
              added: resolved.added,
              removed: resolved.removed,
              changed: resolved.changed
            })
          }

          const targetHandle = (parsed.data as z.infer<typeof groupBody>).group
          const targetGroup = found.find((g) => groupHandle(g.id) === targetHandle)
          if (!targetGroup) return reply(404, { error: 'group_not_found' })
          if (config.groups.some((item) => item.chat !== currentGroup.chat && item.id === targetGroup.id)) {
            return reply(409, { error: 'group_in_use' })
          }
          const resolved = resolveMembers(currentGroup, targetGroup.id, targetGroup.people, parsed.data.members)
          if ('error' in resolved) return reply(resolved.status, { error: resolved.error })
          const nextGroup: Group = {
            ...withoutFormer(currentGroup),
            id: targetGroup.id,
            members: resolved.members as Group['members'],
            nextMember: resolved.nextMember
          } as Group
          const nextGroups = config.groups.map((item) =>
            item.chat === currentGroup.chat ? nextGroup : item
          ) as GroupGatewayConfig['groups']
          let nextConfig: GroupGatewayConfig
          try {
            nextConfig = validateGroupConfig({ ...config, groups: nextGroups })
          } catch {
            return reply(400, { error: 'invalid_body' })
          }
          if (!options.switchGroup) {
            options.logger?.error('gateway.group_failed', { chat: currentGroup.chat, error: 'not_saved' })
            return reply(502, { error: 'not_saved' })
          }
          const failure = await options.switchGroup(currentGroup, nextConfig, nextGroup)
          if (failure) {
            options.logger?.error('gateway.group_failed', { chat: currentGroup.chat, error: failure.error })
            return reply(502, { error: failure.error })
          }
          options.logger?.info('gateway.group', {
            chat: currentGroup.chat,
            added: resolved.added,
            removed: resolved.removed,
            changed: resolved.changed
          })
          return reply(200, {
            revision: groupRevision(currentGroup),
            added: resolved.added,
            removed: resolved.removed,
            changed: resolved.changed
          })
        })
      }
      if (request.method !== 'POST' || (route !== 'forget' && route !== 'command' && route !== 'mute'))
        return reply(404, { error: 'not_found' })
      const body = await readBody(request)
      if (route === 'forget') {
        const parsed = forgetBody.safeParse(body)
        const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
        if (!group) return reply(400, { error: 'invalid_body' })
        try {
          await inConfigTurn(() => options.clear(group))
          options.logger?.info('gateway.forget', { chat: group.chat })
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
        options.logger?.info('gateway.mute', { chat: group.chat, on: parsed.data.on })
        return reply(200, { muted: state.muted(group.id) })
      }
      const parsed = commandBody.safeParse(body)
      const group = parsed.success && config.groups.find((item) => item.chat === parsed.data.chat)
      if (!group) return reply(400, { error: 'invalid_body' })
      state.setEnabled(group.id, parsed.data.command, parsed.data.on)
      options.logger?.info('gateway.command', { chat: group.chat, command: parsed.data.command, on: parsed.data.on })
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
      options.logger?.info('gateway.options', { chat: group.chat, key })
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

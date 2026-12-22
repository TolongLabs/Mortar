import { createHash } from 'node:crypto'
import { chmodSync, linkSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse, stringify } from 'yaml'
import { z } from 'zod'

// The gateway's own config (docs/trd/agent.md#gateway). It holds real WhatsApp ids, so git ignores it.

export const waId = z.string().regex(/^\d{5,20}@(s\.whatsapp\.net|lid)$/, 'copy the id from --list')
export const memberKeySchema = z.string().regex(/^[a-z]+-\d+$/, 'must be letters, a dash and digits')
const nameField = z.string().trim().min(2).max(80)
const loopbackPattern = /^http:\/\/127\.0\.0\.1:(\d+)\/?$/
const servicePattern = /^http:\/\/(external|internal):(\d+)\/?$/
const validPort = (value: string) => {
  const port = Number(value)
  return port >= 1 && port <= 65535
}
const loopback = z.url().refine((url) => {
  const match = loopbackPattern.exec(url)
  return match !== null && validPort(match[1]!)
}, 'must be http on 127.0.0.1')
const childUrl = z.url().refine((url) => {
  const loop = loopbackPattern.exec(url)
  if (loop) return validPort(loop[1]!)
  const service = servicePattern.exec(url)
  return service !== null && validPort(service[2]!)
}, 'must be http on 127.0.0.1 or the scope service host')
const chatName = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/)

const DEFAULT_MEDIA_DIRS = ['/media/.hermes/document_cache', '/media/.hermes/image_cache', '/media/.hermes/audio_cache']

const member = <T extends z.ZodType>(role: T) =>
  z.strictObject({
    /** Fixed sender id sent to the child. Defaults to `<role>-<position>` when loaded. */
    key: memberKeySchema.optional(),
    role,
    /** Every id WhatsApp uses for this person: the phone id, the @lid id, or both. */
    ids: z.array(waId).min(1),
    /** Names people use for this person in the group, so they are always hidden from the model. */
    names: z.array(nameField).default([]),
    /** What the bot calls this person in this group, such as "Aina" or "Mr Tan". The model sees a token for it. */
    address: z.string().trim().min(2).max(40).optional()
  })

const groupBase = {
  id: z.string().regex(/^[\d-]{5,40}@g\.us$/, 'copy the id from --list'),
  /** The child's AGENT_CHAT and its address. */
  chat: chatName,
  child: childUrl,
  /** The child's owner API, for the dashboard. */
  childApi: childUrl,
  /** Names of removed or renamed members, kept masked until memory is cleared. */
  former: z.array(nameField).optional(),
  /** Next number for a new member's `member-<n>` key, so keys are never reused. */
  nextMember: z.number().int().min(1).optional()
}

const setupBase = {
  chat: chatName,
  child: childUrl,
  childApi: childUrl
}

const setupEntry = z.discriminatedUnion('scope', [
  z.strictObject({
    ...setupBase,
    scope: z.literal('external'),
    bookingId: z.string().regex(/^BK-\d{4,}$/)
  }),
  z.strictObject({
    ...setupBase,
    scope: z.literal('internal'),
    profileId: z.string().min(1)
  })
])

const schema = z
  .strictObject({
    bridge: loopback,
    mortar: z.url().refine((url) => /^https:\/\/|^http:\/\/127\.0\.0\.1[:/]/.test(url), 'must be https'),
    /** Where the bridge saves files. The gateway reads and deletes files here and nowhere else. */
    mediaDirs: z.array(z.string().startsWith('/')).min(1),
    stateFile: z.string().startsWith('/'),
    groups: z.array(
      z.discriminatedUnion('scope', [
        z.strictObject({
          ...groupBase,
          scope: z.literal('external'),
          bookingId: z.string().regex(/^BK-\d{4,}$/),
          members: z.array(member(z.enum(['buyer', 'banker', 'solicitor', 'agent']))).min(1)
        }),
        z.strictObject({
          ...groupBase,
          scope: z.literal('internal'),
          profileId: z.string().min(1),
          members: z.array(member(z.literal('agent'))).min(1)
        })
      ])
    ),
    setup: z.array(setupEntry).optional()
  })
  .superRefine((config, ctx) => {
    const setup = config.setup ?? []
    if (config.groups.length === 0 && setup.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['groups'], message: 'groups must not be empty without setup' })
    }
    const unique = (values: string[], message: string) => {
      if (new Set(values).size !== values.length) ctx.addIssue({ code: 'custom', message })
    }
    const allEntries = [...config.groups, ...setup]
    unique(
      config.groups.map((g) => g.id),
      'two groups share an id'
    )
    unique(
      allEntries.map((entry) => entry.chat),
      'two entries share a chat'
    )
    unique(
      allEntries.map((entry) => entry.child),
      'two groups share a child'
    )
    for (const [listName, list] of [
      ['groups', config.groups],
      ['setup', setup]
    ] as const) {
      for (const [index, entry] of list.entries()) {
        for (const field of ['child', 'childApi'] as const) {
          const match = servicePattern.exec(entry[field])
          if (match && (match[1] !== entry.chat || match[1] !== entry.scope)) {
            ctx.addIssue({
              code: 'custom',
              path: [listName, index, field],
              message: 'service host must match its own scope and chat'
            })
          }
        }
      }
    }
    for (const g of config.groups) {
      unique(
        g.members.flatMap((m) => m.ids.map(idKey)),
        'two members share an id'
      )
      unique(
        g.members.map((m, i) => m.key ?? `${m.role}-${i + 1}`),
        'two members share a key'
      )
    }
  })

export type GroupGatewayConfig = z.infer<typeof schema>
export type Group = GroupGatewayConfig['groups'][number]
export type SetupEntry = NonNullable<GroupGatewayConfig['setup']>[number]
export type Member = Group['members'][number]

/** The number in a WhatsApp id. The bridge writes a device id as `<number>@<device>@<server>`, so ids never match whole. */
export function idKey(id: string): string {
  return id.split(/[@:]/)[0] ?? ''
}

/** A member's fixed sender id, or today's `<role>-<position>` when unset. */
export function memberKey(value: Member, index: number): string {
  return value.key ?? `${value.role}-${index + 1}`
}

/** Next unused counter for `member-<n>` in this group. */
export function nextMemberCounter(value: Pick<Group, 'members' | 'nextMember'>): number {
  let next = value.nextMember ?? 1
  for (const m of value.members) {
    const match = m.key ? /^member-(\d+)$/.exec(m.key) : null
    if (match) next = Math.max(next, Number(match[1]) + 1)
  }
  return next
}

/** A group without its `former` masking list. */
export function withoutFormer<T extends Group>(value: T): T {
  const { former: _former, ...rest } = value
  return rest as T
}

/** Revision hash of a scope's stored group or pending setup entry. */
export function groupRevision(value: Group | SetupEntry): string {
  const about = value.scope === 'external' ? { bookingId: value.bookingId } : { profileId: value.profileId }
  const payload =
    'members' in value
      ? {
          id: value.id,
          scope: value.scope,
          ...about,
          chat: value.chat,
          child: value.child,
          childApi: value.childApi,
          members: value.members.map((m, i) => ({
            key: memberKey(m, i),
            role: m.role,
            ids: m.ids,
            names: m.names,
            ...(m.address !== undefined ? { address: m.address } : {})
          })),
          ...(value.former?.length ? { former: value.former } : {}),
          ...(value.nextMember !== undefined ? { nextMember: value.nextMember } : {})
        }
      : {
          setup: true,
          scope: value.scope,
          ...about,
          chat: value.chat,
          child: value.child,
          childApi: value.childApi
        }
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

function assignKeys(config: GroupGatewayConfig): GroupGatewayConfig {
  const out: GroupGatewayConfig = {
    ...config,
    groups: config.groups.map((g) => ({
      ...g,
      members: g.members.map((m, i) => (m.key ? m : { ...m, key: `${m.role}-${i + 1}` }))
    })) as GroupGatewayConfig['groups']
  }
  if (!out.setup?.length) delete out.setup
  return out
}

/** Validates a config object with the config's own schema. Errors name fields, never values. */
export function validateGroupConfig(raw: unknown): GroupGatewayConfig {
  const result = schema.safeParse(raw)
  if (result.success) return assignKeys(result.data)
  const issues = result.error.issues.map((issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`)
  throw new Error(`the gateway config is not valid\n${issues.join('\n')}`)
}

/** Reads the config. An error names the field, never the value, because values are real ids. */
export function loadGroupConfig(file: string): GroupGatewayConfig {
  const text = readFileSync(file, 'utf8')
  let raw: unknown
  try {
    raw = parse(text)
  } catch {
    // The parser's own message quotes the line.
    throw new Error('the gateway config is not valid YAML')
  }
  return validateGroupConfig(raw)
}

function buildFirstConfig(file: string, env: NodeJS.ProcessEnv): GroupGatewayConfig {
  const mortarUrl = env['MORTAR_URL']?.trim()
  const bookingId = env['AGENT_BOOKING']?.trim()
  const profileId = env['AGENT_PROFILE']?.trim()
  if (!mortarUrl) throw new Error('the gateway config does not exist and MORTAR_URL is not set')
  if (!bookingId) throw new Error('the gateway config does not exist and AGENT_BOOKING is not set')
  if (!profileId) throw new Error('the gateway config does not exist and AGENT_PROFILE is not set')
  let parsed: URL
  try {
    parsed = new URL(mortarUrl)
  } catch {
    throw new Error('MORTAR_URL must be an https origin without a path')
  }
  if (
    !(parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1')) ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    throw new Error('MORTAR_URL must be an https origin without a path')
  }
  return validateGroupConfig({
    bridge: 'http://127.0.0.1:3010',
    mortar: `${parsed.origin}/api/intake/whatsapp`,
    mediaDirs: DEFAULT_MEDIA_DIRS,
    stateFile: join(dirname(file), 'state.json'),
    groups: [],
    setup: [
      {
        scope: 'external',
        bookingId,
        chat: 'external',
        child: 'http://external:9881',
        childApi: 'http://external:9890'
      },
      {
        scope: 'internal',
        profileId,
        chat: 'internal',
        child: 'http://internal:9881',
        childApi: 'http://internal:9890'
      }
    ]
  })
}

/**
 * Loads the config, or creates the first one when the file does not exist and setup env vars are set.
 * An existing file is never overwritten, and its setup env vars are ignored.
 */
export function ensureGroupConfig(file: string, env: NodeJS.ProcessEnv): GroupGatewayConfig {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      const initial = buildFirstConfig(file, env)
      // Linked, not renamed: when two gateways start at once, the second must not replace what the first one wrote.
      const own = `${file}.${process.pid}`
      writeGroupConfig(own, initial)
      try {
        linkSync(own, file)
      } catch (taken) {
        if ((taken as NodeJS.ErrnoException).code !== 'EEXIST') throw taken
      } finally {
        unlinkSync(own)
      }
      return loadGroupConfig(file)
    }
    throw new Error('the gateway config cannot be read')
  }
  let raw: unknown
  try {
    raw = parse(text)
  } catch {
    throw new Error('the gateway config is not valid YAML')
  }
  return validateGroupConfig(raw)
}

/** Writes the config atomically beside itself with owner-only permissions. */
export function writeGroupConfig(file: string, nextConfig: GroupGatewayConfig): void {
  const validated = validateGroupConfig(nextConfig)
  const next = `${file}.next`
  writeFileSync(next, stringify(validated), { mode: 0o600 })
  chmodSync(next, 0o600)
  renameSync(next, file)
}

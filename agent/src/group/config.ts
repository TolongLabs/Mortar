import { createHash } from 'node:crypto'
import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { parse, stringify } from 'yaml'
import { z } from 'zod'

// The gateway's own config (docs/trd/agent.md#gateway). It holds real WhatsApp ids, so git ignores it.

export const waId = z.string().regex(/^\d{5,20}@(s\.whatsapp\.net|lid)$/, 'copy the id from --list')
export const memberKeySchema = z.string().regex(/^[a-z]+-\d+$/, 'must be letters, a dash and digits')
const nameField = z.string().trim().min(2).max(80)
const loopback = z.url().regex(/^http:\/\/127\.0\.0\.1:\d+\/?$/, 'must be http on 127.0.0.1')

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

const group = {
  id: z.string().regex(/^[\d-]{5,40}@g\.us$/, 'copy the id from --list'),
  /** The child's AGENT_CHAT and its loopback address. */
  chat: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  child: loopback,
  /** The child's owner API, for the dashboard. */
  childApi: loopback,
  /** Names of removed or renamed members, kept masked until memory is cleared. */
  former: z.array(nameField).optional(),
  /** Next number for a new member's `member-<n>` key, so keys are never reused. */
  nextMember: z.number().int().min(1).optional()
}

const schema = z
  .strictObject({
    bridge: loopback,
    mortar: z.url().refine((url) => /^https:\/\/|^http:\/\/127\.0\.0\.1[:/]/.test(url), 'must be https'),
    /** Where the bridge saves files. The gateway reads and deletes files here and nowhere else. */
    mediaDirs: z.array(z.string().startsWith('/')).min(1),
    stateFile: z.string().startsWith('/'),
    groups: z
      .array(
        z.discriminatedUnion('scope', [
          z.strictObject({
            ...group,
            scope: z.literal('external'),
            bookingId: z.string().regex(/^BK-\d{4,}$/),
            members: z.array(member(z.enum(['buyer', 'banker', 'solicitor', 'agent']))).min(1)
          }),
          z.strictObject({
            ...group,
            scope: z.literal('internal'),
            profileId: z.string().min(1),
            members: z.array(member(z.literal('agent'))).min(1)
          })
        ])
      )
      .min(1)
  })
  .superRefine((config, ctx) => {
    const unique = (values: string[], message: string) => {
      if (new Set(values).size !== values.length) ctx.addIssue({ code: 'custom', message })
    }
    unique(
      config.groups.map((g) => g.id),
      'two groups share an id'
    )
    unique(
      config.groups.map((g) => g.child),
      'two groups share a child'
    )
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
export function nextMemberCounter(value: Group): number {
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

/** Revision hash of a scope's stored group. */
export function groupRevision(value: Group): string {
  const about = value.scope === 'external' ? { bookingId: value.bookingId } : { profileId: value.profileId }
  const members = value.members.map((m, i) => ({
    key: memberKey(m, i),
    role: m.role,
    ids: m.ids,
    names: m.names,
    ...(m.address !== undefined ? { address: m.address } : {})
  }))
  const payload = {
    id: value.id,
    scope: value.scope,
    ...about,
    chat: value.chat,
    child: value.child,
    childApi: value.childApi,
    members,
    ...(value.former?.length ? { former: value.former } : {}),
    ...(value.nextMember !== undefined ? { nextMember: value.nextMember } : {})
  }
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

function assignKeys(config: GroupGatewayConfig): GroupGatewayConfig {
  return {
    ...config,
    groups: config.groups.map((g) => ({
      ...g,
      members: g.members.map((m, i) => (m.key ? m : { ...m, key: `${m.role}-${i + 1}` }))
    })) as GroupGatewayConfig['groups']
  }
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

/** Writes the config atomically beside itself with owner-only permissions. */
export function writeGroupConfig(file: string, nextConfig: GroupGatewayConfig): void {
  const validated = validateGroupConfig(nextConfig)
  const next = `${file}.next`
  writeFileSync(next, stringify(validated), { mode: 0o600 })
  chmodSync(next, 0o600)
  renameSync(next, file)
}

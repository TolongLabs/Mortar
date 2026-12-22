import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { z } from 'zod'

// The gateway's own config (docs/trd/agent.md#gateway). It holds real WhatsApp ids, so git ignores it.

const waId = z.string().regex(/^\d{5,20}@(s\.whatsapp\.net|lid)$/, 'copy the id from --list')
const loopback = z.url().regex(/^http:\/\/127\.0\.0\.1:\d+\/?$/, 'must be http on 127.0.0.1')

const member = <T extends z.ZodType>(role: T) =>
  z.strictObject({
    role,
    /** Every id WhatsApp uses for this person: the phone id, the @lid id, or both. */
    ids: z.array(waId).min(1),
    /** Names people use for this person in the group, so they are always hidden from the model. */
    names: z.array(z.string().trim().min(2).max(80)).default([]),
    /** What the bot calls this person in this group, such as "Aina" or "Mr Tan". The model sees a token for it. */
    address: z.string().trim().min(2).max(40).optional()
  })

const group = {
  id: z.string().regex(/^[\d-]{5,40}@g\.us$/, 'copy the id from --list'),
  /** The child's AGENT_CHAT and its loopback address. */
  chat: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  child: loopback,
  /** The child's owner API, for the dashboard. */
  childApi: loopback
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
    }
  })

export type GroupGatewayConfig = z.infer<typeof schema>
export type Group = GroupGatewayConfig['groups'][number]
export type Member = Group['members'][number]

/** The number in a WhatsApp id. The bridge writes a device id as `<number>@<device>@<server>`, so ids never match whole. */
export function idKey(id: string): string {
  return id.split(/[@:]/)[0] ?? ''
}

/** Reads the config. An error names the field, never the value, because values are real ids. */
export function loadGroupConfig(file: string): GroupGatewayConfig {
  const result = schema.safeParse(parse(readFileSync(file, 'utf8')))
  if (result.success) return result.data
  const issues = result.error.issues.map((issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`)
  throw new Error(`the gateway config is not valid\n${issues.join('\n')}`)
}

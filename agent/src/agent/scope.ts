import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { type Config, configSchema } from '../config/schema.js'
import { ensureChat, setChatStatus } from '../settings/chats.js'
import { SETTING_KEYS, type SettingDefinition } from '../settings/keys.js'
import { setSetting } from '../settings/settings.js'
import type { Storage } from '../storage/database.js'
import type { McpServerConfig } from '../tools/mcp-client.js'

// One child serves one scope and one chat (docs/trd/agent.md). What a scope may do is fixed here, in code: neither
// config.yml nor the dashboard can widen it.

export type AgentScope = 'external' | 'internal'

/** The Mortar tools each scope may call. Mortar's key enforces the same list on its side. */
export const SCOPE_TOOLS: Record<AgentScope, readonly string[]> = {
  external: ['get_papers'],
  internal: ['find_bookings', 'get_case', 'get_my_queue']
}

/** Settings the owner may change for a child's one chat. */
export const OWNER_SETTINGS: Record<string, SettingDefinition> = {
  replyLength: { ...SETTING_KEYS['replyLength']!, default: 'auto' },
  effort: { ...SETTING_KEYS['effort']!, default: 'auto' },
  'features.memory': SETTING_KEYS['features.memory']!,
  'features.context': { ...SETTING_KEYS['features.context']!, default: true },
  'context.maxMessages': SETTING_KEYS['context.maxMessages']!,
  language: SETTING_KEYS['language']!,
  'tools.maxPerMessage': { schema: z.number().int().min(1).max(3), default: 3 }
}

/** Settings fixed in code, written again at every start. */
export const LOCKED_SETTINGS: Record<string, unknown> = {
  character: 'mortar',
  'mcp.mortar': true,
  expressions: false,
  freeResponse: false,
  'features.proactive': false,
  'features.reminders': false,
  'features.search': false,
  'features.social': false,
  'features.identify': false,
  'features.photos': false,
  'features.media': false,
  'features.research': false,
  'features.reports': false,
  'features.feedback': false,
  'features.toolFooter': false,
  'features.owner': false,
  'features.autofetch': false,
  'features.lessons': false,
  reactions: false
}

/** The two children share one config.yml. Compose names each child's scope, group and Mortar address. */
export function withAgentEnv(config: Config, env: NodeJS.ProcessEnv): Config {
  if (env['AGENT_SCOPE'] === undefined) return config
  const agent = configSchema.shape.agent.parse({
    scope: env['AGENT_SCOPE'],
    chat: env['AGENT_CHAT'],
    mortarUrl: env['MORTAR_MCP_URL'],
    booking: env['AGENT_BOOKING']
  })
  return { ...config, agent }
}

export function scopeOf(config: Config): AgentScope | undefined {
  return config.agent.scope === 'off' ? undefined : config.agent.scope
}

/** The only tool server a child talks to. Its key is the child's own scoped key. */
export function mortarServer(config: Config, scope: AgentScope): McpServerConfig {
  return {
    id: 'mortar',
    transport: 'http',
    url: config.agent.mortarUrl,
    keyEnv: 'MORTAR_KEY',
    tools: [...SCOPE_TOOLS[scope]],
    chats: ['*'],
    timeoutMs: 8_000
  }
}

/**
 * Mortar masks its answers with tokens such as [NAME_1], numbered afresh on each call. The gateway's own map uses the
 * same words for other people, so a Mortar token must never reach a reply: it would come back as the wrong name.
 */
export function hideMortarTokens(text: string): string {
  return text.replace(/\[([A-Z]+)(?:_[A-Z]+)*_\d+\]/g, (_token, kind: string) => `(${kind.toLowerCase()} hidden)`)
}

/** The member's own words in a gateway turn, without the lines the gateway writes above them. */
export function memberWords(text: string): string {
  return text.replace(/^From: the \w+\n(?:Address them as: \[NAME_\d+\]\n)?(?:Booking: BK-\d+\n)?Message: /, '')
}

export function scopeRules(scope: AgentScope): string {
  return [readFileSync('prompts/mortar.md', 'utf8'), readFileSync(`prompts/mortar-${scope}.md`, 'utf8')]
    .map((text) => text.trim())
    .join('\n\n')
}

/** Creates and switches on the child's one chat. Every other chat stays pending, so it is never answered. */
export function prepareScopeChat(storage: Storage, config: Config): string {
  const chat = ensureChat(storage, { waId: config.agent.chat, type: 'group' })
  setChatStatus(storage, { chatId: chat.chatId, status: 'active', actor: 'scope' })
  for (const [key, value] of Object.entries(LOCKED_SETTINGS)) {
    setSetting(storage, { level: 'chat', scope: chat.chatId, key, value, actor: 'scope' })
  }
  const existing = storage.read(
    (db) =>
      new Set(
        db.prepare("SELECT key FROM setting WHERE level = 'chat' AND scope = ?").pluck().all(chat.chatId) as string[]
      )
  )
  for (const [key, def] of Object.entries(OWNER_SETTINGS)) {
    if (existing.has(key) || def.default === undefined) continue
    setSetting(storage, { level: 'chat', scope: chat.chatId, key, value: def.default, actor: 'scope' })
  }
  return chat.chatId
}

const KEEP = new Set(['chat', 'setting', 'setting_change'])

/** Removes everything a chat left behind: messages, notes, turns and call records. The chat and its settings stay. */
export function clearChat(storage: Storage, chatId: string): void {
  storage.tx((db) => {
    db.pragma('defer_foreign_keys = ON')
    const tables = db
      .prepare("SELECT name FROM pragma_table_list WHERE schema = 'main' AND type IN ('table', 'virtual')")
      .pluck()
      .all() as string[]
    const columns = (table: string) =>
      new Set(db.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(table) as string[])
    const own = tables.filter((table) => !KEEP.has(table)).map((table) => ({ table, has: columns(table) }))
    // Rows that name only a turn go first, while the turn still says whose they are.
    for (const { table, has } of own) {
      if (has.has('turn_id') && !has.has('chat_id')) {
        db.prepare(`DELETE FROM "${table}" WHERE turn_id IN (SELECT turn_id FROM turn WHERE chat_id = ?)`).run(chatId)
      }
    }
    for (const { table, has } of own) {
      if (has.has('chat_id')) db.prepare(`DELETE FROM "${table}" WHERE chat_id = ?`).run(chatId)
    }
  })
}

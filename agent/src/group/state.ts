import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import type { CommandName } from './commands.js'
import { type KnownValue, maskForAi } from './mask.js'

// What the gateway remembers between starts: each chat's token map, mute and command switches. The token map must
// outlive a restart, because the child still remembers the tokens: a fresh map would give [NAME_1] to someone else.

const chatState = z.strictObject({
  /** `[NAME_1]` to the real value. */
  tokens: z.record(z.string(), z.string()),
  muted: z.boolean(),
  off: z.array(z.enum(['help', 'forget', 'mute', 'unmute']))
})
const fileSchema = z.strictObject({ chats: z.record(z.string(), chatState) })
type ChatState = z.infer<typeof chatState>

const TOKEN = /\[([A-Z]+)_\d+\]/g
/** What may leave as it was written when Mortar, not a model, receives the text. */
const PLAIN_FOR_MORTAR = new Set(['NAME', 'ADDR', 'AMOUNT'])

export type GroupState = ReturnType<typeof createGroupState>

/** An error names the file only: a parser's own message quotes the text, which holds real ids and names. */
function readState(file: string): z.infer<typeof fileSchema> {
  if (!existsSync(file)) return { chats: {} }
  const text = readFileSync(file, 'utf8')
  try {
    return fileSchema.parse(JSON.parse(text))
  } catch {
    throw new Error('the state file is not valid')
  }
}

export function createGroupState(file: string) {
  const data = readState(file)
  const save = () => {
    const next = `${file}.next`
    writeFileSync(next, JSON.stringify(data), { mode: 0o600 })
    chmodSync(next, 0o600)
    renameSync(next, file)
  }
  const chat = (id: string): ChatState => (data.chats[id] ??= { tokens: {}, muted: false, off: [] })

  const key = (value: string) =>
    value
      .toUpperCase()
      .replace(/[^\p{L}\p{N}@]+/gu, ' ')
      .trim()
  const tokenFor = (id: string, kind: string, value: string): string => {
    const { tokens } = chat(id)
    const known = Object.entries(tokens).find(
      ([token, real]) => token.startsWith(`[${kind}_`) && key(real) === key(value)
    )
    if (known) return known[0]
    const count = Object.keys(tokens).filter((token) => token.startsWith(`[${kind}_`)).length
    const token = `[${kind}_${count + 1}]`
    tokens[token] = value
    return token
  }

  /** Mortar's masking with this chat's tokens. `keep` names the kinds written back as they were. */
  const hide = (id: string, text: string, names: readonly string[], keep: ReadonlySet<string>): string => {
    // A member can type "[NAME_1]". It must not stand for someone.
    const typed = text.replace(/\[([A-Za-z]+_\d+)\]/g, '($1)')
    const known: KnownValue[] = names.map((value) => ({ kind: 'name', value }))
    const { masked, placeholders } = maskForAi(typed, known)
    const out = masked.replace(TOKEN, (token, kind: string) => {
      const value = placeholders[token]
      if (value === undefined) return '(hidden)'
      return keep.has(kind) ? value : tokenFor(id, kind, value)
    })
    save()
    return out
  }

  return {
    /** Text for a child: every personal value is a token. */
    forModel: (id: string, text: string, names: readonly string[]) => hide(id, text, names, new Set()),
    /** Text for Mortar, which knows the buyer: names, addresses and amounts stay. */
    forMortar: (id: string, text: string, names: readonly string[]) => hide(id, text, names, PLAIN_FOR_MORTAR),
    /** The token a child writes where this name goes. */
    nameToken(id: string, name: string): string {
      const token = tokenFor(id, 'NAME', name)
      save()
      return token
    },
    /** Turns this chat's name tokens back into names. Undefined when any other token is left. */
    restoreNames(id: string, text: string): string | undefined {
      const { tokens } = chat(id)
      const out = text.replace(/\[NAME_\d+\]/g, (token) => tokens[token] ?? token)
      return /\[[A-Za-z]+_\w+\]/.test(out) ? undefined : out
    },
    clearTokens(id: string): void {
      chat(id).tokens = {}
      save()
    },
    /** Moves command switches to a new group id with empty tokens, rolling back memory if saving fails. */
    moveChat(fromId: string, toId: string, muted: boolean): void {
      const prev = chat(fromId)
      const prevFrom = data.chats[fromId]
      const prevTo = data.chats[toId]
      data.chats[toId] = { tokens: {}, muted, off: [...prev.off] }
      if (fromId !== toId) delete data.chats[fromId]
      try {
        save()
      } catch (error) {
        if (prevFrom === undefined) delete data.chats[fromId]
        else data.chats[fromId] = prevFrom
        if (prevTo === undefined) delete data.chats[toId]
        else data.chats[toId] = prevTo
        throw error
      }
    },
    muted: (id: string) => chat(id).muted,
    setMuted(id: string, muted: boolean): void {
      chat(id).muted = muted
      save()
    },
    enabled: (id: string, command: CommandName) => !chat(id).off.includes(command),
    setEnabled(id: string, command: CommandName, on: boolean): void {
      const state = chat(id)
      state.off = state.off.filter((name) => name !== command)
      if (!on) state.off.push(command)
      save()
    }
  }
}

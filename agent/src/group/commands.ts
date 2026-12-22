// The WhatsApp group's commands (docs/trd/agent.md#commands). The gateway reads them by code, before any model call,
// and the model can never run one.

export type Role = 'buyer' | 'banker' | 'solicitor' | 'agent'
export type CommandName = 'help' | 'forget' | 'mute' | 'unmute'

interface CommandRule {
  staffOnly: boolean
  help: string
}

export const COMMANDS: Readonly<Record<CommandName, CommandRule>> = {
  help: { staffOnly: false, help: '/help: show what you can use here' },
  forget: { staffOnly: true, help: '/forget: clear what I remember about this chat' },
  mute: { staffOnly: true, help: '/mute: stop my replies in this group' },
  unmute: { staffOnly: true, help: '/unmute: start my replies again' }
}

export const REPLIES = {
  staffOnly: 'Only staff can use this command.',
  forgetAsk:
    "This clears what I remember about this chat: past messages and notes. Mortar's records stay. " +
    'Send /forget confirm within 60 seconds to go ahead.',
  forgetDone: "Cleared this chat's memory. Mortar's records stay.",
  forgetFailed: "I could not clear this chat's memory. Please send /forget again.",
  mute: 'My replies are off in this group. Papers still go to Mortar. Send /unmute to turn them on.',
  unmute: 'My replies are on in this group.'
} as const

const CONFIRM_MS = 60_000

/** A slash word that opens the message, after at most one mention of the bot. Anything else is ordinary text. */
export function readCommand(text: string, botIds: readonly string[]): { word: string; rest: string } | undefined {
  let body = text.trimStart()
  const mention = botIds
    .map((id) => `@${id}`)
    .find((name) => body.startsWith(name) && /^\s/.test(body.slice(name.length)))
  if (mention) body = body.slice(mention.length).trimStart()
  const found = /^\/([a-z]+)(?=$|\s)/i.exec(body)
  return found ? { word: (found[1] as string).toLowerCase(), rest: body.slice(found[0].length).trim() } : undefined
}

export interface CommandInput {
  chat: string
  /** The sender's own id, so only the person who asked can confirm. */
  sender: string
  /** From the gateway's config. Undefined for a sender it does not know. */
  role: Role | undefined
  text: string
}

export interface CommandDeps {
  botIds: readonly string[]
  /** The dashboard's switch for one command in one group. */
  enabled(chat: string, command: CommandName): boolean
  muted(chat: string): boolean
  setMuted(chat: string, muted: boolean): void
  /** Clears the child's memory of the chat and the gateway's token map. Rejects when either is not cleared. */
  clear(chat: string): Promise<void>
  now?: () => number
}

/** `text`: not a command, so the message goes on. Otherwise it stops here, with a reply or with none. */
export type CommandOutcome = { type: 'text' } | { type: 'command'; reply?: string }

export function createGroupCommands(deps: CommandDeps) {
  const now = deps.now ?? Date.now
  const waiting = new Map<string, number>()

  return async (input: CommandInput): Promise<CommandOutcome> => {
    const read = readCommand(input.text, deps.botIds)
    if (!read) return { type: 'text' }
    const silent: CommandOutcome = { type: 'command' }
    if (!input.role || !Object.hasOwn(COMMANDS, read.word)) return silent
    const name = read.word as CommandName
    if (!deps.enabled(input.chat, name)) return silent

    const staff = input.role === 'agent'
    // A muted group hears only from staff commands.
    if (deps.muted(input.chat) && !(staff && COMMANDS[name].staffOnly)) return silent
    if (COMMANDS[name].staffOnly && !staff) return { type: 'command', reply: REPLIES.staffOnly }

    if (name === 'help') {
      const lines = (Object.keys(COMMANDS) as CommandName[])
        .filter((command) => (staff || !COMMANDS[command].staffOnly) && deps.enabled(input.chat, command))
        .map((command) => COMMANDS[command].help)
      return { type: 'command', reply: lines.join('\n') }
    }
    if (name === 'mute' || name === 'unmute') {
      deps.setMuted(input.chat, name === 'mute')
      return { type: 'command', reply: REPLIES[name] }
    }

    const key = JSON.stringify([input.chat, input.sender])
    const until = waiting.get(key)
    waiting.delete(key)
    if (read.rest.toLowerCase() !== 'confirm' || until === undefined || now() > until) {
      waiting.set(key, now() + CONFIRM_MS)
      return { type: 'command', reply: REPLIES.forgetAsk }
    }
    try {
      await deps.clear(input.chat)
      return { type: 'command', reply: REPLIES.forgetDone }
    } catch {
      return { type: 'command', reply: REPLIES.forgetFailed }
    }
  }
}

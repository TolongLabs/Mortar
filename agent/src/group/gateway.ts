import { realpathSync } from 'node:fs'
import { readFile, stat, unlink } from 'node:fs/promises'
import { basename, extname, sep } from 'node:path'
import type { Logger } from '../records/logger.js'
import { writeAllowed } from './allowed.js'
import {
  askChild,
  type BridgeMessage,
  clearChild,
  createBridge,
  type IntakeAnswer,
  type IntakeItem,
  sendToMortar,
  type UnknownSender
} from './clients.js'
import { createGroupCommands, readCommand } from './commands.js'
import {
  type Group,
  type GroupGatewayConfig,
  idKey,
  type Member,
  memberKey,
  type SetupEntry,
  withoutFormer,
  writeGroupConfig
} from './config.js'
import type { GroupState } from './state.js'

// The parent of the agent (docs/trd/agent.md#gateway). It holds the WhatsApp side and calls no model.

const MAX_FILE_BYTES = 5 * 1024 * 1024
const MAX_BATCH_BYTES = 14 * 1024 * 1024
const MAX_BATCH_FILES = 6
const MAX_BATCH_ITEMS = 20
const MAX_REPLY_CHARS = 1_500
const STALE_SECONDS = 5 * 60

export interface GatewayOptions {
  config: GroupGatewayConfig
  state: GroupState
  intakeKey: string
  logger: Logger
  /** A child's fixed sentences for a turn that failed. They are never posted: Mortar's sentence is. */
  childLines: ReadonlySet<string>
  /** W10's hook after the model: the reply to post, or undefined to fall back. `facts` is what Mortar just said. */
  checkReply?: (input: { reply: string; group: Group; facts?: IntakeAnswer['facts'] }) => string | undefined
  timing?: Partial<typeof TIMING>
  /** Where the bridge reads its allowed senders. */
  allowedFile?: string
  /** Where the gateway saves updated group configs. */
  configFile?: string
}

export const TIMING = {
  pollMs: 1_000,
  /** The group must be quiet this long before a batch of files goes to Mortar. */
  quietMs: 6_000,
  /** A busy group cannot hold a batch back longer than this. */
  maxWaitMs: 30_000,
  childMs: 20_000,
  retryMs: [2_000, 5_000, 15_000] as readonly number[]
}

interface Entry {
  message: BridgeMessage
  member: Member
  /** The member's fixed key. The list can change while this waits. */
  key: string
  /** The member's own words, without the bridge's placeholder for a bare file and without the mention of the bot. */
  text: string
  mention: boolean
}

/** How many unknown senders are kept for each group, to be offered as members. */
const MAX_STRANGERS = 5

const NO_ANSWER = {
  external: "Sorry, I could not answer that one. I can only help with this booking's papers.",
  internal: 'Sorry, I could not answer that one. Could you ask it another way?'
}

const LABEL = /^(Received today|Received|On file|All \d+ on file|Still needed|Open):/gm

/** WhatsApp's bold on the labels of a paper list. The checks strip every marker a model writes. */
const dress = (text: string): string => text.replace(LABEL, '*$1:*')

const nameKey = (name: string) => name.trim().toLowerCase()

const PAPER_LIST =
  /^(?:Received today|On file|All \d+ on file|Still needed): .*(?:Payslip|EPF Statement|Bank Statement|IC Copy|Employment Letter|Tax Form)/im

/** One booking's paper list gets the way to its files. Code writes the link: a model never may. */
export function withLink(reply: string, question: string, site: string): string {
  const ids = new Set((question.match(/\bBK-\d{4,}\b/gi) ?? []).map((id) => id.toUpperCase()))
  const [id] = ids
  // The list must name a paper, which the checks hold to Mortar's result, and the reply no other booking.
  const others = (reply.match(/\bBK-\d+/gi) ?? []).some((other) => other.toUpperCase() !== id)
  if (ids.size !== 1 || others || !PAPER_LIST.test(reply) || /\b(?:not|cannot|can't|isn't)\b/i.test(reply)) return reply
  return `${reply}\nOpen: ${site}/bookings/${id}`
}

export function createGroupGateway(options: GatewayOptions) {
  const { config, state, logger } = options
  const timing = { ...TIMING, ...options.timing }
  const bridge = createBridge(config.bridge)
  const site = new URL(config.mortar).origin
  const groupById = (id: string) => config.groups.find((group) => group.id === id)
  const oldest = Date.now() / 1000 - STALE_SECONDS
  const seen = new Set<string>()
  const botKeys = new Map<string, Set<string>>()
  const pendingSetup = () => (config.setup?.length ?? 0) > 0
  const mediaRoots = () =>
    config.mediaDirs.flatMap((dir) => {
      try {
        return [realpathSync(dir) + sep]
      } catch {
        return []
      }
    })
  /** Per group, senderId to known ids and display name, newest last. In memory only. */
  const strangers = new Map<string, Map<string, { id: string; ids: string[]; name: string }>>()
  const meet = ({ chatId, senderId, senderName, ids }: UnknownSender) => {
    if (!groupById(chatId)) return
    const known = strangers.get(chatId) ?? new Map<string, { id: string; ids: string[]; name: string }>()
    known.delete(senderId)
    known.set(senderId, { id: senderId, ids: ids ?? [senderId], name: senderName })
    if (known.size > MAX_STRANGERS) known.delete(known.keys().next().value as string)
    strangers.set(chatId, known)
  }
  const allow = () => {
    if (!options.allowedFile) return
    try {
      writeAllowed(options.allowedFile, config.groups)
    } catch {
      // The old bridge does not read it, so the gateway runs on.
      logger.error('group.allowed_not_written')
    }
  }

  /** Saves a group in both files, then in memory. It does not wait for anything, so no other change comes in between. */
  const commit = (group: Group, next: Group): void => {
    if (!options.allowedFile || !options.configFile) throw new Error('nowhere to save')
    const groups = config.groups.map((item) => (item === group ? next : item))
    writeAllowed(options.allowedFile, groups)
    try {
      writeGroupConfig(options.configFile, { ...config, groups })
    } catch (error) {
      writeAllowed(options.allowedFile, config.groups)
      throw error
    }
    // The dashboard and running turns hold this object.
    delete group.former
    Object.assign(group, next)
  }

  /** One thing at a time per group, so a clear never meets a running turn. */
  const queues = new Map<string, Promise<void>>()
  const enqueue = (group: Group, job: () => Promise<void>) => {
    const next = (queues.get(group.id) ?? Promise.resolve()).then(job).catch((error: unknown) => {
      logger.error('group.job_failed', { chat: group.chat, error: error instanceof Error ? error.name : 'unknown' })
    })
    queues.set(group.id, next)
  }

  const memberOf = (group: Group, id: string) =>
    group.members.find((m) => m.ids.some((own) => idKey(own) === idKey(id)))
  const withKey = (group: Group, key: string) => group.members.find((m, i) => memberKey(m, i) === key)
  const namesOf = (group: Group) => [
    ...group.members.flatMap((member) => [...member.names, ...(member.address ? [member.address] : [])]),
    ...(group.former ?? [])
  ]

  const mediaFile = (path: string): string | undefined => {
    try {
      const real = realpathSync(path)
      return mediaRoots().some((root) => real.startsWith(root)) ? real : undefined
    } catch {
      return undefined
    }
  }
  const removeFiles = async (messages: readonly BridgeMessage[]) => {
    for (const path of messages.flatMap((message) => message.mediaUrls)) {
      const file = mediaFile(path)
      if (file) await unlink(file).catch(() => logger.warn('group.file_not_removed'))
    }
  }

  /** Posts only while the group holds exactly the configured members and the bot. */
  const post = async (group: Group, text: string): Promise<void> => {
    const present = new Set((await bridge.participants(group.id)).map(idKey))
    const bot = botKeys.get(group.id) ?? new Set()
    const people = [...present].filter((id) => !bot.has(id))
    const exact =
      people.length < present.size &&
      people.every((id) => memberOf(group, id)) &&
      group.members.every((member) => member.ids.some((id) => present.has(idKey(id))))
    if (!exact) {
      logger.warn('group.members_differ', { chat: group.chat })
      return
    }
    await bridge.send(group.id, dress(text))
    logger.info('group.posted', { chat: group.chat })
  }

  /** The child's words when they pass every check, else undefined. */
  const wordedByChild = async (
    group: Group,
    entry: Entry,
    text: string,
    facts?: IntakeAnswer['facts']
  ): Promise<string | undefined> => {
    const reply = await askChild(
      group.child,
      {
        chat: group.chat,
        sender: entry.key,
        mid: entry.message.messageId.replace(/[^A-Za-z0-9]/g, ''),
        text,
        ...(facts ? { facts } : {})
      },
      timing.childMs
    )
    // A lone digit or mark is not an answer.
    if (!reply || options.childLines.has(reply) || reply.length > MAX_REPLY_CHARS || !/\p{L}{2}/u.test(reply))
      return undefined
    const checked = options.checkReply ? options.checkReply({ reply, group, ...(facts ? { facts } : {}) }) : reply
    return checked === undefined ? undefined : state.restoreNames(group.id, checked)
  }

  const turnText = (group: Group, entry: Entry): string =>
    [
      `From: the ${entry.member.role}`,
      ...(entry.member.address ? [`Address them as: ${state.nameToken(group.id, entry.member.address)}`] : []),
      ...(group.scope === 'external' ? [`Booking: ${group.bookingId}`] : []),
      `Message: ${state.forModel(group.id, entry.text, namesOf(group)) || '(files only)'}`
    ].join('\n')

  /** The sender's file name without the bridge's random prefix, and without a phone number or an IC. */
  const fileName = (group: Group, path: string): string => {
    const extension = extname(path)
    // The bridge writes an underscore for a space, and the masking reads only a space as part of a number or a name.
    const own = basename(path, extension)
      .replace(/^doc_[0-9a-f]{12}_?/, '')
      .replace(/_+/g, ' ')
      .trim()
    const safe = state.forMortar(group.id, own, namesOf(group)).replace(/\[[A-Z]+_\d+\]/g, 'hidden')
    return `${safe || 'file'}${extension}`
  }

  /** One batch of an external group: the buyer's messages and the agent's mentions go through Mortar first. */
  const handleBatch = async (group: Extract<Group, { scope: 'external' }>, entries: Entry[]): Promise<void> => {
    const items: IntakeItem[] = []
    for (const { message, member, text, mention } of entries) {
      const buyer = member.role === 'buyer'
      const path = buyer ? message.mediaUrls.map(mediaFile).find((file) => file !== undefined) : undefined
      const item: IntakeItem = {
        messageId: message.messageId,
        timestamp: message.timestamp,
        role: buyer ? 'buyer' : 'agent',
        ...(mention ? { mention: true as const } : {})
      }
      if (buyer && text) item.text = state.forMortar(group.id, text, namesOf(group))
      if (path) {
        item.file = {
          name: fileName(group, path),
          bytes: new Uint8Array(await readFile(path))
        }
      } else if (buyer && message.hasMedia) logger.warn('group.file_missing', { booking: group.bookingId })
      if (item.file || item.text || item.mention) items.push(item)
    }
    if (items.length === 0) return removeFiles(entries.map((entry) => entry.message))

    const started = Date.now()
    let answer: IntakeAnswer
    try {
      answer = await sendToMortar(
        { url: config.mortar, key: options.intakeKey, retryMs: timing.retryMs },
        group.bookingId,
        items
      )
    } catch (error) {
      logger.error('group.intake_failed', {
        booking: group.bookingId,
        files: items.filter((item) => item.file).length,
        reason: error instanceof Error ? error.message : 'unknown'
      })
      return
    }
    await removeFiles(entries.map((entry) => entry.message))
    logger.info('group.intake', {
      booking: group.bookingId,
      files: items.filter((item) => item.file).length,
      filed: answer.facts.filed.length,
      ms: Date.now() - started
    })
    if (answer.reply === null || state.muted(group.id)) return
    const asked = entries.findLast((entry) => entry.mention) ?? (entries.at(-1) as Entry)
    const sent = items.some((item) => item.file)
    const { filed, alreadyOnFile, held, refused, needed } = answer.facts
    // Only Mortar's sentence says that every paper is in, that staff will check a file, or that a file cannot be opened.
    const sender = entries.findLast((entry) => entry.message.hasMedia)?.member
    const own =
      sent && sender?.address && /^Received:/.test(answer.reply)
        ? `Thanks ${sender.address}.\n${answer.reply}`
        : answer.reply
    // Its list of papers needs no other words.
    if (sent && (needed.length === 0 || held > 0 || refused > 0 || own !== answer.reply)) return post(group, own)
    const worded = await wordedByChild(group, asked, turnText(group, asked), answer.facts)
    // An answer to files that leaves a paper out would mislead the buyer.
    const complete = [...filed, ...alreadyOnFile, ...needed].every((paper) =>
      worded?.toLowerCase().includes(paper.toLowerCase())
    )
    await post(group, worded === undefined || (sent && !complete) ? own : worded)
  }

  /** A mention only the child answers: a banker, a solicitor, or anyone in an internal group. */
  const handleMention = async (group: Group, entry: Entry): Promise<void> => {
    if (state.muted(group.id)) return
    const worded = await wordedByChild(group, entry, turnText(group, entry))
    if (worded) await post(group, group.scope === 'internal' ? withLink(worded, entry.text, site) : worded)
    else {
      logger.warn('group.no_answer', { chat: group.chat })
      // Mortar has no sentence of its own here, and silence reads as a broken bot.
      await post(group, NO_ANSWER[group.scope])
    }
  }

  const waiting = new Map<string, { entries: Entry[]; bytes: number; since: number; last: number }>()
  const dropWaiting = async (id: string) => {
    const batch = waiting.get(id)
    if (!batch) return
    waiting.delete(id)
    await removeFiles(batch.entries.map((entry) => entry.message))
  }
  const flush = (group: Group) => {
    const batch = waiting.get(group.id)
    if (!batch || group.scope !== 'external') return
    waiting.delete(group.id)
    const expectedId = group.id
    enqueue(group, async () => {
      // A change of members or group may have come first. Whoever left is not heard.
      const heard = batch.entries.flatMap((entry) => {
        const member = group.id === expectedId ? withKey(group, entry.key) : undefined
        return member ? [{ ...entry, member }] : []
      })
      const kept = new Set(heard.map((entry) => entry.message))
      await removeFiles(batch.entries.map((entry) => entry.message).filter((message) => !kept.has(message)))
      if (heard.length > 0) await handleBatch(group, heard)
    })
  }

  const clearGroup = async (group: Group): Promise<void> => {
    await clearChild(group.child)
    state.clearTokens(group.id)
    if (group.former?.length) {
      if (options.configFile) {
        const nextGroups = config.groups.map((item) =>
          item.id === group.id ? withoutFormer(item) : item
        ) as GroupGatewayConfig['groups']
        writeGroupConfig(options.configFile, { ...config, groups: nextGroups })
      }
      delete group.former
    }
  }

  const commands = createGroupCommands({
    // The ids are cut from the text before it is read, so no mention is left here.
    botIds: [],
    enabled: state.enabled,
    muted: state.muted,
    setMuted: state.setMuted,
    clear: async (id) => {
      const group = groupById(id)
      if (!group) throw new Error('unknown group')
      await clearGroup(group)
    }
  })

  const receive = async (message: BridgeMessage): Promise<void> => {
    // While any scope has no group yet, answer nothing, file nothing and touch no child.
    if (pendingSetup()) {
      await removeFiles([message])
      return
    }
    const group = message.isGroup ? groupById(message.chatId) : undefined
    const member = group && memberOf(group, message.senderId)
    const from = Math.max(oldest, group ? state.since(group.id) : 0)
    if (!group || !member || !(message.timestamp >= from) || seen.has(message.messageId)) {
      await removeFiles([message])
      return
    }
    seen.add(message.messageId)
    if (seen.size > 5_000) seen.delete(seen.values().next().value as string)

    const bot = new Set(message.botIds.map(idKey))
    botKeys.set(group.id, bot)
    const mention =
      message.mentionedIds.some((id) => bot.has(idKey(id))) ||
      (message.quotedParticipant ? bot.has(idKey(message.quotedParticipant)) : false)
    const placeholder = message.hasMedia && message.body === `[${message.mediaType} received]`
    const text = placeholder
      ? ''
      : message.body
          .replace(/@(\d{5,20})(?!\d)/g, (_all, id: string) => (bot.has(id) ? '' : '@member'))
          .replace(/[^\S\n]+/g, ' ')
          .trim()
    const expectedId = group.id
    const key = memberKey(member, (group.members as Member[]).indexOf(member))
    const entry: Entry = { message, member, key, text, mention }

    const open = waiting.get(group.id)
    if (open) open.last = Date.now()

    if (!message.hasMedia && readCommand(text, [])) {
      enqueue(group, async () => {
        if (group.id !== expectedId) return
        const current = withKey(group, key)
        if (!current) return
        const outcome = await commands({
          chat: group.id,
          sender: idKey(current.ids[0] as string),
          role: current.role,
          text
        })
        if (outcome.type === 'command' && outcome.reply) await post(group, outcome.reply)
      })
      return
    }

    const throughMortar =
      group.scope === 'external' && (member.role === 'buyer' || (member.role === 'agent' && mention))
    if (!throughMortar) {
      await removeFiles([message])
      if (mention && text) {
        enqueue(group, async () => {
          if (group.id !== expectedId) return
          const current = withKey(group, key)
          if (!current) return
          await handleMention(group, { ...entry, member: current })
        })
      }
      return
    }

    // Mortar refuses a whole request over its limits, so a file that is too large never joins a batch.
    const size = await fileSize(message)
    if (size > MAX_FILE_BYTES) {
      logger.warn('group.file_too_large', { chat: group.chat })
      await removeFiles([message])
      return
    }
    // The group or its members may have changed during that read.
    if (group.id !== expectedId || !withKey(group, key)) return removeFiles([message])
    const batch = waiting.get(group.id)
    const files = (list: readonly Entry[]) => list.filter((item) => item.message.hasMedia).length
    if (
      batch &&
      (batch.bytes + size > MAX_BATCH_BYTES ||
        batch.entries.length >= MAX_BATCH_ITEMS ||
        files([...batch.entries, entry]) > MAX_BATCH_FILES)
    ) {
      flush(group)
    }
    const next = waiting.get(group.id) ?? { entries: [], bytes: 0, since: Date.now(), last: 0 }
    next.entries.push(entry)
    next.bytes += size
    next.last = Date.now()
    waiting.set(group.id, next)
    // Only files are worth waiting for: more of them usually follow.
    if (files(next.entries) === 0) flush(group)
  }

  const fileSize = async (message: BridgeMessage): Promise<number> => {
    let total = 0
    for (const path of message.mediaUrls) {
      const file = mediaFile(path)
      if (file) total += (await stat(file)).size
    }
    return total
  }

  const flushDue = () => {
    if (pendingSetup()) {
      for (const id of [...waiting.keys()]) void dropWaiting(id)
      return
    }
    for (const [id, batch] of waiting) {
      const group = groupById(id)
      if (!group) {
        void dropWaiting(id)
        continue
      }
      const now = Date.now()
      if (now - batch.last >= timing.quietMs || now - batch.since >= timing.maxWaitMs) flush(group)
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let polling: Promise<void> = Promise.resolve()
  let bridgeDown = false

  const poll = async (): Promise<void> => {
    try {
      const { messages, strangers: unknown, unread } = await bridge.messages()
      if (bridgeDown) logger.info('group.bridge_back')
      bridgeDown = false
      if (unread > 0) logger.warn('group.unread_messages', { count: unread })
      for (const stranger of unknown) meet(stranger)
      for (const message of messages) {
        // Reading emptied the bridge's queue, so one bad message must not lose the rest.
        await receive(message).catch(() => logger.error('group.receive_failed'))
      }
    } catch {
      if (!bridgeDown) logger.error('group.bridge_down')
      bridgeDown = true
    }
    flushDue()
    if (!stopped) timer = setTimeout(run, timing.pollMs)
  }
  const run = () => {
    polling = poll()
  }

  return {
    start: () => {
      allow()
      run()
    },
    /** Call after the members or the chosen groups change. */
    writeAllowed: allow,
    /** The newest unknown senders of a group. */
    strangers: (groupId: string) => [...(strangers.get(groupId) ?? []).values()],
    /** Clears one group's memory from the dashboard, after whatever is running in that group. */
    clear: (group: Group) =>
      new Promise<void>((resolve, reject) => {
        enqueue(group, () => clearGroup(group).then(resolve, reject))
      }),
    /** The new member list, after whatever waits or runs in that group. Names that go are still hidden from the model. */
    applyMembers: (group: Group, next: Pick<Group, 'members' | 'nextMember'>) => {
      flush(group)
      return new Promise<void>((resolve, reject) => {
        enqueue(group, async () => {
          try {
            const kept = new Set(namesOf({ ...group, ...next, former: group.former } as Group).map(nameKey))
            const gone = namesOf({ ...group, former: undefined } as Group).filter((name) => !kept.has(nameKey(name)))
            const former = [...(group.former ?? []), ...new Set(gone)]
            const { former: _old, ...rest } = group
            commit(group, { ...rest, ...next, ...(former.length > 0 ? { former } : {}) } as Group)
            resolve()
          } catch (error) {
            reject(error as Error)
          }
        })
      })
    },
    /** Another WhatsApp group for this scope. The child forgets first, and the new group starts muted. */
    switchGroup: (group: Group, next: Pick<Group, 'id' | 'members' | 'nextMember'>) =>
      new Promise<{ error: 'not_cleared' | 'not_saved' } | undefined>((resolve) => {
        enqueue(group, async () => {
          const oldId = group.id
          // Every way out answers: a request left open would hold back every later change.
          try {
            const wasMuted = state.muted(oldId)
            state.setMuted(oldId, true)
            try {
              await clearChild(group.child)
            } catch {
              state.setMuted(oldId, wasMuted)
              return resolve({ error: 'not_cleared' })
            }
            await dropWaiting(oldId)
            state.clearTokens(oldId)
            // Before the config names the new group, so that a crash in between cannot start it unmuted.
            state.openMuted(oldId, next.id)
            const { former: _former, ...rest } = group
            try {
              commit(group, { ...rest, ...next } as Group)
            } catch (error) {
              state.drop(next.id)
              throw error
            }
            botKeys.delete(oldId)
            strangers.delete(oldId)
            resolve(undefined)
            state.drop(oldId)
          } catch {
            resolve({ error: 'not_saved' })
          }
        })
      }),
    /** First group for a scope in setup. Its child's memory is cleared first. */
    chooseGroup: async (
      entry: SetupEntry,
      next: Pick<Group, 'id' | 'members' | 'nextMember'>
    ): Promise<{ error: 'not_cleared' | 'not_saved' } | undefined> => {
      try {
        if (!options.allowedFile || !options.configFile) throw new Error('nowhere to save')
        if (!config.setup?.includes(entry)) throw new Error('not in setup')
        try {
          await clearChild(entry.child)
        } catch {
          return { error: 'not_cleared' }
        }
        const remainingSetup = (config.setup ?? []).filter((item) => item !== entry)
        const createdGroup = { ...entry, ...next } as Group
        const nextGroups = [...config.groups, createdGroup]
        const nextConfig: GroupGatewayConfig = { ...config, groups: nextGroups }
        if (remainingSetup.length > 0) nextConfig.setup = remainingSetup
        else delete nextConfig.setup
        // Nothing is answered while a scope has no group, so no mute is needed, and none is left to undo.
        state.openFresh(next.id)
        // Before the config, so that no crash leaves a complete setup without it.
        if (remainingSetup.length === 0) state.openAll(nextGroups.map((group) => group.id))
        try {
          writeAllowed(options.allowedFile, nextGroups)
        } catch (error) {
          state.drop(next.id)
          throw error
        }
        try {
          writeGroupConfig(options.configFile, nextConfig)
        } catch (error) {
          writeAllowed(options.allowedFile, config.groups)
          state.drop(next.id)
          throw error
        }
        config.groups.push(createdGroup)
        if (remainingSetup.length > 0) config.setup = remainingSetup
        else delete config.setup
        return undefined
      } catch {
        return { error: 'not_saved' }
      }
    },
    /** Stops polling and finishes what was received. */
    async stop(): Promise<void> {
      stopped = true
      clearTimeout(timer)
      await polling
      clearTimeout(timer)
      for (const id of [...waiting.keys()]) {
        const group = groupById(id)
        if (group) flush(group)
        else await dropWaiting(id)
      }
      await Promise.all(queues.values())
    }
  }
}

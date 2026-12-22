import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAllowed } from '../../bridge/allowed.js'
import { createInbox } from '../../bridge/inbox.js'
import { createBridgeServer } from '../../bridge/server.js'
import { writeAllowed } from '../../src/group/allowed.js'
import { createBridge } from '../../src/group/clients.js'
import type { Group } from '../../src/group/config.js'
import { fakeSocket, life } from '../support/bridge.js'
import { tmpDir } from '../support/tmp.js'

const GROUP = '1234567890123456@g.us'
const MEMBER = '1234567890@s.whatsapp.net'
const STRANGER = '12345678901234@s.whatsapp.net'

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

const groups = (ids: string[]) => [{ id: GROUP, members: [{ role: 'buyer', ids, names: [] }] }] as unknown as Group[]
const sock = { user: { id: '123456789:3@s.whatsapp.net', lid: '123456789012345:3@lid' } }

function setup() {
  const dir = tmpDir()
  const file = join(dir, 'allowed.json')
  const logs: string[] = []
  const downloads: string[] = []
  const inbox = createInbox({
    allowed: createAllowed(file),
    sessionDir: dir,
    home: join(dir, 'home'),
    download: async (msg) => {
      downloads.push((msg as { key: { id: string } }).key.id)
      if ((msg as { key: { id: string } }).key.id === 'BROKEN') throw new Error(`gone ${MEMBER}`)
      return Buffer.from('file')
    },
    log: (line) => logs.push(line)
  })
  const say = (from: string, message: object, id = 'ID1', key: object = {}) =>
    inbox.receive(sock, {
      type: 'notify',
      messages: [
        {
          key: { id, remoteJid: GROUP, participant: from, ...key },
          pushName: 'Display Name',
          messageTimestamp: 1_900_000_000,
          message
        }
      ]
    })
  return { dir, file, inbox, say, logs, downloads }
}

const document = { documentMessage: { fileName: 'pay slip.pdf', caption: 'secret words' } }

describe('the allowed senders file', () => {
  it('means nobody when it is missing or broken, and is read again when it changes', async () => {
    const b = setup()
    const heard = async () => {
      await b.say(MEMBER, { conversation: 'hello' })
      return b.inbox.drain().filter((entry) => !entry['unknown']).length
    }
    expect(await heard()).toBe(0)
    writeAllowed(b.file, groups([MEMBER]))
    expect(await heard()).toBe(1)
    writeAllowed(b.file, groups([STRANGER]))
    expect(await heard()).toBe(0)
    writeAllowed(b.file, groups([MEMBER]))
    expect(await heard()).toBe(1)
    writeFileSync(b.file, '{"senders": [')
    expect(await heard()).toBe(0)
    writeAllowed(b.file, groups([MEMBER]))
    expect(await heard()).toBe(1)
    rmSync(b.file)
    expect(await heard()).toBe(0)
  })

  it('never reads an asterisk as everyone', async () => {
    const b = setup()
    writeFileSync(`${b.file}.tmp`, JSON.stringify({ groups: [{ id: GROUP, senders: ['*'] }] }))
    renameSync(`${b.file}.tmp`, b.file)
    await b.say(MEMBER, { conversation: 'hello' })
    expect(b.inbox.drain().filter((entry) => !entry['unknown'])).toEqual([])
  })

  it('knows a member by the other id that the session maps', async () => {
    const b = setup()
    writeAllowed(b.file, groups([MEMBER]))
    writeFileSync(join(b.dir, 'lid-mapping-00000000000000_reverse.json'), JSON.stringify('1234567890'))
    await b.say('00000000000000@lid', { conversation: 'hello' })
    expect(b.inbox.drain()).toMatchObject([{ body: 'hello' }])
  })
})

describe('what comes in', () => {
  it('passes on of an unknown sender only who, without words or a download', async () => {
    const b = setup()
    writeAllowed(b.file, groups([MEMBER]))
    await b.say(STRANGER, document)
    await b.say(STRANGER, { conversation: 'more secret words' }, 'ID2')
    await b.say(STRANGER, { conversation: 'other group' }, 'ID3', { remoteJid: '123456789012@g.us' })
    await b.say(STRANGER, { conversation: 'direct' }, 'ID4', { remoteJid: STRANGER, participant: undefined })
    expect(b.inbox.drain()).toEqual([{ unknown: true, chatId: GROUP, senderId: STRANGER, senderName: 'Display Name' }])
    expect(b.downloads).toEqual([])
  })

  it('treats a member of one group as unknown in another, and reads nothing sent directly', async () => {
    const b = setup()
    const OTHER = '12345678901234567@g.us'
    writeAllowed(b.file, [...groups([MEMBER]), { id: OTHER, members: [] } as unknown as Group])
    await b.say(MEMBER, document, 'ID1', { remoteJid: OTHER })
    await b.say(MEMBER, document, 'ID2', { remoteJid: MEMBER, participant: undefined })
    expect(b.inbox.drain()).toEqual([{ unknown: true, chatId: OTHER, senderId: MEMBER, senderName: 'Display Name' }])
    expect(b.downloads).toEqual([])
  })

  it('drops its own messages and empty ones', async () => {
    const b = setup()
    writeAllowed(b.file, groups([MEMBER]))
    await b.say(MEMBER, { conversation: 'echo' }, 'ID1', { fromMe: true })
    await b.say(MEMBER, { reactionMessage: {} })
    expect(b.inbox.drain()).toEqual([])
  })

  it("has the original bridge's fields, in its order, and the gateway reads it", async () => {
    const b = setup()
    writeAllowed(b.file, groups([MEMBER]))
    await b.say(MEMBER, {
      extendedTextMessage: {
        text: 'hello',
        contextInfo: { mentionedJid: ['123456789012345:3@lid'], stanzaId: 'Q1', participant: MEMBER, quotedMessage: {} }
      }
    })
    await b.say(MEMBER, { documentMessage: { fileName: '../pay slip.pdf' } }, 'ID2')
    const running = life(b.dir)
    const server = createBridgeServer({ link: running.link, inbox: b.inbox })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => server.close())
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const rows = b.inbox.drain()
    expect(Object.keys(rows[0] as object)).toEqual(
      'messageId chatId senderId senderName chatName isGroup body hasMedia mediaType mediaUrls mentionedIds quotedMessageId quotedParticipant quotedRemoteJid hasQuotedMessage botIds timestamp'.split(
        ' '
      )
    )
    expect(rows[0]).toEqual({
      messageId: 'ID1',
      chatId: GROUP,
      senderId: MEMBER,
      senderName: 'Display Name',
      chatName: '1234567890123456',
      isGroup: true,
      body: 'hello',
      hasMedia: false,
      mediaType: '',
      mediaUrls: [],
      mentionedIds: ['123456789012345@3@lid'],
      quotedMessageId: 'Q1',
      quotedParticipant: MEMBER,
      quotedRemoteJid: null,
      hasQuotedMessage: true,
      botIds: ['123456789@3@s.whatsapp.net', '123456789012345@3@lid'],
      timestamp: 1_900_000_000
    })
    const file = (rows[1] as { mediaUrls: string[] }).mediaUrls[0] as string
    expect(file).toMatch(/document_cache\/doc_[0-9a-f]{12}_pay_slip\.pdf$/)
    expect(readFileSync(file, 'utf8')).toBe('file')
    expect(rows[1]).toMatchObject({ body: '[document received]', mediaType: 'document' })

    await b.say(MEMBER, { conversation: 'again' }, 'ID3')
    await b.say(STRANGER, { conversation: 'hi' }, 'ID4')
    const read = await createBridge(url).messages()
    expect(read).toMatchObject({ unread: 0, messages: [{ body: 'again' }], strangers: [{ senderId: STRANGER }] })
  })

  it('logs a failed download without the id in its error', async () => {
    const b = setup()
    writeAllowed(b.file, groups([MEMBER]))
    await b.say(MEMBER, document, 'BROKEN')
    expect(b.logs).toEqual(['could not download media: document: Error'])
    expect(b.logs.join()).not.toMatch(/\d{4,}|Display|secret|slip/)
  })
})

describe('the routes', () => {
  async function serve() {
    const running = life(tmpDir())
    const inbox = createInbox({
      allowed: createAllowed(''),
      sessionDir: tmpDir(),
      home: tmpDir(),
      download: async () => new Uint8Array()
    })
    const server = createBridgeServer({ link: running.link, inbox })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => server.close())
    return { running, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
  }

  it('starts and stops the link for JSON only', async () => {
    const { running, url } = await serve()
    const form = await fetch(`${url}/link/start`, { method: 'POST', body: new URLSearchParams() })
    expect(form.status).toBe(415)
    expect(running.prepared()).toBe(0)
    const client = createBridge(url)
    expect(await client.link()).toMatchObject({ state: 'not_linked' })
    expect(await client.link('start')).toMatchObject({ state: 'disconnected' })
    expect(await client.link('stop')).toMatchObject({ state: 'stopped', reason: 'stopped_by_owner' })
  })

  it('lists groups and sends only while connected', async () => {
    const { running, url } = await serve()
    expect((await fetch(`${url}/groups`)).status).toBe(503)
    await running.start()
    const socket = running.sockets[0] as ReturnType<typeof fakeSocket> & Record<string, unknown>
    const sent: unknown[] = []
    socket['groupFetchAllParticipating'] = async () => ({
      [GROUP]: { id: GROUP, subject: 'Buyers', participants: [{ id: MEMBER, admin: null }] }
    })
    socket['sendMessage'] = async (chatId: string, payload: unknown) => {
      sent.push([chatId, payload])
      return { key: { id: 'SENT' } }
    }
    await expect(createBridge(url).send(GROUP, 'hi')).rejects.toThrow('503')
    await running.open()
    expect(await (await fetch(`${url}/groups`)).json()).toEqual({
      groups: [{ id: GROUP, name: 'Buyers', participants: [MEMBER] }]
    })
    await createBridge(url).send(GROUP, 'hi')
    expect(sent).toEqual([[GROUP, { text: 'hi' }]])
    socket['sendMessage'] = async () => {
      throw new Error(`no session for ${MEMBER}`)
    }
    const failed = await fetch(`${url}/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId: GROUP, message: 'hi' })
    })
    expect([failed.status, await failed.json()]).toEqual([500, { error: 'send_failed' }])
    expect(await (await fetch(`${url}/health`)).json()).toMatchObject({ status: 'connected', queueLength: 0 })
  })
})

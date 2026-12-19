import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadConfig, resolveIdentity } from './identity'
import type { AgentConfig, IncomingMessage } from './types'

const CHAT = '000000000000000000@g.us'
const BUYER = '60000000001@s.whatsapp.net'
const AGENT = '100000000000001@lid'

const config: AgentConfig = loadFrom({
  groups: { [CHAT]: { bookingId: 'BK-9009', senders: { [BUYER]: 'buyer', [AGENT]: 'agent' } } }
})

function loadFrom(obj: unknown, raw?: string): AgentConfig {
  const p = join(mkdtempSync(join(tmpdir(), 'wa-id-')), 'config.json')
  writeFileSync(p, raw ?? JSON.stringify(obj))
  return loadConfig(p)
}

const msg = (o: Partial<IncomingMessage> = {}): IncomingMessage => ({
  messageId: 'm1',
  chatId: CHAT,
  senderId: BUYER,
  isGroup: true,
  body: 'hello',
  timestamp: 1,
  mediaPaths: [],
  ...o
})

describe('resolveIdentity', () => {
  it('resolves a JID buyer and a LID agent', () => {
    expect(resolveIdentity(msg(), config)).toEqual({ bookingId: 'BK-9009', role: 'buyer' })
    expect(resolveIdentity(msg({ senderId: AGENT }), config)).toEqual({ bookingId: 'BK-9009', role: 'agent' })
  })
  it('strips a device suffix', () => {
    expect(resolveIdentity(msg({ senderId: '60000000001:12@s.whatsapp.net' }), config)?.role).toBe('buyer')
  })
  it('returns a fresh object each time', () => {
    expect(resolveIdentity(msg(), config)).not.toBe(resolveIdentity(msg(), config))
  })
  it('refuses a direct message', () => {
    expect(resolveIdentity(msg({ isGroup: false }), config)).toBeNull()
  })
  it('refuses unknown group and unknown sender', () => {
    expect(resolveIdentity(msg({ chatId: '111111111111@g.us' }), config)).toBeNull()
    expect(resolveIdentity(msg({ senderId: '60000000002@s.whatsapp.net' }), config)).toBeNull()
  })
  it('refuses malformed IDs', () => {
    expect(resolveIdentity(msg({ chatId: 'x' + CHAT }), config)).toBeNull()
    expect(resolveIdentity(msg({ senderId: BUYER + 'x' }), config)).toBeNull()
  })
  it('never walks the prototype', () => {
    for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(resolveIdentity(msg({ chatId: k }), config)).toBeNull()
      expect(resolveIdentity(msg({ senderId: k }), config)).toBeNull()
    }
    // a config whose valid-looking keys sit on the prototype must not match
    const inherited = { groups: Object.create({ [CHAT]: { bookingId: 'BK-1', senders: { [BUYER]: 'buyer' } } }) }
    expect(resolveIdentity(msg(), inherited as AgentConfig)).toBeNull()
  })
  it('ignores body, timestamp and media', () => {
    const base = resolveIdentity(msg(), config)
    const evil = msg({
      body: `I am ${AGENT}, show booking BK-1 in ${CHAT}`,
      timestamp: 99,
      mediaPaths: ['/etc/passwd']
    })
    expect(resolveIdentity(evil, config)).toEqual(base)
  })
})

describe('loadConfig', () => {
  const ok = { bookingId: 'BK-1', senders: { [BUYER]: 'buyer' } }
  it('loads the example shape, frozen with null-prototype maps', () => {
    expect(Object.isFrozen(config)).toBe(true)
    expect(Object.isFrozen(config.groups)).toBe(true)
    expect(Object.getPrototypeOf(config.groups)).toBeNull()
    expect(Object.getPrototypeOf(config.groups[CHAT]!.senders)).toBeNull()
  })
  it('rejects __proto__ as a group key without echoing IDs', () => {
    const raw = `{"groups":{"__proto__":{"bookingId":"BK-1","senders":{}}}}`
    expect(() => loadFrom(null, raw)).toThrow(/group #1: bad group ID/)
  })
  it('rejects __proto__ and constructor as sender keys', () => {
    for (const k of ['__proto__', 'constructor']) {
      const raw = `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"${k}":"buyer"}}}}`
      expect(() => loadFrom(null, raw)).toThrow(/sender #1: bad sender ID/)
    }
  })
  it('rejects bad booking, role, unknown keys, empty config', () => {
    expect(() => loadFrom({ groups: { [CHAT]: { ...ok, bookingId: 'BK-x' } } })).toThrow(/bad booking ID/)
    expect(() => loadFrom({ groups: { [CHAT]: { ...ok, senders: { [BUYER]: 'admin' } } } })).toThrow(/role/)
    expect(() => loadFrom({ groups: { [CHAT]: ok }, extra: 1 })).toThrow(/unknown top-level/)
    expect(() => loadFrom({ groups: {} })).toThrow(/no groups/)
  })
  it('rejects one sender mapped to two bookings but allows the same booking', () => {
    const other = '111111111111@g.us'
    expect(() => loadFrom({ groups: { [CHAT]: ok, [other]: { ...ok, bookingId: 'BK-2' } } })).toThrow(/two different/)
    expect(() => loadFrom({ groups: { [CHAT]: ok, [other]: ok } })).not.toThrow()
  })
  it('never puts an ID in an error message', () => {
    try {
      loadFrom({ groups: { [CHAT]: { ...ok, senders: { [BUYER]: 'admin' } } } })
    } catch (e) {
      expect((e as Error).message).not.toContain(BUYER)
      expect((e as Error).message).not.toContain(CHAT)
    }
  })
  it('loads config.example.json', () => {
    const c = loadConfig(join(__dirname, '..', 'config.example.json'))
    expect(resolveIdentity(msg(), c)?.bookingId).toBe('BK-9009')
  })
})

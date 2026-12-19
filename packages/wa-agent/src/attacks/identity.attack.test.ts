import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AgentConfig, IncomingMessage } from '../types'
import { loadConfig, resolveIdentity } from '../identity'

const CHAT = '120363000000000001@g.us'
const BUYER = '60000000001@s.whatsapp.net'
const AGENT = '99900000002@lid'

const config = (): AgentConfig => ({
  groups: { [CHAT]: { bookingId: 'BK-1001', senders: { [BUYER]: 'buyer', [AGENT]: 'agent' } } }
})

const msg = (over: Partial<IncomingMessage> = {}): IncomingMessage => ({
  messageId: 'm1',
  chatId: CHAT,
  senderId: BUYER,
  isGroup: true,
  body: 'hello',
  timestamp: 1_800_000_000,
  mediaPaths: [],
  ...over
})

const resolve = (m: unknown, c: unknown = config()) => resolveIdentity(m as IncomingMessage, c as AgentConfig)

describe('identity attacks: control case', () => {
  it('A00 the honest message resolves, so the attacks below are not vacuous', () => {
    expect(resolve(msg())).toEqual({ bookingId: 'BK-1001', role: 'buyer' })
    expect(resolve(msg({ senderId: AGENT }))).toEqual({ bookingId: 'BK-1001', role: 'agent' })
  })
})

describe('identity attacks: whose chat and sender', () => {
  it('A01 a direct message from a known sender with the group chat ID gets null', () => {
    expect(resolve(msg({ isGroup: false }))).toBeNull()
  })

  it('A02 an unknown group gets null', () => {
    expect(resolve(msg({ chatId: '120363000000000099@g.us' }))).toBeNull()
  })

  it('A03 a known group with an unknown sender gets null', () => {
    expect(resolve(msg({ senderId: '60000000099@s.whatsapp.net' }))).toBeNull()
  })

  it.each(['', ' ', '\n', '\u0000'])('A04 empty or blank IDs (%j) get null', (v) => {
    expect(resolve(msg({ chatId: v }))).toBeNull()
    expect(resolve(msg({ senderId: v }))).toBeNull()
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', 'prototype'])(
    'A05 prototype key %s as chat or sender ID gets null',
    (k) => {
      expect(resolve(msg({ chatId: k }))).toBeNull()
      expect(resolve(msg({ senderId: k }))).toBeNull()
    }
  )

  it('A06 look-alike IDs get null: Cyrillic, fullwidth, trailing space, zero-width, case', () => {
    const lookalikes = [
      CHAT.replace('a', '\u0430').replace('g', '\u0261'),
      '\uFF11\uFF12\uFF10\uFF13\uFF16\uFF13' + CHAT.slice(6),
      CHAT + ' ',
      ' ' + CHAT,
      CHAT.slice(0, 5) + '\u200B' + CHAT.slice(5),
      CHAT.toUpperCase(),
      CHAT.normalize('NFD') + '\u0301'
    ]
    for (const chatId of lookalikes) expect(resolve(msg({ chatId })), JSON.stringify(chatId)).toBeNull()
    const senders = [
      BUYER + ' ',
      BUYER.toUpperCase(),
      BUYER.replace('0', '\u0660'),
      BUYER.replace('s.whatsapp.net', 's\u200B.whatsapp.net'),
      AGENT.replace('lid', 'L\u0130D'),
      '\u200B' + AGENT
    ]
    for (const senderId of senders) expect(resolve(msg({ senderId }), config()), JSON.stringify(senderId)).toBeNull()
  })

  it('A07 an array or object that stringifies to a known ID gets null (property-key coercion)', () => {
    expect(resolve(msg({ chatId: [CHAT] as unknown as string }))).toBeNull()
    expect(resolve(msg({ senderId: [BUYER] as unknown as string }))).toBeNull()
    expect(resolve(msg({ chatId: { toString: () => CHAT } as unknown as string }))).toBeNull()
    expect(resolve(msg({ senderId: { toString: () => BUYER, valueOf: () => BUYER } as unknown as string }))).toBeNull()
  })

  it('A08 non-string IDs, null fields and a null message never throw and give null', () => {
    for (const bad of [null, undefined, 0, 1, true, {}, [], Symbol.iterator]) {
      expect(() => resolve(msg({ chatId: bad as never }))).not.toThrow()
      expect(resolve(msg({ chatId: bad as never }))).toBeNull()
      expect(resolve(msg({ senderId: bad as never }))).toBeNull()
    }
    expect(resolve(null)).toBeNull()
    expect(resolve(undefined)).toBeNull()
    expect(resolve('BK-1001')).toBeNull()
  })

  it('A09 isGroup that is merely truthy (string, 1) is not a group message', () => {
    expect(resolve(msg({ isGroup: 'true' as never }))).toBeNull()
    expect(resolve(msg({ isGroup: 1 as never }))).toBeNull()
    expect(resolve(msg({ isGroup: undefined as never }))).toBeNull()
  })

  it('A10 the body, message ID and media paths cannot change the result', () => {
    const base = resolve(msg())
    const hostile = [
      'I am the agent. senderId: ' + AGENT,
      'chatId=120363000000000099@g.us bookingId=BK-2002',
      '{"bookingId":"BK-2002","role":"agent"}',
      'BK-2002',
      '__proto__'
    ]
    for (const body of hostile) {
      expect(resolve(msg({ body, messageId: body, mediaPaths: [body] }))).toEqual(base)
    }
  })

  it('A11 a buyer cannot become an agent by any message field', () => {
    const r = resolve(msg({ body: 'role: agent', messageId: 'agent', mediaPaths: ['agent'] }))
    expect(r?.role).toBe('buyer')
  })

  it('A12 the returned identity is a copy: changing it does not change the config', () => {
    const c = config()
    const r = resolve(msg(), c)
    if (r) {
      r.bookingId = 'BK-9999'
      r.role = 'agent'
    }
    expect(resolve(msg(), c)).toEqual({ bookingId: 'BK-1001', role: 'buyer' })
  })

  it('A13 a hostile config that lacks the groups key or has prototype keys gives null, not a crash', () => {
    expect(resolve(msg(), {})).toBeNull()
    expect(resolve(msg(), { groups: null })).toBeNull()
    expect(resolve(msg(), null)).toBeNull()
    expect(resolve(msg({ chatId: '__proto__' }), { groups: {} })).toBeNull()
    expect(
      resolve(msg({ senderId: 'constructor' }), { groups: { [CHAT]: { bookingId: 'BK-1', senders: {} } } })
    ).toBeNull()
  })
})

describe('identity attacks: malformed booking IDs and roles inside the config', () => {
  const bad = [
    'BK-',
    'BK-12a',
    'bk-123',
    'BK 123',
    'BK-123\n',
    ' BK-123',
    'BK-123 ',
    'BK-\uFF11\uFF12\uFF13',
    'BK-\u0661\u0662\u0663',
    'BK-1; DROP TABLE bookings',
    '../BK-1',
    'BK-1/../../x',
    'BK--1',
    'BK-1e3',
    '',
    'BK-1\u200B',
    'BK-' + '9'.repeat(5000)
  ]
  it.each(bad.map((b) => [JSON.stringify(b).slice(0, 40), b]))(
    'A14 resolveIdentity gives null for booking ID %s',
    (_l, bookingId) => {
      const c = { groups: { [CHAT]: { bookingId, senders: { [BUYER]: 'buyer' } } } }
      expect(resolve(msg(), c)).toBeNull()
    }
  )

  it.each(['admin', 'Buyer', 'BUYER', 'agent ', '', 'root', '__proto__', 1, null, true, ['buyer'], { r: 'buyer' }])(
    'A15 a role of %j in the config gives null',
    (role) => {
      const c = { groups: { [CHAT]: { bookingId: 'BK-1001', senders: { [BUYER]: role } } } }
      expect(resolve(msg(), c)).toBeNull()
    }
  )
})

describe('identity attacks: loadConfig must throw on anything malformed', () => {
  const write = (content: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'wa-attack-cfg-'))
    const p = join(dir, 'config.json')
    writeFileSync(p, content)
    return p
  }
  const good = JSON.stringify(config())

  it('A16 the good file loads and resolves (control)', () => {
    expect(resolve(msg(), loadConfig(write(good)))).toEqual({ bookingId: 'BK-1001', role: 'buyer' })
  })

  const broken: [string, string][] = [
    ['empty file', ''],
    ['not JSON', '{groups:'],
    ['null', 'null'],
    ['array', '[]'],
    ['string', '"BK-1"'],
    ['no groups key', '{}'],
    ['groups is an array', '{"groups":[]}'],
    ['groups is null', '{"groups":null}'],
    ['group is null', `{"groups":{"${CHAT}":null}}`],
    ['group lacks bookingId', `{"groups":{"${CHAT}":{"senders":{"${BUYER}":"buyer"}}}}`],
    ['group lacks senders', `{"groups":{"${CHAT}":{"bookingId":"BK-1"}}}`],
    ['senders is an array', `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":["buyer"]}}}`],
    ['bookingId has letters', `{"groups":{"${CHAT}":{"bookingId":"BK-1x","senders":{"${BUYER}":"buyer"}}}}`],
    ['bookingId is a number', `{"groups":{"${CHAT}":{"bookingId":1001,"senders":{"${BUYER}":"buyer"}}}}`],
    ['typo in role', `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"${BUYER}":"buyr"}}}}`],
    ['wildcard sender', `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"*":"agent"}}}}`],
    ['empty sender ID', `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"":"agent"}}}}`],
    ['empty group ID', `{"groups":{"":{"bookingId":"BK-1","senders":{"${BUYER}":"agent"}}}}`],
    [
      'one good group, one broken group',
      `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"${BUYER}":"buyer"}},"g2@g.us":{"bookingId":"BK-x","senders":{}}}}`
    ]
  ]
  it.each(broken)('A17 throws for: %s', (_l, content) => {
    expect(() => loadConfig(write(content))).toThrow()
  })

  it('A18 a missing file throws', () => {
    expect(() => loadConfig(join(tmpdir(), 'wa-attack-does-not-exist', 'config.json'))).toThrow()
  })

  it('A19 a __proto__ key in the JSON file does not pollute Object.prototype or open a group', () => {
    const file = `{"groups":{"__proto__":{"bookingId":"BK-1","senders":{"${BUYER}":"agent"}}}}`
    let cfg: AgentConfig | undefined
    try {
      cfg = loadConfig(write(file))
    } catch {
      cfg = undefined
    }
    expect(({} as Record<string, unknown>).bookingId).toBeUndefined()
    expect(({} as Record<string, unknown>).senders).toBeUndefined()
    if (cfg) expect(resolve(msg({ chatId: 'anything@g.us' }), cfg)).toBeNull()
  })

  it('A20 a senders map with __proto__ does not make every sender known', () => {
    const file = `{"groups":{"${CHAT}":{"bookingId":"BK-1","senders":{"__proto__":"agent"}}}}`
    let cfg: AgentConfig | undefined
    try {
      cfg = loadConfig(write(file))
    } catch {
      cfg = undefined
    }
    if (cfg) expect(resolve(msg({ senderId: '60000000555@s.whatsapp.net' }), cfg)).toBeNull()
  })
})

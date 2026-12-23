import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LIMITS } from '../../bridge/link.js'
import { life, settled } from '../support/bridge.js'
import { tmpDir } from '../support/tmp.js'

const LONGEST_RETRY = Math.max(...LIMITS.retryMs)
const creds = JSON.stringify({ me: { id: '1234567890:1@s.whatsapp.net' } })
const paired = () => {
  const dir = tmpDir()
  writeFileSync(join(dir, 'creds.json'), creds)
  return dir
}
const stopFile = (dir: string) => JSON.parse(readFileSync(join(dir, 'link-stop.json'), 'utf8')) as object

async function restarted(dir: string) {
  const next = life(dir)
  await next.boot()
  return next
}

describe('the states', () => {
  it('is not linked without a session, and opens nothing until the owner starts', async () => {
    const bridge = life(tmpDir())
    await bridge.boot()
    expect(bridge.link.status().state).toBe('not_linked')
    await bridge.clock.advance(24 * 3_600_000)
    expect(bridge.prepared()).toBe(0)
  })

  it('shows the QR text only while waiting for a scan', async () => {
    const bridge = life(tmpDir())
    await bridge.boot()
    await bridge.start()
    expect(bridge.link.status()).toMatchObject({ state: 'disconnected' })
    await bridge.qr('first')
    const first = bridge.link.status()
    expect(first).toMatchObject({ state: 'waiting_for_scan', qr: 'first' })
    expect(Date.parse(first.qrExpiresAt as string) - bridge.clock.now()).toBe(LIMITS.firstQrMs)
    await bridge.clock.advance(LIMITS.firstQrMs - 1)
    expect(bridge.link.status().qr).toBe('first')
    await bridge.clock.advance(1)
    expect(bridge.link.status()).toEqual({ state: 'waiting_for_scan', since: first.since })
    await bridge.qr('second')
    expect(bridge.link.status()).toMatchObject({ qr: 'second', since: first.since })
    await bridge.open()
    expect(bridge.link.status()).toEqual({ state: 'connected', since: expect.any(String) })
  })

  it('connects a saved session by itself', async () => {
    const bridge = life(paired())
    await bridge.boot()
    expect(bridge.sockets).toHaveLength(1)
    expect(bridge.link.status().state).toBe('disconnected')
    expect(bridge.link.socket()).toBeUndefined()
    await bridge.open()
    expect(bridge.link.status().state).toBe('connected')
    expect(bridge.link.socket()).toBe(bridge.sockets[0])
  })

  it.each([408, 428, 503, 515])('tries again after a drop (%i)', async (code) => {
    const bridge = life(paired())
    await bridge.boot()
    await bridge.open()
    await bridge.close(code)
    expect(bridge.link.status().state).toBe('disconnected')
    await bridge.clock.advance(LONGEST_RETRY)
    expect(bridge.sockets).toHaveLength(2)
  })

  it('waits longer after each drop in a row, and hears nothing more from the attempt that ended', async () => {
    const bridge = life(paired())
    await bridge.boot()
    for (const [i, wait] of LIMITS.retryMs.entries()) {
      await bridge.close(408)
      await bridge.close(408)
      await bridge.clock.advance(wait - 1)
      expect(bridge.sockets).toHaveLength(i + 1)
      await bridge.clock.advance(1)
      expect(bridge.sockets).toHaveLength(i + 2)
    }
    await bridge.close(408)
    expect(bridge.link.status().reason).toBe('too_many_drops')
  })

  it('reconnects once after a scan, with the same session', async () => {
    const dir = tmpDir()
    const bridge = life(dir)
    await bridge.start()
    await bridge.qr()
    writeFileSync(join(dir, 'creds.json'), creds)
    await bridge.close(515)
    expect(bridge.link.status().state).toBe('disconnected')
    await bridge.clock.advance(LIMITS.restartMs)
    expect(bridge.sockets).toHaveLength(2)
    await bridge.open()
    expect(bridge.link.status().state).toBe('connected')
    await bridge.clock.advance(3_600_000)
    expect(bridge.sockets).toHaveLength(2)
    expect(readFileSync(join(dir, 'creds.json'), 'utf8')).toBe(creds)
  })

  it('does not reset the drop count without a connection, and does with one', async () => {
    const bridge = life(paired())
    await bridge.boot()
    for (let i = 1; i < LIMITS.drops; i++) {
      await bridge.close(408)
      await bridge.clock.advance(LONGEST_RETRY)
    }
    await bridge.open()
    await bridge.clock.advance(LIMITS.stableMs)
    await bridge.close(408)
    expect(bridge.link.status()).toMatchObject({ state: 'disconnected' })
    expect(bridge.link.status().reason).toBeUndefined()
  })
})

type Life = ReturnType<typeof life>
const linking = async (bridge: Life) => {
  await bridge.start()
  await bridge.qr()
}
const connected = async (bridge: Life) => {
  await bridge.boot()
  await bridge.open()
}
const drops = async (bridge: Life) => {
  await bridge.boot()
  for (let i = 0; i < LIMITS.drops; i++) {
    await bridge.close(408)
    await bridge.clock.advance(LONGEST_RETRY)
  }
}

/** Arrives somewhere, then does one thing there. */
const then = (arrive: (bridge: Life) => Promise<unknown>, act: (bridge: Life) => unknown) => async (bridge: Life) => {
  await arrive(bridge)
  await act(bridge)
}

const STOPS: [string, () => string, (bridge: Life) => Promise<unknown>, string, string][] = [
  ['a logout', paired, then(connected, (b) => b.close(401)), 'refused', 'logged_out'],
  [
    'a refusal',
    paired,
    then(
      (b) => b.boot(),
      (b) => b.close(403)
    ),
    'refused',
    'refused_403'
  ],
  [
    'a close with no code',
    paired,
    then(
      (b) => b.boot(),
      (b) => b.close()
    ),
    'refused',
    'refused_500'
  ],
  ['a replaced connection', paired, then(connected, (b) => b.close(440)), 'refused', 'refused_440'],
  ['a refusal while linking', tmpDir, then(linking, (b) => b.close(403)), 'refused', 'refused_403'],
  [
    'a QR code for a saved session',
    paired,
    then(
      (b) => b.boot(),
      (b) => b.qr()
    ),
    'refused',
    'session_not_paired'
  ],
  ['five drops', paired, drops, 'disconnected', 'too_many_drops'],
  ['a QR that ran out', tmpDir, then(linking, (b) => b.close(408)), 'not_linked', 'qr_expired'],
  [
    'a QR nobody renews',
    tmpDir,
    then(linking, (b) => b.clock.advance(LIMITS.firstQrMs + LIMITS.qrGraceMs)),
    'not_linked',
    'qr_expired'
  ],
  ['the owner', paired, then(connected, (b) => b.link.stop()), 'stopped', 'stopped_by_owner'],
  ['the owner, before any link', tmpDir, async (b) => b.link.stop(), 'stopped', 'stopped_by_owner']
]

describe('every way to a stop', () => {
  it.each(STOPS)('%s holds, also through restarts', async (_name, folder, arrive, state, reason) => {
    const dir = folder()
    const bridge = life(dir)
    await arrive(bridge)
    expect(bridge.link.status()).toMatchObject({ state, reason })
    expect(bridge.link.status().qr).toBeUndefined()
    if (bridge.sockets.length > 0) expect(bridge.sockets.at(-1)?.ended).toBe(true)
    const made = bridge.sockets.length
    await bridge.clock.advance(24 * 3_600_000)
    expect(bridge.sockets).toHaveLength(made)
    for (let restart = 0; restart < 2; restart++) {
      const next = await restarted(dir)
      await next.clock.advance(24 * 3_600_000)
      expect(next.prepared()).toBe(0)
      expect(next.link.status()).toMatchObject({ state, reason, since: bridge.link.status().since })
    }
  })

  it('writes the stop, then reports it, then lets the socket go', async () => {
    const dir = paired()
    const seen: unknown[] = []
    const bridge: Life = life(dir, {
      onEnd: () => seen.push([stopFile(dir), bridge.link.status().state])
    })
    await connected(bridge)
    bridge.link.stop()
    expect(seen).toEqual([[expect.objectContaining({ reason: 'stopped_by_owner' }), 'stopped']])
  })

  it('says so when the stop cannot be written, and still lets go', async () => {
    const dir = paired()
    const bridge = life(dir)
    await connected(bridge)
    mkdirSync(join(dir, 'link-stop.json.next'))
    expect(() => bridge.link.stop()).toThrow()
    expect(bridge.link.status()).toMatchObject({ state: 'stopped', reason: 'stop_not_saved' })
    expect(bridge.sockets[0]?.ended).toBe(true)
    // What is in the way reads as a half written stop.
    expect((await restarted(dir)).prepared()).toBe(0)
  })

  it.each([
    ['link-stop.json', '{"state":"stop'],
    ['link-stop.json', '{}'],
    ['link-stop.json', ''],
    ['link-stop.json.next', '{"state":"refused"']
  ])('counts an unreadable or half written %s as a stop', async (name, text) => {
    const dir = paired()
    writeFileSync(join(dir, name), text)
    const bridge = await restarted(dir)
    expect(bridge.prepared()).toBe(0)
    expect(bridge.link.status()).toMatchObject({ state: 'stopped', reason: 'stop_file_unreadable' })
    await bridge.start()
    expect(bridge.sockets).toHaveLength(1)
  })

  it('does not connect on an unreadable attempt count', async () => {
    const dir = paired()
    writeFileSync(join(dir, 'link-attempts.json'), '{')
    const bridge = await restarted(dir)
    expect(bridge.prepared()).toBe(0)
    expect(bridge.link.status().reason).toBe('too_many_attempts')
  })
})

type Phase = (bridge: Life) => Promise<unknown>
const PHASES: [string, { hold?: boolean; fail?: boolean }, Phase][] = [
  ['while the socket is prepared', { hold: true }, async () => {}],
  ['before the connection opens', {}, async () => {}],
  ['right after it opens', {}, (b) => b.open()],
  [
    'short of a stable connection',
    {},
    then(
      (b) => b.open(),
      (b) => b.clock.advance(LIMITS.stableMs - 1)
    )
  ],
  ['between a drop and the retry', {}, (b) => b.close(408)]
]

describe('a crash loop', () => {
  it.each(PHASES)('stops after a fixed number of attempts: crashing %s', async (_name, options, phase) => {
    const dir = paired()
    let attempts = 0
    for (let restart = 0; restart < 30; restart++) {
      const bridge = life(dir, options)
      await bridge.boot()
      if (bridge.prepared()) await phase(bridge)
      attempts += bridge.prepared()
    }
    expect(attempts).toBe(LIMITS.attempts)
    expect(stopFile(dir)).toMatchObject({ reason: 'too_many_attempts' })
  })

  it('opens nothing after a crash while linking', async () => {
    const dir = tmpDir()
    await linking(life(dir))
    expect((await restarted(dir)).prepared()).toBe(0)
  })

  it('counts on from the link attempt when it crashes right after the scan', async () => {
    const dir = tmpDir()
    const bridge = life(dir)
    await linking(bridge)
    writeFileSync(join(dir, 'creds.json'), creds)
    let attempts = bridge.prepared()
    for (let restart = 0; restart < 30; restart++) attempts += (await restarted(dir)).prepared()
    expect(attempts).toBe(LIMITS.attempts)
  })

  it('starts the count again only after a connection that held', async () => {
    const dir = paired()
    for (let restart = 0; restart < 30; restart++) {
      const bridge = await restarted(dir)
      expect(bridge.prepared()).toBe(1)
      await bridge.open()
      await bridge.clock.advance(LIMITS.stableMs)
    }
  })

  it('stops after five attempts when no socket can be made', async () => {
    const bridge = life(paired(), { fail: true })
    await bridge.boot()
    await bridge.clock.advance(3_600_000)
    expect(bridge.prepared()).toBe(LIMITS.drops)
    expect(bridge.link.status().reason).toBe('too_many_drops')
  })
})

describe('the two presses', () => {
  it('makes one connection for any number of starts', async () => {
    const bridge = life(tmpDir())
    bridge.link.start()
    bridge.link.start()
    await settled()
    await bridge.start()
    await bridge.qr()
    await bridge.start()
    expect(bridge.sockets).toHaveLength(1)
    await bridge.open()
    await bridge.start()
    expect(bridge.sockets).toHaveLength(1)
  })

  it('keeps the first stop when pressed again, and keeps why a refusal stopped it', async () => {
    const dir = paired()
    const bridge = life(dir)
    await connected(bridge)
    bridge.link.stop()
    const first = stopFile(dir)
    await bridge.clock.advance(1_000)
    bridge.link.stop()
    expect(stopFile(dir)).toEqual(first)

    await bridge.start()
    await bridge.close(401)
    bridge.link.stop()
    expect(stopFile(dir)).toMatchObject({ reason: 'logged_out' })
  })

  it('opens nothing when stopped during an attempt', async () => {
    const bridge = life(paired())
    bridge.link.boot()
    bridge.link.stop()
    await settled()
    expect(bridge.sockets).toHaveLength(0)
    bridge.link.start()
    bridge.link.stop()
    bridge.link.start()
    await settled()
    expect(bridge.sockets).toHaveLength(1)
  })

  it('cancels a waiting retry', async () => {
    const bridge = life(paired())
    await bridge.boot()
    await bridge.close(408)
    bridge.link.stop()
    await bridge.clock.advance(3_600_000)
    expect(bridge.sockets).toHaveLength(1)
  })

  it.each<[string, (bridge: Life) => unknown]>([
    ['a refusal', (b) => b.close(403)],
    ['a QR code for a saved session', (b) => b.qr()]
  ])('uses the same session after %s, and clears the stop before it connects', async (_name, act) => {
    const dir = paired()
    const bridge = life(dir)
    await connected(bridge)
    await act(bridge)
    const next = await restarted(dir)
    next.link.start()
    expect(existsSync(join(dir, 'link-stop.json'))).toBe(false)
    expect(next.prepared()).toBe(0)
    await settled()
    expect(next.sockets).toHaveLength(1)
    expect(readFileSync(join(dir, 'creds.json'), 'utf8')).toBe(creds)
    expect(readdirSync(dir).some((name) => name.startsWith('set-aside'))).toBe(false)
  })

  it('sets a logged out session aside, deletes nothing and starts a new link', async () => {
    const dir = paired()
    writeFileSync(join(dir, 'app-state.json'), 'kept')
    const bridge = life(dir)
    await connected(bridge)
    await bridge.close(401)
    const next = await restarted(dir)
    await next.start()
    const aside = readdirSync(dir).filter((name) => name.startsWith('set-aside'))
    expect(aside).toHaveLength(1)
    expect(readdirSync(join(dir, aside[0] as string)).sort()).toEqual(['app-state.json', 'creds.json'])
    expect(readFileSync(join(dir, aside[0] as string, 'creds.json'), 'utf8')).toBe(creds)
    expect(existsSync(join(dir, 'creds.json'))).toBe(false)
    await next.qr()
    expect(next.link.status().state).toBe('waiting_for_scan')
  })
})

describe('the log', () => {
  it('holds no QR code and no number', async () => {
    const logs: string[] = []
    for (const [, folder, arrive] of STOPS) {
      const bridge = life(folder())
      await arrive(bridge)
      logs.push(...bridge.logs)
    }
    expect(logs.length).toBeGreaterThan(STOPS.length)
    expect(logs.join('\n')).not.toMatch(/QR-SECRET|\d{4,}|whatsapp\.net/)
  })
})

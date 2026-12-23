import { EventEmitter } from 'node:events'
import { createLink, type Link } from '../../bridge/link.js'

// A fake socket and a fake clock for the bridge's link: no Baileys, and no connection to anything.

export function fakeClock() {
  let time = Date.UTC(2030, 0, 1)
  let next = 0
  const timers = new Map<number, { at: number; run: () => void }>()
  return {
    now: () => time,
    setTimeout: (run: () => void, ms: number) => {
      timers.set(++next, { at: time + ms, run })
      return next
    },
    clearTimeout: (id: unknown) => void timers.delete(id as number),
    async advance(ms: number): Promise<void> {
      const end = time + ms
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        timers.delete(due[0])
        time = due[1].at
        due[1].run()
        await settled()
      }
      time = end
    }
  }
}

export const settled = () => new Promise<void>((resolve) => setImmediate(resolve))

export function fakeSocket(onEnd: () => void = () => {}) {
  const ev = new EventEmitter()
  const socket = {
    ev,
    ended: false,
    end() {
      socket.ended = true
      onEnd()
      // Baileys reports the close of a socket that was let go.
      ev.emit('connection.update', { connection: 'close' })
    }
  }
  return socket
}

/** One life of the bridge process on a session folder. Start another on the same folder to restart it. */
export function life(sessionDir: string, options: { hold?: boolean; fail?: boolean; onEnd?: () => void } = {}) {
  const clock = fakeClock()
  const sockets: ReturnType<typeof fakeSocket>[] = []
  const logs: string[] = []
  let prepared = 0
  const link: Link = createLink({
    sessionDir,
    clock,
    log: (line) => logs.push(line),
    makeSocket: async () => {
      prepared++
      if (options.fail) throw new Error('no socket')
      if (options.hold) await new Promise(() => {})
      return () => {
        const socket = fakeSocket(options.onEnd)
        sockets.push(socket)
        return socket
      }
    }
  })
  const last = () => sockets.at(-1) as ReturnType<typeof fakeSocket>
  const update = async (value: object) => {
    last().ev.emit('connection.update', value)
    await settled()
  }
  return {
    link,
    clock,
    sockets,
    logs,
    prepared: () => prepared,
    async boot() {
      link.boot()
      await settled()
    },
    async start() {
      link.start()
      await settled()
    },
    qr: (text = 'QR-SECRET-TEXT') => update({ qr: text }),
    open: () => update({ connection: 'open' }),
    close: (code?: number) =>
      update({ connection: 'close', lastDisconnect: { error: code ? { output: { statusCode: code } } : undefined } })
  }
}

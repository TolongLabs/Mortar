import { createStore } from './store.js'

// The connection to WhatsApp (docs/trd/agent.md#bridge). It is given the socket maker, the clock and the session
// folder, and imports nothing of Baileys. When in doubt it does not connect: a restricted number must not be hammered.

/** Connection lost, connection closed, service unavailable, and the restart WhatsApp asks for after pairing. */
const DROPS = new Set([408, 428, 503, 515])
const RESTART = 515
const LOGGED_OUT = 401
const LOGGED_OUT_REASON = 'logged_out'
export const LIMITS = {
  drops: 5,
  /** Attempts since a connection last held, counted on disk, so restarting the process does not start over. */
  attempts: 5,
  /** A connection that opens and dies at once must not reset the count. */
  stableMs: 5 * 60_000,
  /** The wait after each drop in a row. A short network loss must not use up the five. */
  retryMs: [3_000, 10_000, 30_000, 60_000],
  restartMs: 1_000,
  /** How long Baileys shows its first QR code, and each one after it. */
  firstQrMs: 60_000,
  qrMs: 20_000,
  qrGraceMs: 10_000
}
/**
 * `makeSocket(sessionDir)` prepares, then resolves to the function that opens the connection, so that a stop during
 * the preparation opens none.
 */
export function createLink({ makeSocket, clock, sessionDir, onUpsert = () => {}, log = () => {} }) {
  const store = createStore(sessionDir)
  const now = () => new Date(clock.now()).toISOString()
  let view = { state: 'not_linked', since: now() }
  let sock
  /** Events and late promises of an earlier attempt are ignored. */
  let attempt = 0
  let active = false
  /** Only an attempt that the owner started without a session may show a QR code. */
  let linking = false
  let drops = 0
  let qrShown = false
  let retryTimer
  let qrTimer
  let stableTimer

  const report = (state, extra = {}, since) => {
    view = { state, ...extra, since: since ?? (state === view.state ? view.since : now()) }
  }
  const clearTimers = () => {
    for (const timer of [retryTimer, qrTimer, stableTimer]) clock.clearTimeout(timer)
  }
  const letGo = () => {
    attempt++
    active = false
    clearTimers()
    const old = sock
    sock = undefined
    try {
      old?.end(undefined)
    } catch {
      log('the connection did not close cleanly')
    }
  }

  /** Writes the stop, then reports it, then lets the socket go. Returns false when it could not be written. */
  const halt = (state, reason) => {
    const since = now()
    let saved = true
    try {
      store.writeStop({ state, reason, since })
    } catch {
      saved = false
    }
    report(state, { reason: saved ? reason : 'stop_not_saved' }, since)
    log(saved ? `stopped: ${reason}` : `stopped, but it could not be written down: ${reason}`)
    letGo()
    return saved
  }

  const retry = (ms) => {
    // Nothing more is heard from the attempt that ended.
    attempt++
    sock = undefined
    report('disconnected')
    retryTimer = clock.setTimeout(connect, ms)
  }
  const dropped = (code) => {
    if (++drops >= LIMITS.drops) return halt('disconnected', 'too_many_drops')
    log(`connection closed (${code}), trying again`)
    retry(code === RESTART ? LIMITS.restartMs : LIMITS.retryMs[drops - 1])
  }

  const onUpdate = ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      if (!linking) return halt('refused', 'session_not_paired')
      const ttl = qrShown ? LIMITS.qrMs : LIMITS.firstQrMs
      qrShown = true
      report('waiting_for_scan', { qr, qrExpiresAt: new Date(clock.now() + ttl).toISOString() })
      clock.clearTimeout(qrTimer)
      qrTimer = clock.setTimeout(() => halt('not_linked', 'qr_expired'), ttl + LIMITS.qrGraceMs)
      log('waiting for a scan')
    }
    if (connection === 'open') {
      clock.clearTimeout(qrTimer)
      drops = 0
      linking = false
      report('connected')
      stableTimer = clock.setTimeout(() => {
        try {
          store.writeAttempts(0)
        } catch {
          log('the attempt count could not be written')
        }
      }, LIMITS.stableMs)
      log('connected')
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode ?? 500
      clearTimers()
      if (!DROPS.has(code))
        return halt('refused', code === LOGGED_OUT ? LOGGED_OUT_REASON : `refused_${Number(code) || 'unknown'}`)
      if (view.state === 'waiting_for_scan') {
        if (code !== RESTART) return halt('not_linked', 'qr_expired')
        // The scan was accepted: WhatsApp asks for one restart, with the session it has just given.
        linking = false
        return retry(LIMITS.restartMs)
      }
      dropped(code)
    }
  }

  function connect() {
    const made = store.readAttempts()
    if (made >= LIMITS.attempts) return halt('disconnected', 'too_many_attempts')
    try {
      store.writeAttempts(made + 1)
    } catch {
      // An attempt that cannot be counted is not made.
      return halt('disconnected', 'attempt_not_counted')
    }
    const mine = ++attempt
    qrShown = false
    Promise.resolve()
      .then(() => makeSocket(sessionDir))
      .then((open) => {
        if (mine !== attempt) return
        const opened = open()
        sock = opened
        opened.ev.on('connection.update', (update) => {
          if (mine === attempt) onUpdate(update)
        })
        opened.ev.on('messages.upsert', (upsert) => {
          if (mine === attempt) onUpsert(opened, upsert)
        })
      })
      .catch(() => {
        if (mine === attempt) dropped('no socket')
      })
  }

  return {
    /** A QR code whose time is over is gone, also before the next one comes. */
    status() {
      const { qr, qrExpiresAt, ...rest } = view
      return qr && clock.now() < Date.parse(qrExpiresAt) ? { ...view } : rest
    },
    /** The socket, only while it is connected. */
    socket: () => (view.state === 'connected' ? sock : undefined),
    /** At the start of the process: connects only with a session that nothing has stopped. */
    boot() {
      const stop = store.readStop(now())
      if (stop) return report(stop.state, { reason: stop.reason }, stop.since)
      if (!store.hasSession()) return report('not_linked')
      active = true
      report('disconnected')
      connect()
    },
    /** The owner's press. The only thing that clears a stop. */
    start() {
      if (active) return
      const stop = store.readStop(now())
      // Only a logout is certain. A code asked of a saved session can also mean that it could not be read once.
      if (stop?.reason === LOGGED_OUT_REASON) store.setAside(stop.since)
      // Before the stop is cleared: a crash in between leaves the stop.
      store.writeAttempts(0)
      store.clearStop()
      active = true
      drops = 0
      linking = !store.hasSession()
      report('disconnected')
      connect()
    },
    /** A stop that already holds is kept: its reason says what the next start must do. */
    stop() {
      if (!active && store.readStop(now())) return
      if (!halt('stopped', 'stopped_by_owner')) throw new Error('the stop could not be written')
    },
    /** The process ends. Nothing is written: the next one decides from the disk. */
    close: letGo
  }
}

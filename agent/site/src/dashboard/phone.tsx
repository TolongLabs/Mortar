import { Ban, CircleCheck, CircleStop, Info, LoaderCircle, QrCode, Unlink, Unplug } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { Button, ConfirmAction } from '@/components/ui'
import { authHeaders, requestToken, signInPending } from '@/lib/api'
import { Loading } from './loading'

// The bot's WhatsApp link (docs/trd/agent.md#dashboard). Nothing here presses start by itself. The QR code's text is a
// password: it is held in this component only, and never written to the page, the address, storage or a log.

const FAST_MS = 2_000
const SLOW_MS = 10_000

/** What `GET /api/phone` answers (`LinkState` in src/group/clients.ts). */
type View = {
  state: 'not_linked' | 'waiting_for_scan' | 'connected' | 'disconnected' | 'refused' | 'stopped'
  qr?: string
  qrExpiresAt?: string
  reason?: string
  since: string
}
type LinkState = View | { state: 'unsupported' }
/** What the page keeps of an answer. The QR code is held apart, so it can be dropped at once. */
type Status = { state: 'unsupported' } | Omit<View, 'qr' | 'qrExpiresAt'>
/** `until` is on this browser's clock. */
type Code = { text: string; until: number }

const LABELS = {
  not_linked: ['Not Linked', Unlink],
  waiting_for_scan: ['Waiting For Scan', QrCode],
  connected: ['Connected', CircleCheck],
  connecting: ['Connecting', LoaderCircle],
  disconnected: ['Disconnected', Unplug],
  refused: ['Refused By WhatsApp', Ban],
  stopped: ['Stopped', CircleStop]
} as const

const WHY: Record<string, string> = {
  'not_linked:qr_expired': 'The code ran out.',
  'disconnected:too_many_drops': 'The connection dropped too many times.',
  'disconnected:too_many_attempts': 'Too many tries did not hold a connection.',
  'disconnected:attempt_not_counted': 'The last try could not be recorded, so none was made.',
  'stopped:stop_file_unreadable': 'The saved state could not be read, so the bot stays offline.'
}
const UNLINKED = 'This phone is no longer linked. Trying again shows a new code.'
const UNUSED = 'The saved link could not be used. Trying again uses it once more, or shows a new code.'
const CAUTION =
  "First open WhatsApp on the bot's phone and read its notice. Do not try again and again: WhatsApp can restrict the number."
const UNSAVED = 'The stop could not be saved. After a restart the bot may connect again.'

const refusal = (reason: string | undefined) =>
  reason === 'logged_out' ? UNLINKED : reason === 'session_not_paired' ? UNUSED : CAUTION

function sentences({ state, reason }: Exclude<Status, { state: 'unsupported' }>): string[] {
  const why = state === 'refused' ? refusal(reason) : WHY[`${state}:${reason}`]
  if (reason !== 'stop_not_saved') return why ? [why] : []
  return state === 'refused' ? [UNSAVED, CAUTION] : [UNSAVED]
}

const connecting = (status: Status | null) => status?.state === 'disconnected' && !status.reason

/** Null when the token was refused: a press is never sent a second time by itself. */
async function ask(
  action?: 'start' | 'stop',
  since?: string
): Promise<{ answer: LinkState; serverNow: number } | 'changed' | null> {
  await signInPending()
  const asked = Date.now()
  const response = await fetch('/api/phone' + (action ? '/' + action : ''), {
    method: action ? 'POST' : 'GET',
    headers: { ...authHeaders(), ...(action ? { 'content-type': 'application/json' } : {}) },
    ...(action ? { body: JSON.stringify({ since }) } : {}),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000)
  })
  if (response.status === 401) return null
  if (action && response.status === 409) return 'changed'
  if (!response.ok) throw new Error('phone')
  const answer = (await response.json()) as LinkState
  if (typeof answer?.state !== 'string') throw new Error('phone')
  // The code's end is on the host's clock, and this browser's may differ. The header has whole seconds and the answer
  // took a while, so count late: a code may go a moment early, never stay too long.
  const sent = Date.parse(response.headers.get('date') ?? '')
  return { answer, serverNow: sent ? sent + 999 + (Date.now() - asked) : Date.now() }
}

function QrImage({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { size, data } = encode(text, { border: 4 })
    const path = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('')
    return { size, path }
  }, [text])
  return (
    <svg
      className="agent-qr"
      role="img"
      aria-label="QR code to link the bot's phone"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}

export default function AgentPhone() {
  const [status, setStatus] = useState<Status | null>(null)
  const [code, setCode] = useState<Code | null>(null)
  const [now, setNow] = useState(Date.now)
  const [failed, setFailed] = useState(false)
  const [pressing, setPressing] = useState(false)
  const [notDone, setNotDone] = useState(false)
  const poll = useRef({
    alive: false,
    reading: false,
    pressing: false,
    /** A press moves this on, so a read that began before it is thrown away. */
    epoch: 0,
    wait: SLOW_MS,
    timer: undefined as number | undefined
  })

  const show = useCallback((answer: LinkState, serverNow: number) => {
    let next: Code | null = null
    if (answer.state === 'unsupported') setStatus(answer)
    else {
      const { qr, qrExpiresAt, ...rest } = answer
      if (rest.state === 'waiting_for_scan' && qr) {
        const left = Date.parse(qrExpiresAt ?? '') - serverNow
        if (left > 0) next = { text: qr, until: Date.now() + left }
      }
      setStatus(rest)
      poll.current.wait = rest.state === 'waiting_for_scan' || connecting(rest) ? FAST_MS : SLOW_MS
    }
    setNow(Date.now())
    setCode(next)
    setFailed(false)
  }, [])

  /** One read, then the next one's timer. Never two at once, and none for a hidden tab. */
  const read = useCallback(async () => {
    const at = poll.current
    window.clearTimeout(at.timer)
    if (!at.alive || at.reading || at.pressing || document.hidden) return
    at.reading = true
    const epoch = at.epoch
    const current = () => at.alive && epoch === at.epoch
    try {
      const result = await ask()
      if (!current()) return
      if (result && result !== 'changed') show(result.answer, result.serverNow)
      else {
        setCode(null)
        await requestToken()
        // Read again at once, with the new token.
        at.epoch++
      }
    } catch {
      if (!current()) return
      setCode(null)
      setFailed(true)
    } finally {
      at.reading = false
      window.clearTimeout(at.timer)
      if (at.alive && !at.pressing) at.timer = window.setTimeout(() => void read(), current() ? at.wait : 0)
    }
  }, [show])

  /** `since` names the state the owner pressed on. If the bridge has moved on, nothing is done and the page catches up. */
  async function press(action: 'start' | 'stop', since?: string) {
    const at = poll.current
    if (at.pressing) return
    at.pressing = true
    // Leaving the tab moves it on too: an answer that comes then must not bring a code back.
    const epoch = ++at.epoch
    window.clearTimeout(at.timer)
    wantFocus.current = true
    setPressing(true)
    setNotDone(false)
    setCode(null)
    try {
      const result = await ask(action, since)
      if (!result) throw new Error('phone')
      if (at.alive && epoch === at.epoch && result !== 'changed') show(result.answer, result.serverNow)
    } catch {
      if (at.alive) setNotDone(true)
    }
    at.pressing = false
    if (!at.alive) return
    setPressing(false)
    // The true state, at once.
    void read()
  }

  useEffect(() => {
    const at = poll.current
    at.alive = true
    void read()
    // Out of sight nothing is read, so nobody would know that the code was scanned. A page kept for the Back button must
    // not come back with it either.
    const leave = () => {
      at.epoch++
      window.clearTimeout(at.timer)
      setCode(null)
    }
    const visibility = () => {
      if (document.hidden) leave()
      else {
        setNow(Date.now())
        void read()
      }
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', leave)
    return () => {
      at.alive = false
      window.clearTimeout(at.timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', leave)
    }
  }, [read])

  useEffect(() => {
    if (!code) return
    const left = code.until - now
    if (left <= 0) return setCode(null)
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(left, 1_000))
    return () => window.clearTimeout(timer)
  }, [code, now])

  // Focus stays in the card when the button that held it goes away. It lands on the state, never on the next button,
  // so a repeated Enter presses nothing.
  const heading = useRef<HTMLHeadingElement>(null)
  const reload = useRef<HTMLButtonElement>(null)
  const wantFocus = useRef(false)
  const shown = status && status.state !== 'unsupported' ? status : null
  const key = shown ? (connecting(shown) ? 'connecting' : shown.state) : null
  useLayoutEffect(() => {
    if (pressing || !wantFocus.current) return
    if (document.activeElement === document.body) (heading.current ?? reload.current)?.focus()
  }, [key, shown?.reason, pressing, failed])

  // A press whose answer was lost may still have worked. The state then changes, and the message is no longer true.
  useEffect(() => setNotDone(false), [key, shown?.since])

  if (!status && !failed) return <Loading layout="cards">Loading Phone…</Loading>

  const [label, Mark] = key ? LABELS[key] : ['', Info]
  /** A second click of a double click may land on the button that replaced the first. */
  const once = (action: 'start' | 'stop') => (event: { detail: number }) => {
    if (event.detail <= 1) void press(action, shown?.since)
  }
  const stop = (
    // Keyed by what it does: a dialog left open over a changed state closes, and cannot do something else.
    <ConfirmAction
      key="stop"
      label="Stop"
      question="Stop?"
      warning="The bot stops answering in both groups until you press Try Again."
      size="md"
      disabled={pressing}
      onConfirm={() => press('stop')}
    />
  )
  const action = !shown ? null : shown.state === 'connected' || connecting(shown) ? (
    stop
  ) : shown.state === 'waiting_for_scan' ? (
    <Button key="cancel" disabled={pressing} onClick={once('stop')}>
      Cancel
    </Button>
  ) : shown.state === 'refused' ? (
    <ConfirmAction
      key={`retry-${shown.reason}`}
      label="Try Again"
      question="Try Again?"
      warning={refusal(shown.reason)}
      size="md"
      disabled={pressing}
      onConfirm={() => press('start', shown.since)}
    />
  ) : (
    <Button key={shown.state} variant="primary" disabled={pressing} onClick={once('start')}>
      {shown.state === 'not_linked' ? 'Link' : 'Try Again'}
    </Button>
  )

  return (
    <section
      className="dashboard-pane agent-phone"
      aria-label="Phone link"
      onFocus={() => (wantFocus.current = true)}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) wantFocus.current = false
      }}
    >
      {notDone && (
        <div className="agent-inline-alert" role="alert">
          <p>Not done. Try again.</p>
        </div>
      )}
      {failed ? (
        <div className="agent-inline-alert" role="alert">
          <p>Phone unavailable.</p>
          <Button ref={reload} size="sm" onClick={() => void read()}>
            Reload
          </Button>
        </div>
      ) : status?.state === 'unsupported' ? (
        <div className="agent-phone-state">
          <Info aria-hidden="true" />
          <p>This bot's phone is linked on its host. This page works after the move to the new setup.</p>
        </div>
      ) : (
        shown && (
          <>
            <div className="agent-phone-state" data-state={key}>
              <Mark aria-hidden="true" />
              <div role="status">
                <h2 ref={heading} tabIndex={-1} className="dashboard-pane-title">
                  {label}
                </h2>
                {sentences(shown).map((sentence) => (
                  <p key={sentence}>{sentence}</p>
                ))}
              </div>
            </div>
            <p className="agent-inline-note">
              Since{' '}
              <time dateTime={shown.since}>
                {new Date(shown.since).toLocaleString('en-GB', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </time>
            </p>
            {shown.state === 'waiting_for_scan' && !pressing && (
              <div className="agent-phone-code">
                <p>On the bot's phone, open WhatsApp, Linked Devices, Link A Device.</p>
                {code ? (
                  <>
                    <QrImage text={code.text} />
                    <p className="agent-inline-note tnum">
                      This code has {Math.max(1, Math.ceil((code.until - now) / 1000))} seconds left.
                    </p>
                  </>
                ) : (
                  <p className="agent-inline-note">A new code is coming.</p>
                )}
              </div>
            )}
            <div>{action}</div>
          </>
        )
      )}
    </section>
  )
}

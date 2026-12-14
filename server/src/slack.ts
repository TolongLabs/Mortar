import type { Database } from '../db'
import type { createActions } from './assistant/actions'
import { post, scrub, actionMessage, interact } from './slack-interactions'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { profileFor } from '@mortar/core'
import type { createAssistant } from './assistant'
import { MAX_QUESTION_CHARS } from './assistant/guardrails'
import { error, json } from './util'

export interface SlackOptions {
  signingSecret: string
  botToken: string
}

export type SlackFetch = (url: string, init: RequestInit) => Promise<Response>
type AnswerAs = ReturnType<typeof createAssistant>['answerAs']
const MORTAR = { ...profileFor('manager')!, name: 'Mortar' }
const MAX_BODY_BYTES = 64 * 1024
const EVENT_TTL_MS = 10 * 60_000
const MAX_EVENTS = 5_000
const UNAVAILABLE = 'Mortar could not answer right now. Try again in a minute.'
const HELP = 'Ask a question, for example: /mortar Which bookings are stalled over 10 days?'

export async function testSlack(botToken: string, fetchImpl: SlackFetch = fetch) {
  try {
    const response = await post(fetchImpl, 'https://slack.com/api/auth.test', {}, botToken)
    const result = (await response.json()) as { ok: boolean; team: string; user: string; error: string }
    if (response.ok && result.ok) return { ok: true, team: result.team, bot: result.user }
    const rejected = ['invalid_auth', 'not_authed', 'account_inactive'].includes(result.error)
    return { ok: false, message: rejected ? 'Slack did not accept the bot token.' : 'Slack refused the test.' }
  } catch {
    return { ok: false, message: 'Could not reach Slack. Try again.' }
  }
}

async function signedBody(req: Request, secret: string, now: number): Promise<string | Response> {
  const reader = req.body?.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > MAX_BODY_BYTES) {
          void reader.cancel().catch(() => undefined)
          return error(413, 'request too large')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
  }
  const timestamp = req.headers.get('x-slack-request-timestamp')
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300)
    return error(401, 'stale request')
  const raw = Buffer.concat(chunks, bytes)
  const digest = createHmac('sha256', secret).update(`v0:${timestamp}:`).update(raw).digest('hex')
  const expected = Buffer.from(`v0=${digest}`)
  const signature = Buffer.from(req.headers.get('x-slack-signature') ?? '')
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return error(401, 'bad signature')
  return raw.toString('utf8')
}

function question(text: string) {
  return text
    .replace(/<@U[A-Za-z0-9]+>/g, '')
    .trim()
    .slice(0, MAX_QUESTION_CHARS)
}

export function createSlackRoute(
  resolve: () => Promise<SlackOptions | null>,
  answerAs: AnswerAs,
  now: () => Date,
  fetchImpl: SlackFetch = fetch,
  links?: Database['slackLinks'],
  actions?: ReturnType<typeof createActions>
) {
  const seen = new Map<string, number>()
  function duplicate(id: string, at: number) {
    for (const [key, time] of seen) {
      if (time > at - EVENT_TTL_MS) break
      seen.delete(key)
    }
    if (seen.has(id)) return true
    seen.set(id, at)
    if (seen.size > MAX_EVENTS) seen.delete(seen.keys().next().value!)
    return false
  }

  function respond(
    team: string,
    member: string,
    prompt: string,
    send: (message: { text: string; blocks?: unknown[] }) => Promise<void>
  ) {
    async function answer() {
      if (!prompt) return { text: HELP }
      const id = team && member && links ? (await links.list())[member] : undefined
      const actor = id ? profileFor(id) : null
      const result = actor
        ? await answerAs(MORTAR, prompt, `slack:${team}`, {
            actor,
            channel: 'slack',
            conversation: `${team}:${member}`
          })
        : await answerAs(MORTAR, prompt, `slack:${team}`)
      if ('busy' in result) return { text: 'Mortar is busy. Try again in a minute.' }
      if ('unavailable' in result) return { text: UNAVAILABLE }
      if (actor && result.actions?.length) return actionMessage(result.answer, result.actions)
      const hint = actor ? '' : '\nTo make changes from Slack, ask a Manager to link your Slack account.'
      return { text: `${scrub(result.answer)}\n_From Mortar data. Nothing in Mortar was changed._` + hint }
    }
    const fallback = (log: string) => {
      console.error(log)
      return send({ text: UNAVAILABLE })
    }
    void answer()
      .then(
        (message) => send(message).catch(() => fallback('slack: delivery failed')),
        () => fallback('slack: answer failed')
      )
      .catch(() => console.error('slack: delivery failed'))
  }

  return async (req: Request): Promise<Response> => {
    const options = await resolve()
    if (!options) return error(404, `no route POST ${new URL(req.url).pathname}`)
    const { signingSecret, botToken } = options
    const at = now().getTime()
    const raw = await signedBody(req, signingSecret, at)
    if (raw instanceof Response) return raw
    if (new URL(req.url).pathname === '/api/slack/interactions') return interact(raw, fetchImpl, links, actions)
    if (req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(raw)
      if (form.get('command') !== '/mortar') return json({})
      // A captured signed request can be replayed for five minutes; answer each trigger once.
      if (duplicate(`command:${form.get('trigger_id') ?? raw}`, at)) return json({})
      const prompt = question(form.get('text') ?? '')
      const url = form.get('response_url')
      if (prompt && url?.startsWith('https://hooks.slack.com/')) {
        respond(form.get('team_id') ?? '', form.get('user_id') ?? '', prompt, async (message) => {
          const response = await post(fetchImpl, url, { response_type: 'ephemeral', ...message })
          if (!response.ok) throw new Error('delivery')
        })
      }
      return json({ response_type: 'ephemeral', text: prompt ? 'Working on it.' : HELP })
    }

    const payload = JSON.parse(raw)
    if (payload.type === 'url_verification') return json({ challenge: payload.challenge })
    if (payload.type !== 'event_callback' || !payload.event_id || duplicate(payload.event_id, at)) return json({})
    const event = payload.event
    if (
      !event ||
      event.bot_id ||
      event.subtype ||
      payload.authorizations?.some(
        (auth: { is_bot: boolean; user_id: string }) => auth.is_bot && auth.user_id === event.user
      )
    )
      return json({})
    const mention = event.type === 'app_mention'
    if (!mention && !(event.type === 'message' && event.channel_type === 'im')) return json({})
    const thread_ts = mention ? event.thread_ts || event.ts : undefined
    const channel = event.channel
    const prompt = question(event.text ?? '')
    respond(payload.team_id, event.user, prompt, async (message) => {
      const response = await post(
        fetchImpl,
        'https://slack.com/api/chat.postMessage',
        { channel, ...message, thread_ts },
        botToken
      )
      if (!response.ok || !((await response.json()) as { ok: boolean }).ok) throw new Error('delivery')
    })
    return json({})
  }
}

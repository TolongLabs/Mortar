import { profileFor } from '@mortar/core'
import type { Database } from '../db'
import type { AssistantAction, createActions } from './assistant/actions'
import type { SlackFetch } from './slack'
import { error, json } from './util'

export function post(fetchImpl: SlackFetch, url: string, body: object, token?: string) {
  return fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    redirect: 'error'
  })
}

export function scrub(answer: string) {
  return answer
    .replace(/\[([^\]]+)\]\(\/bookings\/[^)]*\)/g, '$1')
    .replace(/(?<![0-9])\d{6}[\s-]?\d{2}[\s-]?\d{4}(?![0-9])/g, '[IC hidden]')
    .replace(/(?<![0-9])\(?(?:\+?60|0)[\s().-]*\(?\d{1,2}\)?[\s().-]*\d{3,4}[\s().-]*\d{4}(?![0-9])/g, '[phone hidden]')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

const cardTails = new Map<string, Promise<void>>()
const cardBlocks = new Map<string, unknown[]>()

function ephemeral(text: string) {
  return { response_type: 'ephemeral', replace_original: false, text: scrub(text) }
}

function cloneBlocks(blocks: unknown[]) {
  return JSON.parse(JSON.stringify(blocks)) as unknown[]
}

function section(text: string) {
  return { type: 'section', text: { type: 'mrkdwn', text: scrub(text).slice(0, 3000) } }
}

export function actionMessage(answer: string, actions: AssistantAction[]) {
  const footer = '_From Mortar data. Changes run only when the person who asked approves them._'
  return {
    text: scrub(answer) + '\n' + footer,
    blocks: [
      section(answer),
      ...actions.flatMap(({ id, summary }) => [
        section('Mortar wants to: ' + summary),
        {
          type: 'actions',
          elements: ['Approve', 'Cancel'].map((label) => ({
            type: 'button',
            action_id: label.toLowerCase(),
            value: id,
            text: { type: 'plain_text', text: label },
            ...(label === 'Approve' ? { style: 'primary' } : {})
          }))
        }
      ]),
      section(footer)
    ]
  }
}

export function interact(
  raw: string,
  fetchImpl: SlackFetch,
  links: Database['slackLinks'],
  actions?: ReturnType<typeof createActions>
) {
  let payload
  try {
    payload = JSON.parse(new URLSearchParams(raw).get('payload') ?? '')
  } catch {
    return error(400, 'Invalid Slack payload.')
  }
  const blocks = payload?.message?.blocks
  const click = payload?.actions?.[0]
  const url = payload?.response_url
  const member = payload?.user?.id
  const team = payload?.team?.id
  if (
    payload?.type !== 'block_actions' ||
    !['approve', 'cancel'].includes(click?.action_id) ||
    typeof click.value !== 'string' ||
    typeof member !== 'string' ||
    !member ||
    typeof team !== 'string' ||
    !team ||
    typeof url !== 'string' ||
    !url.startsWith('https://hooks.slack.com/')
  )
    return error(400, 'Invalid Slack action.')
  const channelId = typeof payload?.channel?.id === 'string' ? payload.channel.id : ''
  const messageTs = typeof payload?.message?.ts === 'string' ? payload.message.ts : ''
  const cardKey = `${team}:${channelId}:${messageTs || url}`
  async function decide(): Promise<Record<string, unknown>> {
    let owner: Awaited<ReturnType<NonNullable<Database['slackLinks']>['requester']>>
    try {
      owner = await links?.requester(click.value)
    } catch {
      return ephemeral('Could not run this action.')
    }
    if (!owner || !actions || !links) return ephemeral('Action not found.')
    const actor = profileFor(owner.requestedBy)
    const conversation = `${team}:${member}`
    let linked: string | undefined
    try {
      linked = (await links.list())[member]
    } catch {
      return ephemeral('Could not run this action.')
    }
    if (!actor || owner.conversation !== conversation || linked !== actor.id)
      return ephemeral(`Only ${actor?.name ?? 'the requester'} can approve this.`)
    const approve = click.action_id === 'approve'
    const response = await (approve ? actions.approve : actions.cancel)(click.value, actor, conversation)
    const failure = response.ok ? null : ((await response.json()) as { error: string; code?: string })
    const result = failure?.error ?? (approve ? `Done, approved by ${actor.name}` : 'Cancelled.')
    const text = scrub(result)
    if (failure?.code === 'already_decided') return ephemeral(result)
    const stored = cardBlocks.get(cardKey)
    const source = stored ?? (Array.isArray(blocks) ? blocks : [])
    const multi = source.filter((b: { type?: string }) => b.type === 'actions').length > 1 || stored !== undefined
    if (source.length && multi) {
      const rendered = cloneBlocks(source) as Array<{
        type?: string
        elements?: Array<{ value: string }>
        text?: { type?: string; text?: string }
      }>
      const index = rendered.findIndex(
        (b) => b.type === 'actions' && b.elements?.some((el) => el.value === click.value)
      )
      if (index > 0) {
        rendered.splice(index - 1, 2, section(result))
        for (const block of rendered) {
          if (block.type === 'section' && block.text?.type === 'mrkdwn' && typeof block.text.text === 'string') {
            block.text.text = scrub(block.text.text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
          }
        }
        return { replace_original: true, text, blocks: rendered }
      }
    }
    return { replace_original: true, text }
  }
  const prior = cardTails.get(cardKey) ?? Promise.resolve()
  const run = prior.then(async () => {
    const message: Record<string, unknown> = await decide().catch(() => ephemeral('Could not run this action.'))
    const result = await post(fetchImpl, url, message)
    if (!result.ok) throw new Error('delivery')
    if (Array.isArray(message.blocks)) {
      if (message.blocks.some((b: { type?: string }) => b.type === 'actions'))
        cardBlocks.set(cardKey, cloneBlocks(message.blocks))
      else cardBlocks.delete(cardKey)
    }
  })
  const tail: Promise<void> = run
    .catch(() => console.error('slack: interaction delivery failed'))
    .then(() => {
      if (cardTails.get(cardKey) === tail) cardTails.delete(cardKey)
    })
  cardTails.set(cardKey, tail)
  return json({})
}

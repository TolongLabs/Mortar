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
    .replace(/\b\d{6}[\s-]?\d{2}[\s-]?\d{4}\b/g, '[IC hidden]')
    .replace(/(?:\+?60|\b0)[\s-]?\d{1,2}[\s-]?\d{3,4}[\s-]?\d{4}\b/g, '[phone hidden]')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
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
  async function decide() {
    const owner = await links?.requester(click.value)
    if (!owner || !actions || !links) return { text: 'Action not found.', replace_original: true }
    const actor = profileFor(owner.requestedBy)
    const conversation = `${team}:${member}`
    if (!actor || owner.conversation !== conversation || (await links.list())[member] !== actor.id)
      return {
        response_type: 'ephemeral',
        replace_original: false,
        text: scrub(`Only ${actor?.name ?? 'the requester'} can approve this.`)
      }
    const approve = click.action_id === 'approve'
    const response = await (approve ? actions.approve : actions.cancel)(click.value, actor, conversation)
    const failure = response.ok ? null : ((await response.json()) as { error: string; code?: string })
    const result = failure?.error ?? (approve ? `Done, approved by ${actor.name}` : 'Cancelled.')
    const text = scrub(result)
    if (failure?.code === 'already_decided') return { response_type: 'ephemeral', replace_original: false, text }
    if (Array.isArray(blocks) && blocks.filter((b) => b.type === 'actions').length > 1) {
      const index = blocks.findIndex(
        (b) => b.type === 'actions' && b.elements?.some((el: { value: string }) => el.value === click.value)
      )
      if (index > 0) {
        blocks.splice(index - 1, 2, section(result))
        for (const block of blocks) {
          if (block.type === 'section' && block.text?.type === 'mrkdwn') {
            block.text.text = scrub(block.text.text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
          }
        }
        return { replace_original: true, text, blocks }
      }
    }
    return { replace_original: true, text }
  }
  void decide()
    .catch(() => ({ replace_original: true, text: 'Could not run this action.' }))
    .then(async (message) => {
      const result = await post(fetchImpl, url, message)
      if (!result.ok) throw new Error('delivery')
    })
    .catch(() => console.error('slack: interaction delivery failed'))
  return json({})
}

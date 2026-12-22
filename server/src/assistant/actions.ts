import type { StaffProfile, Snapshot } from '@mortar/core'
import { scopeSnapshot, canManageTaskStatus, ownerName, todayInMalaysia } from '@mortar/core'
import type { Database, ActionRecord, ActionScope } from '../../db/index'
import { error, json, isString, isIsoDate, isOneOf } from '../util'
import { isPendingProposal, NEXT_ACTIONS, OWNER_ROLES } from './tools'

export interface WriteContext {
  actor: StaffProfile
  channel: ActionScope['channel']
  conversation: string
}

export interface AssistantAction {
  id: string
  bookingId: string
  summary: string
  expiresAt: string
  /** What the page's card shows, from the same scoped record as the summary. */
  title: string
  kind?: ActionRecord['kind']
  owner?: string
  dueOn?: string
}

/** What the card reads beside its booking. */
type Card = Pick<AssistantAction, 'title' | 'owner' | 'dueOn'>

export interface ActionTurn {
  actions: AssistantAction[]
  propose(name: string, input: Record<string, unknown>): Promise<AssistantAction | string>
  /** Cancels the rows this turn inserted that still wait, for a question the person stopped. */
  withdraw(): Promise<void>
  close(): void
}

type Dispatch = (
  method: 'POST' | 'PATCH',
  pattern: '/api/tasks' | '/api/tasks/:id' | '/api/events/:id/review',
  id: string,
  data: Record<string, string>,
  profile: StaffProfile
) => Promise<Response>
const TTL = 10 * 60 * 1000

/** The masker can take digits inside an id for an IC and give them back parted another way. */
const sameId = (id: string, written: unknown) =>
  isString(written) && id.replace(/[\s-]/g, '') === written.replace(/[\s-]/g, '')

const shortDate = (date: string) =>
  new Date(date)
    .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .replace('Sept', 'Sep')

const taskSummary = (title: string, owner: string, bookingId: string, dueOn: string) =>
  `Add task "${title}" for ${owner} on ${bookingId}, due ${shortDate(dueOn)}`

/** `spa_appointment_set` as a card heading. */
const titled = (kind: string) =>
  kind
    .split('_')
    .map((w) => (['spa', 'lo', 'epf', 'ic'].includes(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')

function proposal(
  name: string,
  input: Record<string, unknown>,
  snapshot: Snapshot,
  actor: StaffProfile
): (Pick<ActionRecord, 'kind' | 'args' | 'bookingId'> & { summary: string; card: Card }) | null {
  if (name === 'propose_add_task') {
    const { bookingId, title, action, ownerRole, dueOn } = input
    const booking = snapshot.bookings.find((b) => b.id === bookingId)
    if (
      !booking ||
      !isString(title) ||
      title.length > 300 ||
      // Its card would read as completing a task that is already there.
      /^[^\p{L}\p{N}]*complete[^\p{L}\p{N}]*:/iu.test(title.normalize('NFKC')) ||
      !isIsoDate(dueOn) ||
      !isOneOf(action, NEXT_ACTIONS) ||
      !isOneOf(ownerRole, OWNER_ROLES) ||
      'managerFlaggedBy' in input
    )
      return null
    // The model picks the desk; Mortar names its person, so the task reaches someone's list.
    const owner = ownerName(ownerRole, booking)
    return {
      kind: name,
      bookingId: booking.id,
      args: { bookingId: booking.id, title, action, ownerRole, ownerName: owner, dueOn },
      summary: taskSummary(title, owner, booking.id, dueOn),
      card: { title, owner, dueOn }
    }
  }
  if (name === 'propose_complete_task') {
    const task = snapshot.tasks.find((t) => sameId(t.id, input.taskId))
    if (!task || task.status !== 'open' || !canManageTaskStatus(task, actor)) return null
    return {
      kind: name,
      bookingId: task.bookingId,
      args: { taskId: task.id },
      summary: `Complete task "${task.title}" on ${task.bookingId}`,
      card: { title: `Complete: ${task.title}`, owner: task.ownerName, dueOn: task.dueOn }
    }
  }
  if (name === 'propose_review_update') {
    const { decision, appointmentOn } = input
    const event = snapshot.events.find((e) => sameId(e.id, input.eventId))
    if (!event || !isPendingProposal(event) || !isOneOf(decision, ['confirm', 'dismiss'])) return null
    const args: Record<string, string> = { eventId: event.id, decision }
    if (event.kind === 'spa_appointment_set' && decision === 'confirm') {
      const booking = snapshot.bookings.find((b) => b.id === event.bookingId)
      if (!booking || !isIsoDate(appointmentOn) || appointmentOn < booking.bookingDate) return null
      args.appointmentOn = appointmentOn
    } else if (appointmentOn !== undefined) return null
    // Two banks can each have the same update waiting on one booking.
    const bank = snapshot.applications.find((a) => a.id === event.applicationId)?.bank
    return {
      kind: name,
      bookingId: event.bookingId,
      args,
      summary: `${decision === 'confirm' ? 'Confirm' : 'Dismiss'} ${event.kind.replace(/_/g, ' ')} (${event.id}) on ${event.bookingId}${args.appointmentOn ? ' for ' + args.appointmentOn : ''}`,
      card: {
        title: `${decision === 'confirm' ? 'Confirm' : 'Dismiss'} ${titled(event.kind)}${bank ? ', ' + bank : ''}${args.appointmentOn ? ' For ' + shortDate(args.appointmentOn) : ''}`
      }
    }
  }
  return null
}

export function createActions(db: Database, now: () => Date, dispatch: Dispatch) {
  // A slow model response must not revive an earlier turn after the next question.
  const active = new Map<string, Promise<void>>()
  async function begin({ actor, channel, conversation }: WriteContext, stop?: AbortSignal): Promise<ActionTurn> {
    const scope = { requestedBy: actor.id, channel, conversation }
    const key = JSON.stringify(scope)
    const previous = active.get(key)
    let current = Promise.resolve(previous).then(() => db.actions.expire(scope, now()))
    active.set(key, current)
    const close = () => {
      if (active.get(key) === current) active.delete(key)
    }
    try {
      await current
    } catch (e) {
      close()
      throw e
    }
    const actions: AssistantAction[] = []
    async function propose(name: string, input: Record<string, unknown>) {
      if (actions.length >= 3) return 'Limit of three proposals reached. No change made.'
      const snapshot = scopeSnapshot(await db.snapshot(), actor)
      if (stop?.aborted) return 'Stopped. No change made.'
      const info = proposal(name, input, snapshot, actor)
      if (!info || !snapshot.bookings.some((b) => b.id === info.bookingId))
        return 'Invalid or unavailable action. No change made.'
      if (active.get(key) !== current) return 'Turn expired. No change made.'
      const createdAt = now()
      const id = crypto.randomUUID()
      const { summary, card, ...record } = info
      current = db.actions.insert({ ...scope, ...record, id, createdAt })
      active.set(key, current)
      await current
      const action = {
        id,
        bookingId: info.bookingId,
        kind: info.kind,
        summary,
        ...card,
        expiresAt: new Date(createdAt.getTime() + TTL).toISOString()
      }
      actions.push(action)
      return action
    }
    async function withdraw() {
      const time = now()
      const cutoff = new Date(time.getTime() - TTL)
      const slack = channel === 'slack' ? conversation : undefined
      await Promise.all(actions.map(({ id }) => db.actions.decide(id, actor.id, 'cancelled', time, cutoff, slack)))
    }
    return { actions, propose, withdraw, close }
  }

  async function setDueOn(id: string, actor: StaffProfile, dueOn: unknown) {
    if (!isIsoDate(dueOn)) return error(400, 'Choose a valid due date.')
    const time = now()
    if (dueOn < todayInMalaysia(time)) return error(400, 'Due date must be today or later.')
    const row = await db.actions.setDueOn(id, actor.id, dueOn, new Date(time.getTime() - TTL))
    if (row.status === 'missing') return error(404, 'Action not found.')
    if (row.status === 'forbidden') return error(403, 'Only the requester can change this action.')
    if (row.status === 'wrong_kind') return error(400, 'Only a new task can change its due date.')
    if (row.status === 'expired') return error(410, 'This action expired. Ask again.')
    if (row.status !== 'updated')
      return json({ error: 'This action was already decided.', code: 'already_decided' }, 409)
    const { args } = row
    return json({ dueOn: args.dueOn, summary: taskSummary(args.title, args.ownerName, args.bookingId, args.dueOn) })
  }

  async function decide(
    id: string,
    actor: StaffProfile,
    decision: 'approved' | 'cancelled',
    slackConversation?: string,
    /** The due date on the card the person approved. */
    shownDue?: string
  ) {
    const time = now()
    const row = await db.actions.decide(
      id,
      actor.id,
      decision,
      time,
      new Date(time.getTime() - TTL),
      slackConversation,
      ...(shownDue === undefined ? [] : [shownDue])
    )
    if (row.status === 'missing') return error(404, 'Action not found.')
    if (row.status === 'forbidden') return error(403, 'Only the requester can decide this action.')
    if (row.status === 'expired') return error(410, 'This action expired. Ask again.')
    if (row.status === 'changed') return error(409, 'The due date changed. Ask again.')
    if (!('kind' in row)) return json({ error: 'This action was already decided.', code: 'already_decided' }, 409)
    if (row.status === 'cancelled') return json({ status: 'cancelled' })
    const { kind, args } = row
    let response: Response
    let result: string
    try {
      if (kind === 'propose_add_task')
        response = await dispatch('POST', '/api/tasks', '', { ...args, origin: 'staff' }, actor)
      else if (kind === 'propose_complete_task')
        response = await dispatch('PATCH', '/api/tasks/:id', args.taskId, { status: 'done' }, actor)
      else
        response = await dispatch(
          'POST',
          '/api/events/:id/review',
          args.eventId,
          {
            decision: args.decision,
            reviewer: actor.name,
            ...(args.appointmentOn ? { appointmentOn: args.appointmentOn } : {})
          },
          actor
        )
      const body = (await response.clone().json()) as { id?: string; error?: string }
      result = response.ok ? (body.id ?? 'Done') : (body.error ?? 'Action failed.')
    } catch {
      result = 'Could not run this action.'
      response = error(500, result)
    }
    await db.actions.finish(id, response.ok, result)
    return response
  }
  return {
    begin,
    setDueOn,
    approve: (id: string, actor: StaffProfile, conversation?: string, shownDue?: string) =>
      decide(id, actor, 'approved', conversation, shownDue),
    cancel: (id: string, actor: StaffProfile, conversation?: string) => decide(id, actor, 'cancelled', conversation)
  }
}

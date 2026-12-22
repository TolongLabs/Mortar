import {
  ArrowUpRight,
  BookOpen,
  CircleCheck,
  CirclePause,
  LayoutDashboard,
  MessagesSquare,
  Radio,
  Settings
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ConfirmAction, Segmented, Toggle } from '@/components/ui'
import { authHeaders, requestToken } from '@/lib/api'
import { core, type CoreConfigStatus, type CoreHealth } from '@/lib/core'
import { toast, Toaster } from '@/lib/hooks'
import { ConfigGroups, ModelCard } from './deployment-settings'
import { Loading } from './loading'
import { dashboardHref } from './navigation'
import { ActivityCalendar } from './overview-activity'
import type { DeploymentSettings } from '../../../src/config/dashboard-types'
import './overview.css'
import './deployment-settings.css'
import './agent.css'

// The dashboard's pages for the two Mortar children (docs/trd/agent.md#dashboard). The shell, theme and components
// are the owner dashboard's own.

type Scope = 'external' | 'internal'
const scopeKey = 'mortar-agent-scope'

export function agentScope(): Scope {
  try {
    return localStorage.getItem(scopeKey) === 'internal' ? 'internal' : 'external'
  } catch {
    return 'external'
  }
}

export const agentDestinations = [
  { key: 'overview', label: 'Overview', href: dashboardHref('overview'), Icon: LayoutDashboard },
  { key: 'chats', label: 'Chats', href: dashboardHref('chats'), Icon: MessagesSquare },
  { key: 'memory', label: 'Memory', href: dashboardHref('memory'), Icon: BookOpen },
  { key: 'system', label: 'System', href: dashboardHref('system'), Icon: Settings }
]

export function agentTitle(path: string): string | undefined {
  if (path === 'system/appearance') return 'Appearance'
  return agentDestinations.find(({ key }) => key === path.split('/')[0])?.label
}

export function ScopeSwitch() {
  return (
    <div role="group" aria-label="Scope">
      <Segmented<Scope>
        value={agentScope()}
        options={['external', 'internal']}
        labels={{ external: 'External', internal: 'Internal' }}
        onChange={(scope) => {
          try {
            localStorage.setItem(scopeKey, scope)
          } catch {
            return
          }
          // Every open view reads from the other child, so the page starts again.
          location.reload()
        }}
      />
    </div>
  )
}

interface AgentGroup {
  chat: string
  scope: Scope
  about: string
  muted: boolean
  members: { role: string; name: string | null; ids: string[] }[]
  commands: { name: string; staffOnly: boolean; on: boolean }[]
}
interface Memory {
  items: { id?: string; key?: string; value?: string }[]
  messages: { role: 'user' | 'assistant'; content: string; at: string }[]
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const load = () =>
    fetch('/api/' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: authHeaders(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
  let result = await load()
  if (result.status === 401) {
    await requestToken()
    result = await load()
  }
  if (!result.ok) throw new Error('http_' + result.status)
  return (await result.json()) as T
}

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const reload = useCallback(
    () =>
      load().then(
        (value) => {
          setData(value)
          setFailed(false)
        },
        () => setFailed(true)
      ),
    // Each caller passes a function that never changes meaning while the page is open.
    []
  )
  useEffect(() => void reload(), [reload])
  return { data, failed, reload }
}

const loadGroups = () => call<{ groups: AgentGroup[] }>('gateway/groups').then((body) => body.groups)
const loadServices = () =>
  call<{ services: Record<string, string> }>('gateway/services').then((body) => Object.entries(body.services))
const words = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function AgentView({ path }: { path: string }) {
  if (path === 'overview') return <AgentOverview />
  if (path === 'chats') return <AgentChats />
  if (path === 'memory') return <AgentMemory />
  if (path === 'system' || path === 'system/health') return <AgentHealth />
  if (path === 'system/settings') return <AgentSettings />
  return <p>Page unavailable.</p>
}

function AgentOverview() {
  const services = useLoad(loadServices)
  const groups = useLoad(loadGroups)
  const units = services.data ?? []
  const online = units.filter(([, state]) => state === 'active').length
  return (
    <div className="operations-board agent-board">
      <a
        className="insight insight-health"
        data-tone={!units.length ? 'unknown' : online === units.length ? 'healthy' : 'attention'}
        href={dashboardHref('system/health')}
      >
        <div className="insight-heading">
          <Radio aria-hidden="true" />
          <h2>Service Health</h2>
          <ArrowUpRight aria-hidden="true" />
        </div>
        {services.failed ? (
          <p>Unavailable</p>
        ) : !services.data ? (
          <Loading layout="metric" />
        ) : (
          <>
            <div className="readiness">
              <div className="readiness-ring">
                <svg viewBox="0 0 96 96" aria-hidden="true">
                  <circle cx="48" cy="48" r="40" />
                  <circle
                    cx="48"
                    cy="48"
                    r="40"
                    pathLength="100"
                    strokeDasharray={`${(100 * online) / units.length} 100`}
                  />
                </svg>
                <strong>
                  {online}/{units.length}
                </strong>
              </div>
              <div>
                <strong>{online === units.length ? 'Healthy' : 'Needs Attention'}</strong>
              </div>
            </div>
            <ul className="unit-matrix">
              {units.map(([name, state]) => (
                <li key={name} data-state={state}>
                  {state === 'active' ? <CircleCheck aria-hidden="true" /> : <CirclePause aria-hidden="true" />}
                  <span>
                    {words(name)}
                    <small>{state === 'active' ? 'Online' : 'Down'}</small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </a>
      <a className="insight insight-chats" href={dashboardHref('chats')}>
        <div className="insight-heading">
          <MessagesSquare aria-hidden="true" />
          <h2>Chats</h2>
          <ArrowUpRight aria-hidden="true" />
        </div>
        {groups.failed ? (
          <p>Chats unavailable.</p>
        ) : !groups.data ? (
          <Loading layout="metric" />
        ) : (
          <>
            <div className="insight-count">
              {groups.data.length}
              <span>groups</span>
            </div>
            <div className="chat-legend">
              <strong>{groups.data.filter((group) => !group.muted).length} Active</strong>
              <span>{groups.data.filter((group) => group.muted).length} Muted</span>
            </div>
          </>
        )}
      </a>
      <ActivityCalendar />
    </div>
  )
}

function AgentChats() {
  const groups = useLoad(loadGroups)
  if (groups.failed) return <p role="alert">Chats unavailable.</p>
  if (!groups.data) return <Loading>Loading…</Loading>
  return (
    <div className="agent-chats">
      <Toaster />
      {groups.data.map((group) => (
        <section className="dashboard-pane" key={group.chat} aria-label={words(group.scope) + ' group'}>
          <h2 className="dashboard-pane-title">{words(group.scope)}</h2>
          <dl className="system-facts">
            <dt>{group.scope === 'external' ? 'Booking' : 'Staff profile'}</dt>
            <dd>{group.about}</dd>
            <dt>Replies</dt>
            <dd>{group.muted ? 'Muted' : 'On'}</dd>
          </dl>
          <table className="agent-table">
            <caption>Members</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">WhatsApp</th>
              </tr>
            </thead>
            <tbody>
              {group.members.map((member, index) => (
                <tr key={index}>
                  <td>{member.name ?? '—'}</td>
                  <td>{words(member.role)}</td>
                  <td>{member.ids.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="agent-table">
            <caption>Commands</caption>
            <thead>
              <tr>
                <th scope="col">Command</th>
                <th scope="col">Who</th>
              </tr>
            </thead>
            <tbody>
              {group.commands.map((command) => (
                <tr key={command.name}>
                  <td>
                    <Toggle
                      label={'/' + command.name}
                      checked={command.on}
                      onChange={(on) => {
                        void call('gateway/command', { chat: group.chat, command: command.name, on })
                          .catch(() => toast('Not saved. Try again.', false))
                          .then(groups.reload)
                      }}
                    />
                  </td>
                  <td>{command.staffOnly ? 'Staff' : 'Everyone'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}

const loadMemory = async (): Promise<{ group: AgentGroup | undefined; memory: Memory }> => {
  const [groups, chats] = await Promise.all([loadGroups(), core.chats()])
  const group = groups.find((item) => item.scope === agentScope())
  const chat = chats.chats.find((item) => item.waId === group?.chat)
  if (!chat) return { group, memory: { items: [], messages: [] } }
  return { group, memory: await call<Memory>(`${agentScope()}/memory?chat=${encodeURIComponent(chat.chatId)}`) }
}

function AgentMemory() {
  const { data, failed, reload } = useLoad(loadMemory)
  if (failed) return <p role="alert">Memory unavailable.</p>
  if (!data) return <Loading>Loading…</Loading>
  const { group, memory } = data
  const empty = !memory.items.length && !memory.messages.length
  return (
    <section className="dashboard-pane agent-memory">
      <div className="agent-memory-heading">
        <h2 className="dashboard-pane-title">{group ? group.about : 'No group'}</h2>
        {group && !empty && (
          <ConfirmAction
            label="Forget"
            confirmLabel="Forget"
            question="Clear this chat's memory?"
            warning="Past messages and notes are removed. Mortar's records stay."
            onConfirm={async () => {
              await call('gateway/forget', { chat: group.chat })
              await reload()
            }}
          />
        )}
      </div>
      {empty && <p>Nothing remembered.</p>}
      {memory.items.length > 0 && (
        <ul>
          {memory.items.map((item, index) => (
            <li key={item.id ?? index}>{[item.key, item.value].filter(Boolean).join(': ')}</li>
          ))}
        </ul>
      )}
      <ol className="agent-messages">
        {memory.messages.map((message, index) => (
          <li key={index} data-role={message.role}>
            <small>
              {message.role === 'assistant' ? 'Agent' : 'Group'} · {new Date(message.at).toLocaleString()}
            </small>
            <p>{message.content}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

const loadHealth = async (): Promise<{
  services: [string, string][]
  health: CoreHealth
  config: CoreConfigStatus
}> => {
  const [services, health, config] = await Promise.all([loadServices(), core.health(), core.config()])
  return { services, health, config }
}

function AgentHealth() {
  const services = useLoad(loadServices)
  const child = useLoad(loadHealth)
  return (
    <div className="system-health">
      <section className="dashboard-pane health-services">
        <h2 className="dashboard-pane-title">Service Health</h2>
        {services.failed ? (
          <p role="alert">Service status unavailable.</p>
        ) : !services.data ? (
          <Loading>Loading…</Loading>
        ) : (
          <dl className="system-facts">
            {services.data.flatMap(([name, state]) => [
              <dt key={name}>{words(name)}</dt>,
              <dd key={name + ' state'}>{state === 'active' ? 'Online' : 'Down'}</dd>
            ])}
          </dl>
        )}
      </section>
      <section className="dashboard-pane health-diagnostics">
        <h2 className="dashboard-pane-title">{words(agentScope())} Child</h2>
        {child.failed ? (
          <p role="alert">Child unavailable.</p>
        ) : !child.data ? (
          <Loading>Loading…</Loading>
        ) : (
          <dl className="system-facts">
            <dt>Readiness</dt>
            <dd>{child.data.health.status === 'ready' ? 'Ready' : 'Starting'}</dd>
            <dt>Active turns</dt>
            <dd>{child.data.health.activeTurns}</dd>
            <dt>Model</dt>
            <dd>
              {child.data.health.roles['main']?.breakerOpen
                ? 'Breaker open'
                : child.data.health.roles['main']?.configured
                  ? 'Configured'
                  : 'Not configured'}
            </dd>
            <dt>Running since</dt>
            <dd>{new Date(child.data.config.appliedAt).toLocaleString()}</dd>
          </dl>
        )}
      </section>
    </div>
  )
}

const loadSettings = () => call<DeploymentSettings>(`${agentScope()}/deployment-settings`)

/** The settings a child reads. The other groups belong to features it does not have. */
const used = new Set(['agent', 'llm', 'tools', 'memory', 'turn', 'records', 'storage', 'log'])

function AgentSettings() {
  const { data, failed } = useLoad(loadSettings)
  if (failed) return <p role="alert">Settings unavailable.</p>
  if (!data) return <Loading>Loading…</Loading>
  const groups = Object.fromEntries(Object.entries(data.groups).filter(([name]) => used.has(name)))
  return (
    <div className="core-settings">
      <ModelCard role="Model" model={data.models.main} statusUnavailable={false} statusLoaded />
      <ConfigGroups groups={groups} host={null} save={async () => false} busy={false} />
    </div>
  )
}

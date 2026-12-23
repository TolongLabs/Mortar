import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CirclePause,
  LayoutDashboard,
  MessagesSquare,
  Palette,
  Radio,
  Settings,
  Smartphone
} from 'lucide-react'
import { Fragment, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Button, ConfirmAction, Input, Segmented, Toggle } from '@/components/ui'
import { authHeaders, requestToken, signInPending } from '@/lib/api'
import { core, type CoreConfigStatus, type CoreHealth } from '@/lib/core'
import { toast, Toaster } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { AgentMembers } from './agent-members'
import { ConfigGroups, ModelCard } from './deployment-settings'
import { FormSelect } from './form-select'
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
/** Every change on its way, and whether all of them were saved, so a switch of scope drops none and hides no failure. */
let saves: Promise<boolean> = Promise.resolve(true)
let saving = 0
export function track(save: Promise<boolean>) {
  saves = Promise.all([saving > 0 ? saves : true, save]).then((all) => all.every(Boolean))
  saving += 1
  void save.finally(() => {
    saving -= 1
  })
}

/** Read once: a switch made in another tab must not turn this page's controls to the other group. */
let pageScope: Scope | undefined
export function agentScope(): Scope {
  if (pageScope) return pageScope
  try {
    pageScope = localStorage.getItem(scopeKey) === 'internal' ? 'internal' : 'external'
  } catch {
    pageScope = 'external'
  }
  return pageScope
}

export const agentDestinations = [
  { key: 'overview', label: 'Overview', href: dashboardHref('overview'), Icon: LayoutDashboard },
  { key: 'phone', label: 'Phone', href: dashboardHref('phone'), Icon: Smartphone },
  { key: 'chats', label: 'Chats', href: dashboardHref('chats'), Icon: MessagesSquare },
  { key: 'characters', label: 'Characters', href: dashboardHref('characters'), Icon: Palette },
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
        onChange={async (scope) => {
          // A change that failed keeps the page, and its message, where they are.
          while (saving > 0) if (!(await saves)) return
          // Kept only when the page really goes: the owner may choose to stay with an unsaved edit.
          const keep = () => {
            try {
              localStorage.setItem(scopeKey, scope)
            } catch {
              // The page opens on External, as without storage.
            }
          }
          let asked = false
          const stayed = () => {
            if (asked) {
              window.removeEventListener('pagehide', keep)
              window.removeEventListener('beforeunload', stayed)
            }
            asked = true
          }
          window.addEventListener('pagehide', keep)
          window.addEventListener('beforeunload', stayed)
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
  needsGroup?: boolean
}
interface Memory {
  items: { id?: string; key?: string; value?: string }[]
  messages: { role: 'user' | 'assistant'; content: string; at: string }[]
}

interface OptionEntry {
  key: string
  value: unknown
}
interface OptionsResponse {
  revision: string
  open: OptionEntry[]
  locked: OptionEntry[]
}
interface BookingSummary {
  id: string
  unit?: string
  stage?: string
  missing?: string[]
}
interface BookingsResponse {
  total: number
  bookings: BookingSummary[]
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** What the server says is wrong, where it says. */
    readonly reason?: string
  ) {
    super(code)
  }
}

export async function call<T>(path: string, body?: unknown, method?: 'GET' | 'POST' | 'PUT' | 'DELETE'): Promise<T> {
  await signInPending()
  const verb = method ?? (body === undefined ? 'GET' : 'POST')
  const load = () =>
    fetch('/api/' + path, {
      method: verb,
      headers: authHeaders(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
  let result = await load()
  if (result.status === 401) {
    await requestToken()
    result = await load()
  }
  if (!result.ok) {
    const payload = (await result.json().catch(() => ({}))) as { error?: unknown; reason?: unknown }
    const code = typeof payload.error === 'string' ? payload.error : 'http_' + result.status
    throw new ApiError(result.status, code, typeof payload.reason === 'string' ? payload.reason : undefined)
  }
  return (await result.json()) as T
}

function useRestoreFocus(busy: Record<string, boolean>) {
  const pending = useRef<Map<string, HTMLElement>>(new Map())
  const prevBusy = useRef<Record<string, boolean>>({})
  const capture = useCallback((key: string, el: Element | null) => {
    if (el instanceof HTMLElement && el !== document.body && el !== document.documentElement) {
      pending.current.set(key, el)
    }
  }, [])
  useEffect(() => {
    const prev = prevBusy.current
    for (const [key, was] of Object.entries(prev)) {
      if (was && !busy[key]) {
        const el = pending.current.get(key)
        pending.current.delete(key)
        if (
          el &&
          el.isConnected &&
          !el.hasAttribute('disabled') &&
          (document.activeElement === document.body || !document.activeElement)
        ) {
          el.focus()
        }
      }
    }
    prevBusy.current = busy
  }, [busy])
  return capture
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
const loadPhoneState = () => call<{ state: string }>('phone').then((body) => body.state)
const words = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

// The studio's editor is large, so only its own page loads it.
const AgentCard = lazy(() => import('./agent-card'))
// Its QR code library is only needed here.
const AgentPhone = lazy(() => import('./phone'))

export function AgentView({ path }: { path: string }) {
  if (path === 'characters') return <AgentCard />
  if (path === 'phone') return <AgentPhone />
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
  const phone = useLoad(loadPhoneState)
  const units = services.data ?? []
  const online = units.filter(([, state]) => state === 'active').length
  const chosenGroups = (groups.data ?? []).filter((group) => !group.needsGroup)
  const missing: { key: string; label: string; href: string; scope?: Scope }[] = []
  if (phone.data && phone.data !== 'connected' && phone.data !== 'unsupported') {
    missing.push({ key: 'phone', label: 'Link Phone', href: dashboardHref('phone') })
  }
  if (groups.data?.some((group) => group.scope === 'external' && group.needsGroup)) {
    missing.push({
      key: 'external',
      label: 'Choose External Group',
      href: dashboardHref('chats'),
      scope: 'external'
    })
  }
  if (groups.data?.some((group) => group.scope === 'internal' && group.needsGroup)) {
    missing.push({
      key: 'internal',
      label: 'Choose Internal Group',
      href: dashboardHref('chats'),
      scope: 'internal'
    })
  }
  return (
    <div className="operations-board agent-board">
      {missing.length > 0 && (
        <section className="insight agent-setup-card" aria-label="Still Missing">
          <div className="insight-heading">
            <CircleAlert aria-hidden="true" />
            <h2>Still Missing</h2>
          </div>
          <ul className="agent-setup-list">
            {missing.map((item) => (
              <li key={item.key}>
                <a
                  href={item.href}
                  onClick={() => {
                    if (!item.scope) return
                    try {
                      localStorage.setItem(scopeKey, item.scope)
                    } catch {
                      /* session-only */
                    }
                  }}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div
        className="insight insight-health"
        data-tone={!units.length ? 'unknown' : online === units.length ? 'healthy' : 'attention'}
      >
        <div className="insight-heading">
          <Radio aria-hidden="true" />
          <h2>
            <a className="agent-card-link" href={dashboardHref('system/health')}>
              Service Health
            </a>
          </h2>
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
                    {name === 'WhatsApp bridge' ? (
                      <a className="agent-phone-link" href={dashboardHref('phone')}>
                        {words(name)}
                      </a>
                    ) : (
                      words(name)
                    )}
                    <small>{state === 'active' ? 'Online' : 'Down'}</small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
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
              {chosenGroups.length}
              <span>groups</span>
            </div>
            <div className="chat-legend">
              <strong>{chosenGroups.filter((group) => !group.muted).length} Active</strong>
              <span>{chosenGroups.filter((group) => group.muted).length} Muted</span>
            </div>
          </>
        )}
      </a>
      <ActivityCalendar />
    </div>
  )
}

export const STALE_MESSAGE = 'Changed elsewhere. Check the value and try again.'

const LANGUAGE_CHOICES = [
  { value: 'auto', label: 'Auto' },
  { value: 'en', label: 'English' },
  { value: 'ms', label: 'Malay' },
  { value: 'zh', label: 'Chinese' }
] as const

const STAGE_OPTIONS = [
  { value: 'all', label: 'All Stages' },
  { value: 'booked', label: 'Booked' },
  { value: 'loan_applied', label: 'Loan Applied' },
  { value: 'lo_issued', label: 'LO Issued' },
  { value: 'spa_signed', label: 'SPA Signed' },
  { value: 'loan_agreement', label: 'Loan Agreement' },
  { value: 'disbursed', label: 'Disbursed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'lapsed', label: 'Lapsed' }
] as const

const STAGE_LABELS: Record<string, string> = {
  booked: 'Booked',
  'loan applied': 'Loan Applied',
  loan_applied: 'Loan Applied',
  'lo issued': 'LO Issued',
  lo_issued: 'LO Issued',
  'spa signed': 'SPA Signed',
  spa_signed: 'SPA Signed',
  'loan agreement': 'Loan Agreement',
  loan_agreement: 'Loan Agreement',
  disbursed: 'Disbursed',
  cancelled: 'Cancelled',
  lapsed: 'Lapsed'
}

function formatStage(stage: string | undefined): string {
  if (!stage) return 'Unknown'
  return (
    STAGE_LABELS[stage.toLowerCase()] ?? stage.replaceAll('_', ' ').split(/\s+/).filter(Boolean).map(words).join(' ')
  )
}

function formatLockedValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (value === null || value === undefined) return 'None'
  return String(value)
}

function optionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403 || error.code === 'locked_setting') return 'Locked setting. Cannot change here.'
    if (error.status === 400 || error.code === 'invalid_setting' || error.code === 'invalid_body') {
      return 'Invalid value. Old value restored.'
    }
    if (error.status === 502 || error.code === 'child_unavailable') return 'Child did not answer. Old value restored.'
  }
  return 'Not saved. Old value restored.'
}

function entriesToMap(entries: OptionEntry[]): Record<string, unknown> {
  return Object.fromEntries(entries.map((entry) => [entry.key, entry.value]))
}

function RecentMessagesField({
  value,
  disabled,
  onSave
}: {
  value: number
  disabled: boolean
  onSave: (next: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setDraft(String(value))
    setError(null)
  }, [value])

  function commit() {
    const trimmed = draft.trim()
    const parsed = Number(trimmed)
    if (!/^\d+$/.test(trimmed) || parsed > 100) {
      // The box always shows the value in use.
      setDraft(String(value))
      setError('Not saved. Enter a whole number from 0 to 100.')
      return
    }
    setError(null)
    if (parsed !== value) onSave(parsed)
  }

  return (
    <div className="agent-option-control">
      <div className="agent-number-row">
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          value={draft}
          disabled={disabled}
          aria-label="Recent Messages"
          aria-invalid={error ? true : undefined}
          className="tnum agent-number-input font-mono text-[0.9rem]"
          onChange={(event) => {
            setDraft(event.target.value)
            if (error) setError(null)
          }}
          onBlur={() => {
            if (draft.trim() === '') commit()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            }
          }}
        />
        <span className="agent-inline-note">messages</span>
        <Button size="sm" disabled={disabled || draft.trim() === ''} aria-label="Save Recent Messages" onClick={commit}>
          Save
        </Button>
      </div>
      {error && (
        <p role="alert" className="m-0 mt-1 text-[0.8rem] text-down">
          {error}
        </p>
      )}
    </div>
  )
}

function AgentReplies({
  loading,
  loadFailed,
  values,
  saving: savingKeys,
  busy,
  conflictMessage,
  onReload,
  onChange
}: {
  loading: boolean
  loadFailed: boolean
  values: Record<string, unknown>
  saving: Record<string, boolean>
  /** Reading the options again after a clash: nothing may change meanwhile. */
  busy: boolean
  conflictMessage: string | null
  onReload: () => void
  onChange: (key: string, value: unknown, label: string, focusEl?: Element | null) => void
}) {
  const replyLength = (typeof values['replyLength'] === 'string' ? values['replyLength'] : 'auto') as
    'auto' | 'short' | 'default' | 'long'
  const effort = (typeof values['effort'] === 'string' ? values['effort'] : 'auto') as
    'auto' | 'light' | 'normal' | 'deep'
  const language = typeof values['language'] === 'string' && values['language'] ? values['language'] : 'auto'
  const languageOptions = LANGUAGE_CHOICES.some((entry) => entry.value === language)
    ? LANGUAGE_CHOICES
    : [...LANGUAGE_CHOICES, { value: language, label: language }]
  const memoryOn = typeof values['features.memory'] === 'boolean' ? values['features.memory'] : true
  const contextOn = typeof values['features.context'] === 'boolean' ? values['features.context'] : true
  const maxMessages = typeof values['context.maxMessages'] === 'number' ? values['context.maxMessages'] : 40
  const maxTools = String(typeof values['tools.maxPerMessage'] === 'number' ? values['tools.maxPerMessage'] : 3) as
    '1' | '2' | '3'

  return (
    <section className="dashboard-pane" aria-label="Replies">
      <h2 className="dashboard-pane-title">Replies</h2>
      {conflictMessage && (
        <div className="agent-inline-alert" role="alert">
          <p>{conflictMessage}</p>
        </div>
      )}
      {loading ? (
        <Loading>Loading…</Loading>
      ) : loadFailed ? (
        <div className="agent-inline-alert" role="alert">
          <p>Options unavailable.</p>
          <Button size="sm" onClick={onReload}>
            Try Again
          </Button>
        </div>
      ) : (
        <div>
          <div className="agent-option-row">
            <span className="agent-option-label">Reply Length</span>
            <div className="agent-option-control" role="group" aria-label="Reply Length">
              <Segmented<'auto' | 'short' | 'default' | 'long'>
                options={['auto', 'short', 'default', 'long'] as const}
                labels={{ auto: 'Auto', short: 'Short', default: 'Default', long: 'Long' }}
                value={replyLength}
                disabled={busy || Boolean(savingKeys['replyLength'])}
                onChange={(next) => onChange('replyLength', next, 'Reply Length')}
              />
            </div>
          </div>

          <div className="agent-option-row">
            <span className="agent-option-label">Effort</span>
            <div className="agent-option-control" role="group" aria-label="Effort">
              <Segmented<'auto' | 'light' | 'normal' | 'deep'>
                options={['auto', 'light', 'normal', 'deep'] as const}
                labels={{ auto: 'Auto', light: 'Light', normal: 'Normal', deep: 'Deep' }}
                value={effort}
                disabled={busy || Boolean(savingKeys['effort'])}
                onChange={(next) => onChange('effort', next, 'Effort')}
              />
            </div>
          </div>

          <div className="agent-option-row">
            <span className="agent-option-label">Language</span>
            <div className="agent-option-select">
              <FormSelect<string>
                id="agent-language"
                label="Language"
                value={language}
                options={languageOptions}
                disabled={busy || Boolean(savingKeys['language'])}
                onChange={(next) => {
                  if (next !== language)
                    onChange('language', next, 'Language', document.getElementById('agent-language'))
                }}
              />
            </div>
          </div>

          <div className="agent-option-row">
            <Toggle
              label="Memory"
              checked={memoryOn}
              disabled={busy || Boolean(savingKeys['features.memory'])}
              onChange={(next) => onChange('features.memory', next, 'Memory')}
            />
          </div>

          <div className="agent-option-row">
            <Toggle
              label="Recent Chat"
              checked={contextOn}
              disabled={busy || Boolean(savingKeys['features.context'])}
              onChange={(next) => onChange('features.context', next, 'Recent Chat')}
            />
          </div>

          {contextOn && (
            <div className="agent-option-row">
              <span className="agent-option-label">Recent Messages</span>
              <RecentMessagesField
                value={maxMessages}
                disabled={busy || Boolean(savingKeys['context.maxMessages'])}
                onSave={(next) => onChange('context.maxMessages', next, 'Recent Messages')}
              />
            </div>
          )}

          <div className="agent-option-row">
            <span className="agent-option-label">Tools Per Message</span>
            <div className="agent-option-control" role="group" aria-label="Tools Per Message">
              <Segmented<'1' | '2' | '3'>
                options={['1', '2', '3'] as const}
                value={maxTools}
                disabled={busy || Boolean(savingKeys['tools.maxPerMessage'])}
                onChange={(next) => onChange('tools.maxPerMessage', Number(next), 'Tools Per Message')}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

type PaperState = { status: 'loading' } | { status: 'ready'; missing: string[] } | { status: 'error' }

function MissingPapers({ missing }: { missing: string[] }) {
  if (!missing.length) return <p className="m-0">No papers missing</p>
  return (
    <div>
      <p className="m-0 font-medium">Missing Papers</p>
      <ul className="agent-papers-list">
        {missing.map((paper) => (
          <li key={paper}>{paper}</li>
        ))}
      </ul>
    </div>
  )
}

function AgentBookings({ scope }: { scope: Scope }) {
  const [stage, setStage] = useState<string>('all')
  const [data, setData] = useState<BookingsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [papers, setPapers] = useState<Record<string, PaperState>>({})
  const requestedRef = useRef<Set<string>>(new Set())
  const requestSeqRef = useRef(0)

  const loadList = useCallback(
    async (selectedStage: string) => {
      const seq = ++requestSeqRef.current
      setLoading(true)
      setFailed(false)
      const query = scope === 'internal' && selectedStage !== 'all' ? `?stage=${encodeURIComponent(selectedStage)}` : ''
      try {
        const result = await call<BookingsResponse>(`${scope}/bookings${query}`)
        if (seq !== requestSeqRef.current) return
        setData(result)
        setLoading(false)
      } catch {
        if (seq !== requestSeqRef.current) return
        setFailed(true)
        setLoading(false)
      }
    },
    [scope]
  )

  useEffect(() => {
    void loadList(stage)
  }, [loadList, stage])

  const fetchPapers = useCallback(
    async (id: string) => {
      requestedRef.current.add(id)
      setPapers((prev) => ({ ...prev, [id]: { status: 'loading' } }))
      try {
        const result = await call<BookingsResponse>(`${scope}/bookings?id=${encodeURIComponent(id)}`)
        const missing = result.bookings.find((item) => item.id === id)?.missing
        if (!missing) throw new Error('not_found')
        setPapers((prev) => ({ ...prev, [id]: { status: 'ready', missing } }))
      } catch {
        requestedRef.current.delete(id)
        setPapers((prev) => ({ ...prev, [id]: { status: 'error' } }))
      }
    },
    [scope]
  )

  function toggleRow(id: string) {
    if (openId === id) {
      setOpenId(null)
      return
    }
    setOpenId(id)
    if (!requestedRef.current.has(id)) {
      void fetchPapers(id)
    }
  }

  return (
    <section className="dashboard-pane" aria-label="Bookings This Group Can See">
      <div className="agent-bookings-head">
        <h2 className="dashboard-pane-title">Bookings This Group Can See</h2>
        {scope === 'internal' && (
          <div className="agent-bookings-meta">
            {data && !loading && !failed && (
              <span className="agent-inline-note tnum">
                {data.bookings.length} of {data.total}
              </span>
            )}
            <div className="agent-bookings-filter">
              <FormSelect<string>
                label="Stage"
                value={stage}
                options={STAGE_OPTIONS}
                onChange={(next) => {
                  setOpenId(null)
                  setStage(next)
                }}
              />
            </div>
          </div>
        )}
      </div>

      {loading ? (
        <Loading>Loading…</Loading>
      ) : failed ? (
        <div className="agent-inline-alert" role="alert">
          <p>Mortar did not answer</p>
          <Button size="sm" onClick={() => void loadList(stage)}>
            Try Again
          </Button>
        </div>
      ) : !data || data.bookings.length === 0 ? (
        <p className="m-0">No bookings found.</p>
      ) : scope === 'external' ? (
        <div className="agent-external-booking">
          <p className="m-0 font-medium">{data.bookings[0]!.id}</p>
          {data.bookings[0]!.missing && <MissingPapers missing={data.bookings[0]!.missing} />}
        </div>
      ) : (
        <table className="agent-table">
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Unit</th>
              <th scope="col">Stage</th>
            </tr>
          </thead>
          <tbody>
            {data.bookings.map((booking) => {
              const isOpen = openId === booking.id
              const detailId = `agent-booking-${booking.id}`
              const state = papers[booking.id]
              return (
                <Fragment key={booking.id}>
                  <tr>
                    <td>
                      <button
                        type="button"
                        className="agent-booking-toggle"
                        aria-expanded={isOpen}
                        aria-controls={detailId}
                        aria-label={`${isOpen ? 'Hide' : 'Show'} missing papers for ${booking.id}`}
                        onClick={() => toggleRow(booking.id)}
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={cn(
                            'size-4 shrink-0 text-faint transition-transform duration-150',
                            isOpen && 'rotate-90 text-accent'
                          )}
                        />
                        <span>{booking.id}</span>
                      </button>
                    </td>
                    <td>{booking.unit ?? 'Unknown'}</td>
                    <td>{formatStage(booking.stage)}</td>
                  </tr>
                  {isOpen && (
                    <tr id={detailId} className="agent-booking-detail">
                      <td colSpan={3}>
                        {!state || state.status === 'loading' ? (
                          <Loading>Loading…</Loading>
                        ) : state.status === 'error' ? (
                          <div className="agent-inline-alert" role="alert">
                            <p>Mortar did not answer</p>
                            <Button size="sm" onClick={() => void fetchPapers(booking.id)}>
                              Try Again
                            </Button>
                          </div>
                        ) : (
                          <MissingPapers missing={state.missing} />
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

function AgentLocked({
  locked,
  loading,
  loadFailed
}: {
  locked: OptionEntry[]
  loading: boolean
  loadFailed: boolean
}) {
  return (
    <section aria-label="Locked settings">
      <div className="agent-locked core-groups">
        <details className="dashboard-pane">
          <summary>
            <span>Locked</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <p className="agent-locked-note">Fixed in code. No one can change these here.</p>
          {loading ? (
            <Loading>Loading…</Loading>
          ) : loadFailed ? (
            <p className="agent-locked-note">Options unavailable.</p>
          ) : (
            <dl>
              {locked.map((item) => (
                <div key={item.key}>
                  <dt>{item.key}</dt>
                  <dd>{formatLockedValue(item.value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </details>
      </div>
    </section>
  )
}

function AgentChats() {
  const scope = agentScope()
  const [groupList, setGroupList] = useState<AgentGroup[] | null>(null)
  const [groupsFailed, setGroupsFailed] = useState(false)
  const groupsRead = useRef(0)
  const [muting, setMuting] = useState<Record<string, boolean>>({})
  const captureMuteFocus = useRestoreFocus(muting)

  /** Only the newest read counts. */
  const readGroups = useCallback(async () => {
    const read = ++groupsRead.current
    try {
      const list = await loadGroups()
      if (read !== groupsRead.current) return
      setGroupList(list)
      setGroupsFailed(false)
    } catch {
      if (read === groupsRead.current) setGroupsFailed(true)
    }
  }, [])
  /** A mute or a command: a read that began before its end may be old, so a new one takes its place. */
  function trackGroup(save: Promise<boolean>) {
    track(save)
    void save.then(readGroups)
  }

  // Mute and commands can change in the group itself, or in another tab.
  useEffect(() => {
    const refresh = () => void readGroups()
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [readGroups])

  const [optionsData, setOptionsData] = useState<OptionsResponse | null>(null)
  const [optionsLoading, setOptionsLoading] = useState(true)
  const [optionsFailed, setOptionsFailed] = useState(false)
  const [optionValues, setOptionValues] = useState<Record<string, unknown>>({})
  const [savingOptions, setSavingOptions] = useState<Record<string, boolean>>({})
  const [conflictMessage, setConflictMessage] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const captureOptionFocus = useRestoreFocus(savingOptions)

  const revisionRef = useRef('')
  const confirmedRef = useRef<Record<string, unknown>>({})
  const queueRef = useRef<{ key: string; value: unknown; label: string; revertTo: unknown; epoch: number }[]>([])
  const processingRef = useRef(false)
  const epochRef = useRef(0)

  const loadOptions = useCallback(async () => {
    setOptionsLoading(true)
    setOptionsFailed(false)
    try {
      const next = await call<OptionsResponse>(`${scope}/options`)
      const map = entriesToMap(next.open)
      revisionRef.current = next.revision
      confirmedRef.current = map
      setOptionsData(next)
      setOptionValues(map)
      setOptionsLoading(false)
    } catch {
      setOptionsFailed(true)
      setOptionsLoading(false)
    }
  }, [scope])

  useEffect(() => {
    void loadOptions()
  }, [loadOptions])

  /** True when every change it took was saved. */
  const drainQueue = useCallback(async () => {
    if (processingRef.current) return true
    processingRef.current = true
    let ok = true
    try {
      while (queueRef.current.length > 0) {
        const item = queueRef.current.shift()!
        if (item.epoch !== epochRef.current) continue
        try {
          const result = await call<{ revision: string; changed: boolean }>(
            `${scope}/options`,
            { key: item.key, value: item.value, expectedRevision: revisionRef.current },
            'PUT'
          )
          if (item.epoch !== epochRef.current) continue
          revisionRef.current = result.revision
          confirmedRef.current[item.key] = item.value
          setOptionValues((prev) => ({ ...prev, [item.key]: item.value }))
          setConflictMessage(null)
          setSavingOptions((prev) => ({ ...prev, [item.key]: false }))
          toast(result.changed ? `Saved ${item.label}.` : 'No change.')
        } catch (error) {
          ok = false
          if (item.epoch !== epochRef.current) continue
          if (error instanceof ApiError && error.status === 409) {
            epochRef.current += 1
            const dropped = queueRef.current.splice(0)
            setRefreshing(true)
            setConflictMessage(STALE_MESSAGE)
            toast(STALE_MESSAGE, false)
            try {
              const fresh = await call<OptionsResponse>(`${scope}/options`)
              const map = entriesToMap(fresh.open)
              revisionRef.current = fresh.revision
              confirmedRef.current = map
              setOptionsData(fresh)
              setOptionValues(map)
              setOptionsFailed(false)
            } catch {
              setOptionValues({ ...confirmedRef.current })
              setOptionsFailed(true)
            }
            setRefreshing(false)
            setSavingOptions((prev) => {
              const next = { ...prev, [item.key]: false }
              for (const entry of dropped) next[entry.key] = false
              return next
            })
          } else {
            setOptionValues((prev) => ({ ...prev, [item.key]: item.revertTo }))
            setSavingOptions((prev) => ({ ...prev, [item.key]: false }))
            toast(optionErrorMessage(error), false)
          }
        }
      }
    } finally {
      processingRef.current = false
    }
    return ok
  }, [scope])

  function changeOption(key: string, value: unknown, label: string, focusEl?: Element | null) {
    captureOptionFocus(key, focusEl ?? document.activeElement)
    const revertTo = confirmedRef.current[key]
    setOptionValues((prev) => ({ ...prev, [key]: value }))
    setSavingOptions((prev) => ({ ...prev, [key]: true }))
    queueRef.current.push({ key, value, label, revertTo, epoch: epochRef.current })
    track(drainQueue())
  }

  async function toggleMute(group: AgentGroup, on: boolean) {
    captureMuteFocus(group.chat, document.activeElement)
    setMuting((prev) => ({ ...prev, [group.chat]: true }))
    try {
      const result = await call<{ muted: boolean }>('gateway/mute', { chat: group.chat, on })
      setGroupList((prev) =>
        prev ? prev.map((item) => (item.chat === group.chat ? { ...item, muted: result.muted } : item)) : prev
      )
      toast(result.muted ? 'Group muted.' : 'Group unmuted.')
      return true
    } catch {
      toast('Not saved. Try again.', false)
      return false
    } finally {
      setMuting((prev) => ({ ...prev, [group.chat]: false }))
    }
  }

  if (groupsFailed && !groupList) return <p role="alert">Chats unavailable.</p>
  if (!groupList) return <Loading>Loading…</Loading>
  const scopeGroup = groupList.find((item) => item.scope === scope)
  const scrollScopeMuteIntoView = () => {
    const el = document.querySelector(`[aria-label="${words(scope)} group"]`)
    el?.scrollIntoView({ behavior: 'auto', block: 'nearest' })
  }
  return (
    <div className="agent-chats-page">
      <Toaster />
      {groupsFailed && (
        <div className="agent-inline-alert" role="alert">
          <p>The groups could not be read again.</p>
          <Button size="sm" onClick={() => void readGroups()}>
            Try Again
          </Button>
        </div>
      )}
      <div className="agent-chats">
        {groupList.map((group) => (
          <section className="dashboard-pane" key={group.chat} aria-label={words(group.scope) + ' group'}>
            <div className="agent-group-heading">
              <h2 className="dashboard-pane-title">{words(group.scope)}</h2>
              {!group.needsGroup && (
                <Toggle
                  label="Mute"
                  checked={group.muted}
                  disabled={Boolean(muting[group.chat])}
                  onChange={(on) => trackGroup(toggleMute(group, on))}
                />
              )}
            </div>
            <dl className="system-facts">
              <dt>{group.scope === 'external' ? 'Booking' : 'Staff profile'}</dt>
              <dd>{group.about}</dd>
              {group.needsGroup ? (
                <>
                  <dt>Group</dt>
                  <dd>No group yet.</dd>
                </>
              ) : (
                <>
                  <dt>Replies</dt>
                  <dd>{group.muted ? 'Muted' : 'On'}</dd>
                </>
              )}
            </dl>
            {!group.needsGroup && (
              <>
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
                              const save = call('gateway/command', {
                                chat: group.chat,
                                command: command.name,
                                on
                              }).then(
                                () => true,
                                () => {
                                  toast('Not saved. Try again.', false)
                                  return false
                                }
                              )
                              trackGroup(save)
                            }}
                          />
                        </td>
                        <td>{command.staffOnly ? 'Staff' : 'Everyone'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
        ))}
      </div>
      {scopeGroup && (
        <AgentMembers
          key={scopeGroup.chat}
          chat={scopeGroup.chat}
          scope={scope}
          needsGroup={Boolean(scopeGroup.needsGroup)}
          fallbackMembers={scopeGroup.members}
          onRefreshGroups={readGroups}
          onGroupChanged={async () => {
            await readGroups()
            scrollScopeMuteIntoView()
          }}
        />
      )}
      <AgentReplies
        loading={optionsLoading}
        loadFailed={optionsFailed}
        values={optionValues}
        saving={savingOptions}
        busy={refreshing}
        conflictMessage={conflictMessage}
        onReload={() => {
          setConflictMessage(null)
          void loadOptions()
        }}
        onChange={changeOption}
      />
      <AgentBookings scope={scope} />
      <AgentLocked locked={optionsData?.locked ?? []} loading={optionsLoading} loadFailed={optionsFailed} />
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
        {group && !group.needsGroup && !empty && (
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

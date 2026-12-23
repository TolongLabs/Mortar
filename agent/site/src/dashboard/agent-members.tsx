import { Bot, User } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Button, Input, Textarea } from '@/components/ui'
import { ApiError, call, track } from './agent'
import { FormSelect } from './form-select'
import { Loading } from './loading'
import {
  buildEditDraft,
  buildSwitchDraft,
  type DraftRow,
  mergeDraft,
  type Role,
  type RosterData,
  type RosterPerson,
  type Scope,
  serializeDraft,
  splitOtherNames
} from './member-draft'

const EXTERNAL_ROLES: readonly { value: Role; label: string }[] = [
  { value: 'buyer', label: 'Buyer' },
  { value: 'banker', label: 'Banker' },
  { value: 'solicitor', label: 'Solicitor' },
  { value: 'agent', label: 'Agent' }
]

const ROLE_LABELS: Record<string, string> = {
  buyer: 'Buyer',
  banker: 'Banker',
  solicitor: 'Solicitor',
  agent: 'Agent'
}

const NOT_EXACT_MESSAGE = 'The bot stays silent until everyone in the group is added and everyone here is in the group.'
const SAVED_MESSAGE = 'Saved. It counts from the next message.'
const STALE_LIST_MESSAGE = 'This list was changed elsewhere. Check it, then save again.'
const NOT_SAVED_MESSAGE = 'Not saved. Try again.'
const LOST_MESSAGE = 'Someone you edited has left the group.'
const NO_ANSWER_MESSAGE = 'No answer, so it may be saved or not. Try again.'
const KEEP_OPEN_MESSAGE = 'Press Cancel to drop what you entered.'
const UNSUPPORTED_MESSAGE = 'Members can be changed here after the move to the new setup.'
const SWITCH_WARNING = "The bot forgets this group's chat and starts muted in the new one."
const CHOOSE_WARNING = "The bot clears this scope's memory before saving the group."
const NOT_CLEARED_MESSAGE = 'Nothing was changed. Try again.'
const SWITCH_NOT_SAVED_MESSAGE = 'Not saved. The bot is muted and has forgotten this chat. Try again.'
const GROUP_IN_USE_MESSAGE = 'Used by the other group. Pick another group.'

export interface FallbackMember {
  role: string
  name: string | null
  ids: string[]
}

interface FoundGroup {
  handle: string
  name: string
  people: number
  scope: Scope | null
}

type FoundResponse = { state: 'unsupported' } | { groups: FoundGroup[] }

type RosterResponse = { state: 'unsupported' } | RosterData

interface RowErrors {
  role?: string
  name?: string
  otherNames?: string
  address?: string
}

interface DraftErrors {
  form?: string
  rows: Record<string, RowErrors>
}

const roleLabel = (role: string) => ROLE_LABELS[role] ?? role.charAt(0).toUpperCase() + role.slice(1)

function personToDraft(person: RosterPerson, scope: Scope, index: number): DraftRow {
  return {
    localId: `p-${index}-${person.handle.slice(0, 8)}`,
    handle: person.handle,
    lastFour: person.lastFour,
    waName: person.name,
    present: true,
    role: scope === 'internal' ? 'agent' : '',
    // What WhatsApp shows is often a nickname. It is hidden from the model too, and the real name is asked for.
    name: '',
    otherNames: person.name && person.name.trim().length >= 2 ? person.name.trim().slice(0, 80) : '',
    address: '',
    removed: false
  }
}

/** Counted as the server does, and with a letter, because only words can be found and hidden. */
const badName = (text: string, max: number) => {
  const length = [...text].length
  return length < 2 || length > max || !/\p{L}/u.test(text)
}

function validateDraft(rows: DraftRow[]): DraftErrors {
  const active = rows.filter((row) => !row.removed)
  const errors: DraftErrors = { rows: {} }
  if (active.length === 0) {
    errors.form = 'Keep at least one member.'
    return errors
  }
  for (const row of active) {
    const rowErr: RowErrors = {}
    if (!row.role) rowErr.role = 'Choose a role.'
    const name = row.name.trim()
    if (!name) rowErr.name = 'Enter a name.'
    else if (badName(name, 80)) rowErr.name = 'Use 2 to 80 characters, with a letter.'

    const others = splitOtherNames(row.otherNames)
    if (others.some((line) => badName(line, 80))) {
      rowErr.otherNames = 'Use 2 to 80 characters on each line, with a letter.'
    }

    const address = row.address.trim()
    if (address && badName(address, 40)) {
      rowErr.address = 'Use 2 to 40 characters, with a letter.'
    }

    if (Object.keys(rowErr).length > 0) {
      errors.rows[row.localId] = rowErr
    }
  }
  return errors
}

/** The server makes a new member's key, so a list just saved is compared by who each person is. */
const byPerson = (rows: DraftRow[], people: RosterPerson[]) =>
  rows.map((row) => ({
    ...row,
    key: undefined,
    handle: row.handle ?? people.find((person) => person.memberKey === row.key)?.handle
  }))

const sameList = (a: DraftRow[], b: DraftRow[], scope: Scope) =>
  JSON.stringify(serializeDraft(a, scope)) === JSON.stringify(serializeDraft(b, scope))

function hasErrors(errors: DraftErrors): boolean {
  return Boolean(errors.form) || Object.keys(errors.rows).length > 0
}

function draftKey(rows: DraftRow[], scope: Scope): string {
  return JSON.stringify(
    rows.map((row) => ({
      key: row.key ?? null,
      handle: row.handle ?? null,
      role: scope === 'internal' ? 'agent' : row.role,
      name: row.name,
      otherNames: row.otherNames,
      address: row.address,
      removed: row.removed
    }))
  )
}

function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const guard = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
}

function isUnsupported(value: unknown): value is { state: 'unsupported' } {
  return typeof value === 'object' && value !== null && (value as { state?: unknown }).state === 'unsupported'
}

function personDisplayName(person: { name: string | null; lastFour: string }): string {
  return person.name && person.name.trim() ? person.name.trim() : person.lastFour
}

function MemberRowEditor({
  row,
  scope,
  disabled,
  errors,
  prefix,
  onChange,
  onRemove,
  onUndo,
  registerRef
}: {
  row: DraftRow
  scope: Scope
  disabled: boolean
  errors?: RowErrors
  prefix: string
  onChange: (localId: string, patch: Partial<DraftRow>) => void
  onRemove: (localId: string) => void
  onUndo: (localId: string) => void
  registerRef: (id: string, el: HTMLElement | null) => void
}) {
  const roleId = `${prefix}-role-${row.localId}`
  const roleErrId = `${prefix}-role-err-${row.localId}`
  const nameId = `${prefix}-name-${row.localId}`
  const nameErrId = `${prefix}-name-err-${row.localId}`
  const otherId = `${prefix}-other-${row.localId}`
  const otherErrId = `${prefix}-other-err-${row.localId}`
  const addrId = `${prefix}-addr-${row.localId}`
  const addrErrId = `${prefix}-addr-err-${row.localId}`

  if (row.removed) {
    return (
      <li className="agent-member-edit-row" data-removed="true">
        <div className="agent-member-removed-bar">
          <div className="agent-member-summary">
            <MemberGlyph />
            <span className="agent-member-name">{row.name.trim() || row.waName || row.lastFour || 'Member'}</span>
            <span className="agent-member-meta">
              <span className="agent-member-badge">Removed</span>
              {row.lastFour && <span className="tnum">{row.lastFour}</span>}
            </span>
          </div>
          <Button
            ref={(el) => registerRef(`undo:${row.localId}`, el)}
            size="sm"
            disabled={disabled}
            onClick={() => onUndo(row.localId)}
          >
            Undo
          </Button>
        </div>
      </li>
    )
  }

  return (
    <li className="agent-member-edit-row">
      <div className="agent-member-edit-head">
        <div className="agent-member-meta">
          {row.waName && <span className="agent-inline-note">{row.waName}</span>}
          {row.lastFour && <span className="agent-inline-note tnum">{row.lastFour}</span>}
          {row.present === false && (
            <span className="agent-member-badge" data-tone="warn">
              Not In The Group
            </span>
          )}
        </div>
        <Button
          ref={(el) => registerRef(`remove:${row.localId}`, el)}
          size="sm"
          variant="danger"
          disabled={disabled}
          onClick={() => onRemove(row.localId)}
        >
          Remove
        </Button>
      </div>
      <div className="agent-member-fields">
        <div className="agent-member-field">
          {scope === 'external' ? (
            <>
              <label htmlFor={roleId} className="agent-tile-label">
                Role
              </label>
              <FormSelect<Role>
                id={roleId}
                label="Role"
                value={row.role}
                options={EXTERNAL_ROLES}
                placeholder="Choose"
                errorId={errors?.role ? roleErrId : undefined}
                disabled={disabled}
                onChange={(next) => onChange(row.localId, { role: next })}
              />
              {errors?.role && (
                <p id={roleErrId} role="alert" className="agent-field-error">
                  {errors.role}
                </p>
              )}
            </>
          ) : (
            <>
              <span className="agent-tile-label">Role</span>
              <p className="agent-member-static-role">Agent</p>
            </>
          )}
        </div>
        <div className="agent-member-field">
          <label htmlFor={nameId} className="agent-tile-label">
            Name
          </label>
          <Input
            ref={(el) => registerRef(`name:${row.localId}`, el)}
            id={nameId}
            value={row.name}
            disabled={disabled}
            aria-invalid={errors?.name ? true : undefined}
            aria-describedby={errors?.name ? nameErrId : undefined}
            onChange={(event) => onChange(row.localId, { name: event.target.value })}
          />
          {errors?.name && (
            <p id={nameErrId} role="alert" className="agent-field-error">
              {errors.name}
            </p>
          )}
        </div>
        <div className="agent-member-field agent-member-field-address">
          <label htmlFor={addrId} className="agent-tile-label">
            What The Bot Calls Them
          </label>
          <Input
            ref={(el) => registerRef(`address:${row.localId}`, el)}
            id={addrId}
            value={row.address}
            disabled={disabled}
            aria-invalid={errors?.address ? true : undefined}
            aria-describedby={errors?.address ? addrErrId : undefined}
            onChange={(event) => onChange(row.localId, { address: event.target.value })}
          />
          {errors?.address && (
            <p id={addrErrId} role="alert" className="agent-field-error">
              {errors.address}
            </p>
          )}
        </div>
        <div className="agent-member-field agent-member-field-wide">
          <label htmlFor={otherId} className="agent-tile-label">
            Other Names
          </label>
          <Textarea
            ref={(el) => registerRef(`otherNames:${row.localId}`, el)}
            id={otherId}
            value={row.otherNames}
            disabled={disabled}
            rows={2}
            aria-invalid={errors?.otherNames ? true : undefined}
            aria-describedby={errors?.otherNames ? otherErrId : undefined}
            onChange={(event) => onChange(row.localId, { otherNames: event.target.value })}
          />
          {errors?.otherNames && (
            <p id={otherErrId} role="alert" className="agent-field-error">
              {errors.otherNames}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}

function unaddedPeople(people: RosterPerson[], draft: DraftRow[]): RosterPerson[] {
  const activeOrKeptHandles = new Set(draft.map((row) => row.handle).filter((value): value is string => Boolean(value)))
  const activeOrKeptKeys = new Set(draft.map((row) => row.key).filter((value): value is string => Boolean(value)))
  return people.filter((person) => {
    if (person.bot) return false
    if (person.memberKey && activeOrKeptKeys.has(person.memberKey)) return false
    if (activeOrKeptHandles.has(person.handle)) return false
    return true
  })
}

function focusFirstError(errors: DraftErrors, rows: DraftRow[], refs: Map<string, HTMLElement>) {
  if (errors.form) return
  for (const row of rows) {
    if (row.removed) continue
    const err = errors.rows[row.localId]
    if (!err) continue
    const field = err.role ? 'role' : err.name ? 'name' : err.address ? 'address' : 'otherNames'
    const el =
      field === 'role'
        ? refs.get(`name:${row.localId}`)?.closest('li')?.querySelector<HTMLElement>('[role=combobox]')
        : refs.get(`${field}:${row.localId}`)
    if (el) {
      el.focus()
      return
    }
  }
}

function MemberGlyph({ bot = false }: { bot?: boolean }) {
  const Icon = bot ? Bot : User
  return (
    <span className="directory-avatar">
      <Icon size={16} aria-hidden="true" />
    </span>
  )
}

export function AgentMembers({
  chat,
  scope,
  needsGroup = false,
  fallbackMembers,
  onRefreshGroups,
  onGroupChanged
}: {
  chat: string
  scope: Scope
  needsGroup?: boolean
  fallbackMembers: FallbackMember[]
  onRefreshGroups: () => Promise<void>
  onGroupChanged: () => Promise<void>
}) {
  const idPrefix = useId()
  const [roster, setRoster] = useState<RosterData | null>(null)
  const [unsupported, setUnsupported] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<DraftRow[]>([])
  /** The list the draft began from. */
  const [draftBase, setDraftBase] = useState<RosterData | null>(null)
  const [initialDraft, setInitialDraft] = useState('')
  const [errors, setErrors] = useState<DraftErrors>({ rows: {} })
  const [status, setStatus] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null)
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [staleSnapshot, setStaleSnapshot] = useState<RosterData | null>(null)

  const savingRef = useRef(false)
  const readSeqRef = useRef(0)
  const controlRefs = useRef<Map<string, HTMLElement>>(new Map())
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const saveButtonRef = useRef<HTMLButtonElement>(null)
  const pendingFocusRef = useRef<string | null>(null)

  // Dialog state for Change Group.
  const [dialogOpen, setDialogOpen] = useState(false)
  const [step, setStep] = useState<1 | 2>(1)
  const [foundLoading, setFoundLoading] = useState(false)
  const [foundFailed, setFoundFailed] = useState(false)
  const [foundGroups, setFoundGroups] = useState<FoundGroup[]>([])
  const [targetHandle, setTargetHandle] = useState<string | null>(null)
  const [targetRoster, setTargetRoster] = useState<RosterData | null>(null)
  const [targetLoading, setTargetLoading] = useState(false)
  const [targetFailed, setTargetFailed] = useState(false)
  const [switchDraft, setSwitchDraft] = useState<DraftRow[]>([])
  const [switchTouched, setSwitchTouched] = useState(false)
  const targetSeqRef = useRef(0)
  const [switchErrors, setSwitchErrors] = useState<DraftErrors>({ rows: {} })
  const [switchStatus, setSwitchStatus] = useState<string | null>(null)
  const [switching, setSwitching] = useState(false)
  const switchingRef = useRef(false)
  const switchRefs = useRef<Map<string, HTMLElement>>(new Map())
  const switchPendingFocusRef = useRef<string | null>(null)

  const registerRef = useCallback((key: string, el: HTMLElement | null) => {
    if (el) controlRefs.current.set(key, el)
    else controlRefs.current.delete(key)
  }, [])

  const registerSwitchRef = useCallback((key: string, el: HTMLElement | null) => {
    if (el) switchRefs.current.set(key, el)
    else switchRefs.current.delete(key)
  }, [])

  useEffect(() => {
    const key = pendingFocusRef.current
    if (!key) return
    const el =
      key === '__edit__'
        ? editButtonRef.current
        : key === '__save__'
          ? saveButtonRef.current
          : controlRefs.current.get(key)
    if (el && !el.hasAttribute('disabled')) {
      pendingFocusRef.current = null
      el.focus()
    }
  })

  useEffect(() => {
    const key = switchPendingFocusRef.current
    if (!key) return
    const el = switchRefs.current.get(key)
    if (el && !el.hasAttribute('disabled')) {
      switchPendingFocusRef.current = null
      el.focus()
    }
  })

  const dirty = editing && draftKey(draft, scope) !== initialDraft
  useUnsavedWarning(dirty || (dialogOpen && switchTouched))

  const loadRoster = useCallback(
    async (silent = false): Promise<RosterData | 'unsupported' | null> => {
      const seq = ++readSeqRef.current
      if (!silent) setLoading(true)
      setLoadFailed(false)
      try {
        const result = await call<RosterResponse>(`gateway/roster?chat=${encodeURIComponent(chat)}`)
        if (seq !== readSeqRef.current) return null
        if (isUnsupported(result)) {
          setUnsupported(true)
          setRoster(null)
          setLoading(false)
          return 'unsupported'
        }
        setUnsupported(false)
        setRoster(result)
        setLoading(false)
        return result
      } catch {
        if (seq !== readSeqRef.current) return null
        setLoadFailed(true)
        setLoading(false)
        return null
      }
    },
    [chat]
  )

  useEffect(() => {
    void loadRoster()
  }, [loadRoster])

  function startEdit(initialPerson?: RosterPerson) {
    if (!roster) return
    const next = buildEditDraft(roster)
    setInitialDraft(draftKey(next, scope))
    if (initialPerson) {
      const added = personToDraft(initialPerson, scope, next.length)
      next.push(added)
      pendingFocusRef.current = `name:${added.localId}`
    } else if (next.length > 0) {
      pendingFocusRef.current = `name:${next[0]!.localId}`
    }
    setDraft(next)
    setDraftBase(roster)
    setErrors({ rows: {} })
    setStatus(null)
    setStaleSnapshot(null)
    setEditing(true)
  }

  function addPersonToDraft(person: RosterPerson) {
    if (!editing) {
      startEdit(person)
      return
    }
    const added = personToDraft(person, scope, draft.length)
    setDraft((prev) => [...prev, added])
    setErrors((prev) => ({ ...prev, form: undefined }))
    pendingFocusRef.current = `name:${added.localId}`
  }

  function updateDraftRow(localId: string, patch: Partial<DraftRow>) {
    setDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)))
    setErrors((prev) => {
      if (!prev.rows[localId]) return prev
      const nextRows = { ...prev.rows }
      const nextRowErr = { ...nextRows[localId] }
      if ('role' in patch) delete nextRowErr.role
      if ('name' in patch) delete nextRowErr.name
      if ('otherNames' in patch) delete nextRowErr.otherNames
      if ('address' in patch) delete nextRowErr.address
      if (Object.keys(nextRowErr).length === 0) delete nextRows[localId]
      else nextRows[localId] = nextRowErr
      return { ...prev, rows: nextRows }
    })
  }

  function removeDraftRow(localId: string) {
    setDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, removed: true } : row)))
    setErrors((prev) => {
      const nextRows = { ...prev.rows }
      delete nextRows[localId]
      return { ...prev, rows: nextRows }
    })
    pendingFocusRef.current = `undo:${localId}`
  }

  function undoDraftRow(localId: string) {
    setDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, removed: false } : row)))
    setErrors((prev) => ({ ...prev, form: undefined }))
    pendingFocusRef.current = `remove:${localId}`
  }

  function cancelEdit() {
    setEditing(false)
    setDraft([])
    setDraftBase(null)
    setInitialDraft('')
    setErrors({ rows: {} })
    setStaleSnapshot(null)
    pendingFocusRef.current = '__edit__'
  }

  async function savedMembers() {
    setEditing(false)
    setDraft([])
    setDraftBase(null)
    setInitialDraft('')
    setErrors({ rows: {} })
    setStaleSnapshot(null)
    setStatus({ text: SAVED_MESSAGE, tone: 'ok' })
    pendingFocusRef.current = '__edit__'
    // The rows on screen are the old ones until this is read, so no edit may start from them.
    setRefreshing(true)
    await Promise.all([loadRoster(true), onRefreshGroups()]).finally(() => setRefreshing(false))
  }

  /** The owner's edits, on the list as it is now. */
  function editOnto(fresh: RosterData, merged: { rows: DraftRow[]; lost: number }) {
    setRoster(fresh)
    setStaleSnapshot(fresh)
    setDraftBase(fresh)
    setDraft(merged.rows)
    setInitialDraft(draftKey(buildEditDraft(fresh), scope))
    setErrors({ rows: {} })
    setEditing(true)
    setStatus({ text: merged.lost > 0 ? `${STALE_LIST_MESSAGE} ${LOST_MESSAGE}` : STALE_LIST_MESSAGE, tone: 'error' })
  }

  function startSaveMembers() {
    if (savingRef.current || !draftBase) return
    const nextErrors = validateDraft(draft)
    setErrors(nextErrors)
    if (hasErrors(nextErrors)) {
      focusFirstError(nextErrors, draft, controlRefs.current)
      return
    }
    track(saveMembers())
  }

  async function saveMembers(): Promise<boolean> {
    if (savingRef.current || !draftBase) return false
    savingRef.current = true
    setSaving(true)
    setStatus(null)
    let ok = false
    const payload = {
      chat,
      expectedRevision: draftBase.revision,
      members: serializeDraft(draft, scope)
    }

    try {
      const answer = await call<{ revision: string } | { state: 'unsupported' }>('gateway/members', payload, 'PUT')
      if (isUnsupported(answer)) {
        setUnsupported(true)
        setEditing(false)
        setStatus(null)
        return false
      }
      ok = true
      await savedMembers()
    } catch (error) {
      pendingFocusRef.current = '__save__'
      const stale = error instanceof ApiError && error.code === 'stale_revision'
      if (error instanceof ApiError && !stale) {
        setStatus({ text: NOT_SAVED_MESSAGE, tone: 'error' })
        return false
      }
      // Either the list moved on, or the answer was lost and the list says whether it was saved.
      let fresh: RosterResponse
      try {
        fresh = await call<RosterResponse>(`gateway/roster?chat=${encodeURIComponent(chat)}`)
      } catch {
        setStatus({ text: stale ? NOT_SAVED_MESSAGE : NO_ANSWER_MESSAGE, tone: 'error' })
        return false
      }
      if (isUnsupported(fresh)) {
        setUnsupported(true)
        setEditing(false)
        return false
      }
      if (fresh.revision === draftBase.revision) {
        setStatus({ text: NOT_SAVED_MESSAGE, tone: 'error' })
        return false
      }
      const latest = buildEditDraft(fresh)
      const merged = mergeDraft(
        draft,
        { rows: buildEditDraft(draftBase), people: draftBase.people },
        { rows: latest, people: fresh.people }
      )
      if (merged.lost === 0 && sameList(merged.rows, latest, scope)) {
        ok = true
        await savedMembers()
        return true
      }
      editOnto(fresh, merged)
    } finally {
      savingRef.current = false
      setSaving(false)
    }
    return ok
  }

  // Change Group dialog helpers.
  const loadFoundGroups = useCallback(async () => {
    setFoundLoading(true)
    setFoundFailed(false)
    try {
      const result = await call<FoundResponse>('gateway/found')
      if (isUnsupported(result)) {
        setUnsupported(true)
        setDialogOpen(false)
        setFoundLoading(false)
        return
      }
      setFoundGroups(result.groups)
      setFoundLoading(false)
    } catch {
      setFoundFailed(true)
      setFoundLoading(false)
    }
  }, [])

  const loadTargetRoster = useCallback(
    async (handle: string) => {
      // Another pick, or closing the dialog, makes an answer still on its way void.
      const seq = ++targetSeqRef.current
      setTargetLoading(true)
      setTargetFailed(false)
      setTargetRoster(null)
      try {
        const result = await call<RosterResponse>(
          `gateway/roster?chat=${encodeURIComponent(chat)}&group=${encodeURIComponent(handle)}`
        )
        if (seq !== targetSeqRef.current) return
        if (isUnsupported(result)) {
          setUnsupported(true)
          setDialogOpen(false)
        } else {
          setTargetRoster(result)
          setSwitchDraft(buildSwitchDraft(result))
          setSwitchTouched(false)
          setSwitchErrors({ rows: {} })
          setSwitchStatus(null)
        }
      } catch {
        if (seq !== targetSeqRef.current) return
        setTargetFailed(true)
      }
      setTargetLoading(false)
    },
    [chat]
  )

  function openDialog() {
    setStep(1)
    setTargetHandle(null)
    setTargetRoster(null)
    setSwitchDraft([])
    setSwitchTouched(false)
    targetSeqRef.current++
    setTargetLoading(false)
    setTargetFailed(false)
    setSwitchErrors({ rows: {} })
    setSwitchStatus(null)
    setDialogOpen(true)
    void loadFoundGroups()
  }

  function pickGroup(group: FoundGroup) {
    setStep(2)
    setSwitchStatus(null)
    // Back and the same group again: what was entered is still there.
    if (group.handle === targetHandle && targetRoster) return
    setTargetHandle(group.handle)
    void loadTargetRoster(group.handle)
  }

  function addSwitchPerson(person: RosterPerson) {
    setSwitchTouched(true)
    const added = personToDraft(person, scope, switchDraft.length)
    setSwitchDraft((prev) => [...prev, added])
    setSwitchErrors((prev) => ({ ...prev, form: undefined }))
    switchPendingFocusRef.current = `name:${added.localId}`
  }

  function updateSwitchRow(localId: string, patch: Partial<DraftRow>) {
    setSwitchTouched(true)
    setSwitchDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)))
    setSwitchErrors((prev) => {
      if (!prev.rows[localId]) return prev
      const nextRows = { ...prev.rows }
      const nextRowErr = { ...nextRows[localId] }
      if ('role' in patch) delete nextRowErr.role
      if ('name' in patch) delete nextRowErr.name
      if ('otherNames' in patch) delete nextRowErr.otherNames
      if ('address' in patch) delete nextRowErr.address
      if (Object.keys(nextRowErr).length === 0) delete nextRows[localId]
      else nextRows[localId] = nextRowErr
      return { ...prev, rows: nextRows }
    })
  }

  function removeSwitchRow(localId: string) {
    setSwitchTouched(true)
    setSwitchDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, removed: true } : row)))
    setSwitchErrors((prev) => {
      const nextRows = { ...prev.rows }
      delete nextRows[localId]
      return { ...prev, rows: nextRows }
    })
    switchPendingFocusRef.current = `undo:${localId}`
  }

  function undoSwitchRow(localId: string) {
    setSwitchDraft((prev) => prev.map((row) => (row.localId === localId ? { ...row, removed: false } : row)))
    setSwitchErrors((prev) => ({ ...prev, form: undefined }))
    switchPendingFocusRef.current = `remove:${localId}`
  }

  function startSwitchGroup() {
    if (switchingRef.current || !targetHandle || !targetRoster) return
    const nextErrors = validateDraft(switchDraft)
    setSwitchErrors(nextErrors)
    if (hasErrors(nextErrors)) {
      focusFirstError(nextErrors, switchDraft, switchRefs.current)
      return
    }
    track(confirmSwitchGroup())
  }

  async function switchedGroup() {
    setDialogOpen(false)
    setSwitchTouched(false)
    setEditing(false)
    setDraft([])
    setDraftBase(null)
    setInitialDraft('')
    setErrors({ rows: {} })
    setStaleSnapshot(null)
    setStatus(null)
    setRefreshing(true)
    await Promise.all([loadRoster(true), onGroupChanged()]).finally(() => setRefreshing(false))
  }

  /** The answer was lost, or the scope changed elsewhere: only the server knows which group it has now. */
  async function recheckSwitch(handle: string, base: RosterData, answered: boolean): Promise<boolean> {
    try {
      const query = `gateway/roster?chat=${encodeURIComponent(chat)}`
      const now = await call<RosterResponse>(query)
      if (!isUnsupported(now) && now.group.handle === handle) {
        const latest = buildEditDraft(now)
        if (sameList(byPerson(switchDraft, base.people), byPerson(latest, now.people), scope)) {
          await switchedGroup()
          return true
        }
        // Another tab chose this group with other members. What was entered here goes on in the card.
        setDialogOpen(false)
        setSwitchTouched(false)
        editOnto(
          now,
          mergeDraft(
            switchDraft,
            { rows: buildSwitchDraft(base), people: base.people },
            { rows: latest, people: now.people }
          )
        )
        await onRefreshGroups()
        return false
      }
      const fresh = await call<RosterResponse>(`${query}&group=${encodeURIComponent(handle)}`)
      if (isUnsupported(fresh)) {
        setUnsupported(true)
        setDialogOpen(false)
        return false
      }
      await onRefreshGroups()
      if (fresh.revision === base.revision) {
        setSwitchStatus(answered ? NOT_SAVED_MESSAGE : NO_ANSWER_MESSAGE)
        return false
      }
      const merged = mergeDraft(
        switchDraft,
        { rows: buildSwitchDraft(base), people: base.people },
        { rows: buildSwitchDraft(fresh), people: fresh.people }
      )
      setTargetRoster(fresh)
      setSwitchDraft(merged.rows)
      setSwitchStatus(merged.lost > 0 ? `${STALE_LIST_MESSAGE} ${LOST_MESSAGE}` : STALE_LIST_MESSAGE)
    } catch {
      setSwitchStatus(answered ? NOT_SAVED_MESSAGE : NO_ANSWER_MESSAGE)
    }
    return false
  }

  /** Esc or a click beside the dialog must not drop what was entered. Cancel does. */
  function holdOpen(event: Event) {
    if (!switchTouched) return
    event.preventDefault()
    setSwitchStatus(KEEP_OPEN_MESSAGE)
  }

  async function confirmSwitchGroup(): Promise<boolean> {
    if (switchingRef.current || !targetHandle || !targetRoster) return false
    switchingRef.current = true
    setSwitching(true)
    setSwitchStatus(null)
    let ok = false
    const payload = {
      chat,
      expectedRevision: targetRoster.revision,
      group: targetHandle,
      members: serializeDraft(switchDraft, scope)
    }

    try {
      const answer = await call<{ revision: string } | { state: 'unsupported' }>('gateway/group', payload, 'PUT')
      if (isUnsupported(answer)) {
        setUnsupported(true)
        setDialogOpen(false)
        return false
      }
      ok = true
      await switchedGroup()
    } catch (error) {
      const code = error instanceof ApiError ? error.code : ''
      if (code === 'not_cleared') setSwitchStatus(NOT_CLEARED_MESSAGE)
      else if (code === 'group_in_use') setSwitchStatus(GROUP_IN_USE_MESSAGE)
      else if (code === 'not_saved') {
        setSwitchStatus(pendingGroup ? 'Not saved. Memory was cleared. Try again.' : SWITCH_NOT_SAVED_MESSAGE)
        await onRefreshGroups()
      } else if (code && code !== 'stale_revision' && code !== 'same_group') setSwitchStatus(NOT_SAVED_MESSAGE)
      else ok = await recheckSwitch(targetHandle, targetRoster, code !== '')
    } finally {
      switchPendingFocusRef.current = 'confirm'
      switchingRef.current = false
      setSwitching(false)
    }
    return ok
  }

  const pendingGroup = needsGroup || Boolean(roster?.needsGroup)
  const groupActionLabel = pendingGroup ? 'Choose Group' : 'Change Group'
  const editUnadded = roster ? unaddedPeople(roster.people, draft) : []
  const switchUnadded = targetRoster ? unaddedPeople(targetRoster.people, switchDraft) : []
  const readUnadded = roster ? roster.people.filter((person) => !person.bot && person.memberKey === null) : []
  const bots = roster ? roster.people.filter((person) => person.bot) : []
  const switchBots = targetRoster ? targetRoster.people.filter((person) => person.bot) : []

  return (
    <section className="agent-members" aria-label="Members">
      <div className="agent-members-head">
        <div>
          <h2 className="chat-section-title">Members</h2>
          {!unsupported && !pendingGroup && roster?.group.name && (
            <p className="agent-members-group-name">{roster.group.name}</p>
          )}
        </div>
        {!loading && !loadFailed && !unsupported && roster && !editing && (
          <div className="agent-members-actions">
            {!pendingGroup && (
              <Button ref={editButtonRef} size="sm" disabled={refreshing} onClick={() => startEdit()}>
                Edit Members
              </Button>
            )}
            <Dialog.Root
              open={dialogOpen}
              onOpenChange={(open) => {
                if (!switching) setDialogOpen(open)
              }}
            >
              <Dialog.Trigger asChild>
                <Button
                  size="sm"
                  variant={pendingGroup ? 'primary' : undefined}
                  disabled={refreshing}
                  onClick={openDialog}
                >
                  {groupActionLabel}
                </Button>
              </Dialog.Trigger>
              {/* Inside the shell, whose theme colours the fields. */}
              <Dialog.Portal container={document.querySelector<HTMLElement>('.dashboard-shell')}>
                <Dialog.Overlay className="dashboard-modal-scrim" />
                <Dialog.Content
                  className="dashboard-modal agent-group-dialog"
                  onEscapeKeyDown={holdOpen}
                  onPointerDownOutside={holdOpen}
                >
                  <Dialog.Title>{groupActionLabel}</Dialog.Title>
                  {step === 1 ? (
                    <>
                      <Dialog.Description>Pick a group the bot is in.</Dialog.Description>
                      {switchStatus && (
                        <div className="agent-inline-alert" role="alert">
                          <p>{switchStatus}</p>
                        </div>
                      )}
                      {foundLoading ? (
                        <Loading>Loading…</Loading>
                      ) : foundFailed ? (
                        <div className="agent-inline-alert" role="alert">
                          <p>Groups unavailable.</p>
                          <Button size="sm" onClick={() => void loadFoundGroups()}>
                            Try Again
                          </Button>
                        </div>
                      ) : foundGroups.length === 0 ? (
                        <p className="m-0">No groups found.</p>
                      ) : (
                        <ul className="agent-found-list">
                          {foundGroups.map((group) => {
                            const isCurrent = group.scope === scope
                            const usedByOther = group.scope !== null && group.scope !== scope
                            const countText = `${group.people} ${group.people === 1 ? 'person' : 'people'}`
                            const note = isCurrent
                              ? 'In Use'
                              : usedByOther
                                ? `Used By ${group.scope === 'external' ? 'External' : 'Internal'}`
                                : null
                            return (
                              <li key={group.handle}>
                                <button
                                  type="button"
                                  className="agent-found-item"
                                  disabled={isCurrent || usedByOther}
                                  onClick={() => pickGroup(group)}
                                >
                                  <span className="agent-found-name">{group.name}</span>
                                  <span className="agent-found-meta">
                                    <span className="tnum">{countText}</span>
                                    {note && <span className="agent-member-badge">{note}</span>}
                                  </span>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                      <div className="dashboard-modal-actions">
                        <Dialog.Close asChild>
                          <button type="button">Cancel</button>
                        </Dialog.Close>
                      </div>
                    </>
                  ) : (
                    <>
                      <Dialog.Description>{targetRoster?.group.name ?? 'Group members'}</Dialog.Description>
                      {switchStatus && (
                        <div className="agent-inline-alert" role="alert">
                          <p>{switchStatus}</p>
                        </div>
                      )}
                      {targetLoading ? (
                        <Loading>Loading…</Loading>
                      ) : targetFailed ? (
                        <div className="agent-inline-alert" role="alert">
                          <p>Members unavailable.</p>
                          <Button size="sm" onClick={() => targetHandle && void loadTargetRoster(targetHandle)}>
                            Try Again
                          </Button>
                        </div>
                      ) : (
                        targetRoster && (
                          <div className="agent-members-dialog-body">
                            {switchDraft.length > 0 && (
                              <ul className="agent-member-edit-list">
                                {switchDraft.map((row) => (
                                  <MemberRowEditor
                                    key={row.localId}
                                    row={row}
                                    scope={scope}
                                    disabled={switching}
                                    errors={switchErrors.rows[row.localId]}
                                    prefix={`${idPrefix}-sw`}
                                    onChange={updateSwitchRow}
                                    onRemove={removeSwitchRow}
                                    onUndo={undoSwitchRow}
                                    registerRef={registerSwitchRef}
                                  />
                                ))}
                              </ul>
                            )}
                            {switchUnadded.length > 0 && (
                              <div className="agent-members-subgroup">
                                <h3 className="agent-members-subtitle">Not Added</h3>
                                <ul className="agent-member-list">
                                  {switchUnadded.map((person) => (
                                    <li key={person.handle} className="agent-member-row">
                                      <div className="agent-member-summary">
                                        <MemberGlyph />
                                        <span className="agent-member-name">{personDisplayName(person)}</span>
                                        <span className="agent-member-meta">
                                          <span className="agent-member-badge">Not Added</span>
                                          {person.name && <span className="tnum">{person.lastFour}</span>}
                                        </span>
                                      </div>
                                      <Button size="sm" disabled={switching} onClick={() => addSwitchPerson(person)}>
                                        Add
                                      </Button>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {switchBots.map((bot) => (
                              <div key={bot.handle} className="agent-member-row">
                                <div className="agent-member-summary">
                                  <MemberGlyph bot />
                                  <span className="agent-member-name">This Bot</span>
                                  <span className="agent-member-meta tnum">{bot.lastFour}</span>
                                </div>
                              </div>
                            ))}
                            {switchErrors.form && (
                              <p role="alert" className="agent-field-error">
                                {switchErrors.form}
                              </p>
                            )}
                            <p className="agent-inline-note">{pendingGroup ? CHOOSE_WARNING : SWITCH_WARNING}</p>
                          </div>
                        )
                      )}
                      <div className="dashboard-modal-actions">
                        <Button
                          size="sm"
                          disabled={switching}
                          onClick={() => {
                            setStep(1)
                            setSwitchStatus(null)
                            setSwitchErrors({ rows: {} })
                          }}
                        >
                          Back
                        </Button>
                        <Dialog.Close asChild>
                          <button type="button" disabled={switching}>
                            Cancel
                          </button>
                        </Dialog.Close>
                        <Button
                          ref={(el) => registerSwitchRef('confirm', el)}
                          size="sm"
                          variant="primary"
                          disabled={switching || targetLoading || targetFailed || !targetRoster}
                          onClick={startSwitchGroup}
                        >
                          {switching ? 'Saving…' : groupActionLabel}
                        </Button>
                      </div>
                    </>
                  )}
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        )}
      </div>

      {status && (
        <div
          className={status.tone === 'error' ? 'agent-inline-alert' : 'agent-inline-status'}
          role={status.tone === 'error' ? 'alert' : 'status'}
        >
          <p>{status.text}</p>
        </div>
      )}

      {loading ? (
        <Loading>Loading…</Loading>
      ) : unsupported || (loadFailed && !roster) ? (
        <div>
          {unsupported ? (
            <p className="agent-inline-note">{UNSUPPORTED_MESSAGE}</p>
          ) : (
            <div className="agent-inline-alert" role="alert">
              <p>Members unavailable.</p>
              <Button size="sm" onClick={() => void loadRoster()}>
                Try Again
              </Button>
            </div>
          )}
          {/* Who is on the list is known without the phone. Who is in the group is not. */}
          <ul className="agent-member-list">
            {fallbackMembers.map((member, index) => (
              <li key={index} className="agent-member-row">
                <div className="agent-member-summary">
                  <MemberGlyph />
                  <span className="agent-member-name">{member.name ?? 'Unnamed'}</span>
                  <span className="agent-member-meta">
                    <span>{roleLabel(member.role)}</span>
                    <span className="tnum">{member.ids.join(', ')}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : pendingGroup ? (
        <p className="agent-inline-note">No group yet.</p>
      ) : (
        roster && (
          <div>
            {!roster.exact && (
              <div className="agent-inline-alert" role="status">
                <p>{NOT_EXACT_MESSAGE}</p>
              </div>
            )}

            {loadFailed && (
              <div className="agent-inline-alert" role="alert">
                <p>Members unavailable.</p>
                <Button size="sm" onClick={() => void loadRoster()}>
                  Try Again
                </Button>
              </div>
            )}

            {staleSnapshot && editing && (
              <div className="agent-members-stale" role="region" aria-label="Latest members">
                <p className="agent-tile-label">Latest On Server</p>
                <ul className="agent-member-list">
                  {staleSnapshot.members.map((member) => (
                    <li key={member.key} className="agent-member-row">
                      <div className="agent-member-summary">
                        <MemberGlyph />
                        <span className="agent-member-name">{member.name ?? 'Unnamed'}</span>
                        <span className="agent-member-meta">
                          <span>{roleLabel(member.role)}</span>
                          {member.address && <span>{member.address}</span>}
                          {!member.present && (
                            <span className="agent-member-badge" data-tone="warn">
                              Not In The Group
                            </span>
                          )}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!editing ? (
              <div className="agent-members-body">
                <ul className="agent-member-list">
                  {roster.members.map((member) => {
                    const person = roster.people.find((entry) => entry.memberKey === member.key)
                    return (
                      <li key={member.key} className="agent-member-row">
                        <div className="agent-member-summary">
                          <MemberGlyph />
                          <span className="agent-member-name">{member.name ?? 'Unnamed'}</span>
                          <span className="agent-member-meta">
                            <span>{roleLabel(member.role)}</span>
                            {member.address && <span>{member.address}</span>}
                            {person?.lastFour && <span className="tnum">{person.lastFour}</span>}
                            {!member.present && (
                              <span className="agent-member-badge" data-tone="warn">
                                Not In The Group
                              </span>
                            )}
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>

                {readUnadded.length > 0 && (
                  <div className="agent-members-subgroup">
                    <h3 className="agent-members-subtitle">Not Added</h3>
                    <ul className="agent-member-list">
                      {readUnadded.map((person) => (
                        <li key={person.handle} className="agent-member-row">
                          <div className="agent-member-summary">
                            <MemberGlyph />
                            <span className="agent-member-name">{personDisplayName(person)}</span>
                            <span className="agent-member-meta">
                              <span className="agent-member-badge">Not Added</span>
                              {person.name && <span className="tnum">{person.lastFour}</span>}
                            </span>
                          </div>
                          <Button
                            size="sm"
                            disabled={refreshing || loadFailed}
                            onClick={() => addPersonToDraft(person)}
                          >
                            Add
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {bots.map((bot) => (
                  <div key={bot.handle} className="agent-member-row">
                    <div className="agent-member-summary">
                      <MemberGlyph bot />
                      <span className="agent-member-name">This Bot</span>
                      <span className="agent-member-meta tnum">{bot.lastFour}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="agent-members-body">
                <ul className="agent-member-edit-list">
                  {draft.map((row) => (
                    <MemberRowEditor
                      key={row.localId}
                      row={row}
                      scope={scope}
                      disabled={saving}
                      errors={errors.rows[row.localId]}
                      prefix={idPrefix}
                      onChange={updateDraftRow}
                      onRemove={removeDraftRow}
                      onUndo={undoDraftRow}
                      registerRef={registerRef}
                    />
                  ))}
                </ul>

                {editUnadded.length > 0 && (
                  <div className="agent-members-subgroup">
                    <h3 className="agent-members-subtitle">Not Added</h3>
                    <ul className="agent-member-list">
                      {editUnadded.map((person) => (
                        <li key={person.handle} className="agent-member-row">
                          <div className="agent-member-summary">
                            <MemberGlyph />
                            <span className="agent-member-name">{personDisplayName(person)}</span>
                            <span className="agent-member-meta">
                              <span className="agent-member-badge">Not Added</span>
                              {person.name && <span className="tnum">{person.lastFour}</span>}
                            </span>
                          </div>
                          <Button size="sm" disabled={saving} onClick={() => addPersonToDraft(person)}>
                            Add
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {bots.map((bot) => (
                  <div key={bot.handle} className="agent-member-row">
                    <div className="agent-member-summary">
                      <MemberGlyph bot />
                      <span className="agent-member-name">This Bot</span>
                      <span className="agent-member-meta tnum">{bot.lastFour}</span>
                    </div>
                  </div>
                ))}

                {errors.form && (
                  <p role="alert" className="agent-field-error">
                    {errors.form}
                  </p>
                )}

                <div className="agent-members-actions">
                  <Button ref={saveButtonRef} size="sm" variant="primary" disabled={saving} onClick={startSaveMembers}>
                    {saving ? 'Saving…' : 'Save'}
                  </Button>
                  <Button size="sm" disabled={saving} onClick={cancelEdit}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      )}
    </section>
  )
}

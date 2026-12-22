import { Send, ListRestart, Info, MessagesSquare, UserRound } from 'lucide-react'
import './simulator.css'
import { PortraitUpload, ProfileImage, motif } from './profile-image'
import { WorkspaceTabs } from './workspace-tools'
import { Loading } from '@/dashboard/loading'
import { FormSelect } from './form-select'
import { FileInput, Input } from '@/components/ui'
import ExpressionGallery from './expression-gallery'
import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { core } from '@/lib/core'
import {
  LINE_KINDS,
  MOOD_KEY,
  OPTIONAL_LINES,
  PROMPT_CEILING,
  REPLY_LENGTHS,
  SIMULATOR_DRAFT,
  SIMULATOR_READY,
  applyStudioPatch,
  blankDraft,
  buildPromptPreview,
  compareDrafts,
  diffDocs,
  estimateTokens,
  getStudio,
  openStudioSimulator,
  postStudio,
  putStudio,
  rebaseLeaves,
  studioHref,
  studioPaths,
  takeSide,
  validateDraft,
  validateId,
  validateCard,
  validateLines,
  validateMoods,
  type Clash,
  type ReplyLength,
  type StudioDoc,
  type StudioDraft,
  type StudioMoodEntry,
  StudioError
} from './studio-client'
import './studio.css'

/* ── small controlled field helpers (shadcn field/label/error shape) ── */

function Field({
  label,
  error,
  hint,
  children
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="studio-field">
      <span className="studio-label">{label}</span>
      {children}
      {hint && <small className="studio-hint">{hint}</small>}
      {error && (
        <small className="studio-error" role="alert">
          {error}
        </small>
      )}
    </label>
  )
}

function CommaList({ values, onChange }: { values: string[]; onChange: (next: string[]) => void }) {
  const [typed, setTyped] = useState(values.join(', '))
  const normalized = typed
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const value = JSON.stringify(values) === JSON.stringify(normalized) ? typed : values.join(', ')
  return (
    <Input
      value={value}
      onChange={(e) => {
        setTyped(e.target.value)
        onChange(
          e.target.value
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
        )
      }}
    />
  )
}

function LinesEditor({
  label,
  values,
  onChange,
  hint,
  error
}: {
  label: string
  values: string[]
  onChange: (next: string[]) => void
  hint?: string
  error?: string
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      <textarea
        value={values.join('\n')}
        rows={Math.max(2, Math.min(8, values.length + 1))}
        onChange={(e) => onChange(e.target.value ? e.target.value.split('\n') : [])}
      />
    </Field>
  )
}

const emptyMood = (): StudioMoodEntry => ({
  patterns: [],
  tone: '',
  openers: [],
  endings: [],
  faces: [],
  stickers: []
})

function formatLeafValue(value: unknown, removed = '(removed)', whole = false): string {
  if (value === undefined) return removed
  const text = JSON.stringify(value) ?? '(unreadable)'
  return !whole && text.length > 140 ? text.slice(0, 139) + '…' : text
}

/** Why a mood, beat or face group cannot take this name, or '' when it can. */
function nameFault(kind: string, name: string, taken: boolean): string {
  if (!name) return `Type a ${kind} name.`
  if (!MOOD_KEY.test(name) || name === 'constructor' || name === 'prototype')
    return `"${name}" is not a valid ${kind} name: use up to 32 lowercase letters, digits or _, starting with a letter.`
  return taken ? `A ${kind} named "${name}" already exists.` : ''
}

function Fault({ text }: { text: string | undefined }) {
  return text ? (
    <small className="studio-error" role="alert">
      {text}
    </small>
  ) : null
}

/* ── sections shared with the Mortar agent's card page (agent-card.tsx) ── */

type SetDraft = Dispatch<SetStateAction<StudioDraft>>

/** The open section follows the address's fragment, else the first one. */
export function useSection<K extends string>(sections: readonly (readonly [K, string])[]): K {
  const read = () => sections.find(([key]) => location.hash === '#' + key)?.[0] ?? sections[0]![0]
  const [section, setSection] = useState(read)
  useEffect(() => {
    const change = () => setSection(read())
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  return section
}

export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
}

/** Which mood is open, and what is typed but not yet added. Held above the tabs, so a switch of tab keeps it. */
export function useMoodState(draft: StudioDraft) {
  const [selectedMood, setSelectedMood] = useState<string | null>(null)
  const [renameKey, setRenameKey] = useState('')
  const [newMoodKey, setNewMoodKey] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const moodKeys = useMemo(() => Object.keys(draft.moods.moods), [draft])
  const activeMood = selectedMood ?? draft.moods.default
  useEffect(() => {
    if (moodKeys.includes(activeMood) || !moodKeys.length) return
    setSelectedMood(moodKeys[0]!)
    setRenameKey(moodKeys[0]!)
  }, [moodKeys, activeMood])
  return {
    moodKeys,
    activeMood,
    setSelectedMood,
    renameKey,
    setRenameKey,
    newMoodKey,
    setNewMoodKey,
    newGroup,
    setNewGroup
  }
}
export type MoodState = ReturnType<typeof useMoodState>

/** `voiceOnly` leaves out what a Mortar card's owner may not change. */
export function IdentitySection({
  draft,
  setDraft,
  id,
  voiceOnly = false
}: {
  draft: StudioDraft
  setDraft: SetDraft
  id?: string | undefined
  voiceOnly?: boolean
}) {
  return (
    <section className="studio-section" data-section="studio-identity" aria-label="Identity">
      <h3>Identity</h3>
      {id && !voiceOnly && <PortraitUpload kind="characters" id={id} />}
      <div className="studio-identity-fields">
        <Field label="Display name">
          <Input
            value={draft.card.displayName}
            onChange={(e) => setDraft((d) => ({ ...d, card: { ...d.card, displayName: e.target.value } }))}
          />
        </Field>
        <Field label="Languages" hint="Separate language tags with commas, for example en, ja.">
          <CommaList
            values={draft.card.languages}
            onChange={(languages) => setDraft((d) => ({ ...d, card: { ...d.card, languages } }))}
          />
        </Field>
        {id && !voiceOnly && (
          <Field label="Pack ID">
            <Input value={id} readOnly />
          </Field>
        )}
      </div>
      <div className="studio-writing-fields">
        {!voiceOnly && (
          <Field label="Aliases" hint="Other names members may call the character. Comma-separated.">
            <CommaList
              values={draft.card.aliases ?? []}
              onChange={(aliases) => setDraft((d) => ({ ...d, card: { ...d.card, aliases } }))}
            />
          </Field>
        )}
        <Field label="Core identity" hint="Describe who the persona is. This prose may be quoted in character.">
          <textarea
            rows={4}
            value={draft.card.coreIdentity}
            onChange={(e) => setDraft((d) => ({ ...d, card: { ...d.card, coreIdentity: e.target.value } }))}
          />
        </Field>
        <LinesEditor
          label="Speech rules"
          values={draft.card.speechRules}
          onChange={(speechRules) => setDraft((d) => ({ ...d, card: { ...d.card, speechRules } }))}
          hint="One rule per line. These rules may be quoted in character."
        />
        {!voiceOnly && (
          <Field
            label="Private instructions (optional)"
            hint="Directions the character must not quote. The model sees this text; do not put secrets here."
          >
            <textarea
              rows={4}
              value={draft.card.privateInstructions ?? ''}
              onChange={(e) =>
                setDraft((d) => {
                  const card = { ...d.card }
                  if (e.target.value.trim()) card.privateInstructions = e.target.value
                  else delete card.privateInstructions
                  return { ...d, card }
                })
              }
            />
          </Field>
        )}
        <div className="studio-field">
          <label className="studio-label" htmlFor="studio-default-reply-length">
            Default reply length
          </label>
          <FormSelect
            id="studio-default-reply-length"
            label="Default reply length"
            value={draft.card.defaultReplyLength}
            options={(['short', 'default', 'long'] as const).map((value) => ({
              value,
              label: value[0]!.toUpperCase() + value.slice(1) + ' (≤ ' + REPLY_LENGTHS[value] + ' chars)'
            }))}
            onChange={(value: ReplyLength) =>
              setDraft((d) => ({ ...d, card: { ...d.card, defaultReplyLength: value } }))
            }
          />
        </div>
      </div>
    </section>
  )
}

export function MoodsSection({
  draft,
  setDraft,
  state,
  voiceOnly = false
}: {
  draft: StudioDraft
  setDraft: SetDraft
  state: MoodState
  voiceOnly?: boolean
}) {
  const {
    moodKeys,
    activeMood,
    setSelectedMood,
    renameKey,
    setRenameKey,
    newMoodKey,
    setNewMoodKey,
    newGroup,
    setNewGroup
  } = state
  const mood = draft.moods.moods[activeMood]
  // Why the last add or rename did nothing. Only the Mortar card says so: the studio's editor is as it was.
  const [faults, setFaults] = useState<{ rename?: string; mood?: string; group?: string }>({})
  const say = (field: keyof typeof faults, text: string) => {
    if (voiceOnly) setFaults((all) => ({ ...all, [field]: text }))
  }
  // A beat this mood still names after its definition went stays in reach, so its odds can be blanked.
  const beatNames = [...new Set([...(draft.moods.beats ?? []).map((b) => b.name), ...Object.keys(mood?.beats ?? {})])]
  function updateMood(key: string, next: StudioMoodEntry) {
    setDraft((d) => ({ ...d, moods: { ...d.moods, moods: { ...d.moods.moods, [key]: next } } }))
  }
  return (
    <section className="studio-section" data-section="studio-moods" aria-label="Moods">
      <h3>Moods</h3>
      <div className="studio-field">
        <label className="studio-label" htmlFor="studio-default-mood">
          Default mood
        </label>
        <FormSelect
          id="studio-default-mood"
          label="Default mood"
          value={draft.moods.default}
          options={moodKeys.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            setDraft((d) => ({ ...d, moods: { ...d.moods, default: value } }))
            setSelectedMood(value)
          }}
        />
      </div>
      <div className="studio-mood-tabs" role="tablist" aria-label="Moods">
        {moodKeys.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            tabIndex={key === activeMood ? 0 : -1}
            onKeyDown={(event) => {
              const index = moodKeys.indexOf(key)
              const target = {
                Home: 0,
                End: moodKeys.length - 1,
                ArrowLeft: (index + moodKeys.length - 1) % moodKeys.length,
                ArrowRight: (index + 1) % moodKeys.length
              }[event.key]
              if (target === undefined) return
              event.preventDefault()
              const next = moodKeys[target]
              if (!next) return
              setSelectedMood(next)
              setRenameKey(next)
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role=tab]')[target]?.focus()
            }}
            aria-selected={key === activeMood}
            className={key === activeMood ? 'studio-tab-on' : undefined}
            onClick={() => {
              setSelectedMood(key)
              setRenameKey(key)
            }}
          >
            {key}
          </button>
        ))}
      </div>
      {mood ? (
        <>
          <Field label="Rename this mood key" error={faults.rename ?? ''}>
            <span className="studio-row">
              <input
                value={renameKey}
                onChange={(e) => {
                  setRenameKey(e.target.value)
                  say('rename', '')
                }}
              />
              <button
                type="button"
                className="studio-button"
                onClick={() => {
                  const next = renameKey.trim()
                  const fault = voiceOnly ? nameFault('mood', next, Object.hasOwn(draft.moods.moods, next)) : ''
                  say('rename', fault)
                  if (fault || !next || next === activeMood || Object.hasOwn(draft.moods.moods, next)) return
                  setDraft((d) => {
                    const moods = { ...d.moods.moods }
                    moods[next] = moods[activeMood]!
                    delete moods[activeMood]
                    return {
                      ...d,
                      moods: {
                        ...d.moods,
                        default: d.moods.default === activeMood ? next : d.moods.default,
                        moods
                      }
                    }
                  })
                  setSelectedMood(next)
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="studio-button"
                disabled={moodKeys.length <= 1}
                onClick={() => {
                  setDraft((d) => {
                    const moods = { ...d.moods.moods }
                    delete moods[activeMood]
                    const rest = Object.keys(moods)
                    return {
                      ...d,
                      moods: {
                        ...d.moods,
                        default: d.moods.default === activeMood ? (rest[0] ?? '') : d.moods.default,
                        moods
                      }
                    }
                  })
                  setSelectedMood(null)
                }}
              >
                Remove
              </button>
            </span>
          </Field>
          <div className="studio-paired-fields">
            <LinesEditor
              label="Detection patterns"
              hint="One regular expression per line. Rules cost no model call."
              values={mood.patterns}
              onChange={(patterns) => updateMood(activeMood, { ...mood, patterns })}
            />
            <Field label="Tone guidance">
              <textarea
                rows={3}
                value={mood.tone}
                onChange={(e) => updateMood(activeMood, { ...mood, tone: e.target.value })}
              />
            </Field>
            <LinesEditor
              label="Openers"
              hint="Drawn about 1 reply in 3."
              values={mood.openers}
              onChange={(openers) => updateMood(activeMood, { ...mood, openers })}
            />
            <LinesEditor
              label="Endings"
              hint="Drawn about 1 reply in 4."
              values={mood.endings}
              onChange={(endings) => updateMood(activeMood, { ...mood, endings })}
            />
            <LinesEditor
              label="Faces"
              hint="One kaomoji in round brackets per line."
              values={mood.faces}
              onChange={(faces) => updateMood(activeMood, { ...mood, faces })}
            />
            <Field label="Face groups" hint="Comma-separated names of shared groups below.">
              <CommaList
                values={mood.faceGroups ?? []}
                onChange={(faceGroups) => updateMood(activeMood, { ...mood, faceGroups })}
              />
            </Field>
            {!voiceOnly && (
              <LinesEditor
                label="Stickers"
                hint="Filenames under the pack stickers folder, e.g. happy.webp."
                values={mood.stickers}
                onChange={(stickers) => updateMood(activeMood, { ...mood, stickers })}
              />
            )}
          </div>
          <fieldset className="studio-beats">
            <legend>Beats for this mood</legend>
            {beatNames.map((name) => (
              <Field key={name} label={`${name} odds (0–1, blank for off)`}>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={mood.beats?.[name] ?? ''}
                  onChange={(e) => {
                    const beats = { ...(mood.beats ?? {}) }
                    if (e.target.value === '') delete beats[name]
                    else beats[name] = Number(e.target.value)
                    updateMood(activeMood, { ...mood, beats })
                  }}
                />
              </Field>
            ))}
            {!beatNames.length && <p className="studio-hint">No beats defined yet. Add one below.</p>}
          </fieldset>
        </>
      ) : (
        <p>No moods yet. Add one below.</p>
      )}
      <Field label="New mood key" error={faults.mood ?? ''}>
        <span className="studio-row">
          <input
            value={newMoodKey}
            placeholder="calm"
            onChange={(e) => {
              setNewMoodKey(e.target.value)
              say('mood', '')
            }}
          />
          <button
            type="button"
            className="studio-button"
            onClick={() => {
              const key = newMoodKey.trim()
              const fault = voiceOnly ? nameFault('mood', key, moodKeys.includes(key)) : ''
              say('mood', fault)
              if (fault || !key || moodKeys.includes(key)) return
              setDraft((d) => ({
                ...d,
                moods: { ...d.moods, moods: { ...d.moods.moods, [key]: emptyMood() } }
              }))
              setSelectedMood(key)
              setRenameKey(key)
              setNewMoodKey('')
            }}
          >
            Add mood
          </button>
        </span>
      </Field>
      <fieldset className="studio-beats">
        <legend>Beat definitions</legend>
        {(draft.moods.beats ?? []).map((beat, i) => (
          <span key={beat.name} className="studio-row">
            <strong>{beat.name}</strong>
            <input
              aria-label={`Line for beat ${beat.name}`}
              value={beat.line}
              onChange={(e) =>
                setDraft((d) => {
                  const beats = [...(d.moods.beats ?? [])]
                  beats[i] = { ...beats[i]!, line: e.target.value }
                  return { ...d, moods: { ...d.moods, beats } }
                })
              }
            />
            <button
              type="button"
              className="studio-button"
              onClick={() =>
                setDraft((d) => ({
                  ...d,
                  moods: { ...d.moods, beats: (d.moods.beats ?? []).filter((b) => b.name !== beat.name) }
                }))
              }
            >
              Remove
            </button>
          </span>
        ))}
        <BeatAdder
          check={
            voiceOnly
              ? (name, line) =>
                  nameFault(
                    'beat',
                    name,
                    (draft.moods.beats ?? []).some((b) => b.name === name)
                  ) || (!line || line.length > 300 ? 'Write the beat line: 1 to 300 characters.' : '')
              : undefined
          }
          onAdd={(name, line) =>
            setDraft((d) => ({
              ...d,
              moods: { ...d.moods, beats: [...(d.moods.beats ?? []), { name, line }] }
            }))
          }
        />
      </fieldset>
      <fieldset className="studio-beats">
        <legend>Face groups</legend>
        {Object.entries(draft.moods.faceGroups ?? {}).map(([group, faces]) => (
          <div key={group}>
            <span className="studio-row">
              <strong>{group}</strong>
              <button
                type="button"
                className="studio-button"
                onClick={() =>
                  setDraft((d) => {
                    const faceGroups = { ...(d.moods.faceGroups ?? {}) }
                    delete faceGroups[group]
                    return { ...d, moods: { ...d.moods, faceGroups } }
                  })
                }
              >
                Remove
              </button>
            </span>
            <textarea
              aria-label={`Faces in group ${group}`}
              rows={2}
              value={faces.join('\n')}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  moods: {
                    ...d.moods,
                    faceGroups: { ...(d.moods.faceGroups ?? {}), [group]: e.target.value.split('\n') }
                  }
                }))
              }
            />
          </div>
        ))}
        <span className="studio-row">
          <input
            value={newGroup}
            placeholder="group name"
            onChange={(e) => {
              setNewGroup(e.target.value)
              say('group', '')
            }}
          />
          <button
            type="button"
            className="studio-button"
            onClick={() => {
              const group = newGroup.trim()
              const taken = Object.hasOwn(draft.moods.faceGroups ?? {}, group)
              const fault = voiceOnly ? nameFault('face group', group, taken) : ''
              say('group', fault)
              if (fault || !group || taken) return
              setDraft((d) => ({
                ...d,
                moods: { ...d.moods, faceGroups: { ...(d.moods.faceGroups ?? {}), [group]: [''] } }
              }))
              setNewGroup('')
            }}
          >
            Add group
          </button>
        </span>
        <Fault text={faults.group} />
      </fieldset>
    </section>
  )
}

export function PreviewSection({
  draft,
  state,
  title = 'Prompt Preview',
  dash = ' \u2014',
  children
}: {
  draft: StudioDraft
  state: MoodState
  title?: string
  dash?: string
  children?: ReactNode
}) {
  const { moodKeys, activeMood, setSelectedMood } = state
  const preview = useMemo(() => buildPromptPreview(draft, activeMood), [draft, activeMood])
  return (
    <section className="studio-section" data-section="studio-preview" aria-label={title}>
      <h3>{title}</h3>
      <div className="studio-field">
        <label className="studio-label" htmlFor="studio-preview-mood">
          Preview mood
        </label>
        <FormSelect
          id="studio-preview-mood"
          label="Preview mood"
          value={activeMood}
          options={moodKeys.map((value) => ({ value, label: value }))}
          onChange={setSelectedMood}
        />
      </div>
      <pre className="studio-pre">{preview.text}</pre>
      <p role="status">
        About {preview.tokens} tokens.{' '}
        {preview.tokens > PROMPT_CEILING
          ? `Over the ceiling${dash} shorten identity, rules or tone.`
          : 'Inside the ceiling.'}
      </p>
      {children}
    </section>
  )
}

export function ValidationErrors({ errors }: { errors: string[] }) {
  if (!errors.length) return null
  return (
    <ul className="studio-errors" aria-label="Validation errors">
      {errors.map((fault) => (
        <li key={fault}>{fault}</li>
      ))}
    </ul>
  )
}

type Versioned = StudioDraft & { revision: string }
const documents = ({ card, moods, lines }: StudioDraft): StudioDraft => ({ card, moods, lines })

/** A save refused because someone saved first: the draft stays, to be compared, rebased or dropped. */
export function useConflict<D extends Versioned>({
  draft,
  setDraft,
  pristine,
  setPristine,
  setStatus,
  onRebased,
  onDiscarded,
  dash = ' \u2014'
}: {
  draft: StudioDraft
  setDraft: SetDraft
  pristine: D | null
  setPristine: (next: D) => void
  setStatus: (next: string) => void
  onRebased?: () => void
  onDiscarded?: () => void
  dash?: string
}) {
  const [conflict, setConflict] = useState<D | null>(null)
  const [overlap, setOverlap] = useState<(Clash & { mineDoc: StudioDraft; theirsDoc: StudioDraft })[]>([])
  const sets = pristine && conflict ? compareDrafts(documents(pristine), draft, documents(conflict)) : null

  function clear() {
    setConflict(null)
    setOverlap([])
  }

  function raise(latest: D) {
    setConflict(latest)
    setOverlap([])
  }

  function rebase() {
    if (!conflict || !pristine || pristine.revision === conflict.revision) return
    const latest = documents(conflict)
    const found = compareDrafts(documents(pristine), draft, latest)
    setPristine(conflict)
    setDraft(rebaseLeaves(latest, found.localOnly))
    onRebased?.()
    if (!found.overlapping.length) {
      clear()
      setStatus(`Now on the latest revision. Your edits are re-applied${dash} review and save.`)
    } else {
      setOverlap(found.clashes.map((clash) => ({ ...clash, mineDoc: draft, theirsDoc: latest })))
      setStatus(
        `${found.localOnly.length} of your edits moved onto the latest revision. ` +
          `${found.overlapping.length} need your call below.`
      )
    }
  }

  function resolve(path: string, keepMine: boolean) {
    const row = overlap.find((entry) => entry.path === path)
    const rest = overlap.filter((entry) => entry.path !== path)
    if (row) setDraft((d) => takeSide(d, keepMine ? row.mineDoc : row.theirsDoc, row.keys))
    setOverlap(rest)
    if (!rest.length) {
      setConflict(null)
      setStatus(`All conflicts resolved${dash} review and save.`)
    }
  }

  function discard() {
    if (!conflict) return
    setDraft(documents(conflict))
    setPristine(conflict)
    clear()
    onDiscarded?.()
    setStatus('Draft replaced with the latest revision.')
  }

  return { conflict, sets, overlap, dash, clear, raise, rebase, resolve, discard }
}

export function ConflictPanel({
  base,
  state,
  revisionLength,
  whole = false
}: {
  base: string
  /** Names a removed value "Removed" and shows both sides of a choice uncut. */
  whole?: boolean
  /** Shows only the start of each revision. */
  revisionLength?: number
  state: Pick<ReturnType<typeof useConflict>, 'sets' | 'overlap' | 'dash' | 'rebase' | 'resolve' | 'discard'> & {
    conflict: Versioned | null
  }
}) {
  const { conflict, sets: conflictSets, overlap, dash, rebase, resolve, discard } = state
  if (!conflict || !conflictSets) return null
  const removed = whole ? 'Removed' : undefined
  const both = (keys: string[]) =>
    conflictSets.clashes.some((clash) => clash.keys.every((key, index) => keys[index] === key))
  return (
    <div className="studio-banner" role="alert">
      <p>
        The server is at revision {conflict.revision.slice(0, revisionLength)}; you saved from{' '}
        {base.slice(0, revisionLength)}. Your draft is untouched.
      </p>
      {base !== conflict.revision && (
        <>
          <p className="studio-hint">
            Your changes ({conflictSets.local.length}) against theirs ({conflictSets.remote.length}). Only the edits you
            listed move across{dash} nothing you did not touch is replayed.
          </p>
          {conflictSets.local.length > 0 && (
            <ul>
              {conflictSets.local.map((leaf) => (
                <li key={'yours-' + leaf.path}>
                  <code>{leaf.path}</code>: {formatLeafValue(leaf.before, removed)} →{' '}
                  {formatLeafValue(leaf.after, removed)} {both(leaf.keys) && <strong>(also changed by them)</strong>}
                </li>
              ))}
            </ul>
          )}
          {conflictSets.remote.length > 0 && (
            <ul>
              {conflictSets.remote.map((leaf) => (
                <li key={'theirs-' + leaf.path}>
                  <code>{leaf.path}</code>: {formatLeafValue(leaf.before, removed)} →{' '}
                  {formatLeafValue(leaf.after, removed)} {both(leaf.keys) && <strong>(also changed by you)</strong>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {overlap.length > 0 && (
        <>
          <p>Changed by both{dash} your call on each:</p>
          <ul>
            {overlap.map((row) => (
              <li key={row.path}>
                <code>{row.path}</code>
                {dash} theirs: {formatLeafValue(row.theirs, removed, whole)} · yours:{' '}
                {formatLeafValue(row.mine, removed, whole)}{' '}
                <span className="studio-row">
                  <button type="button" className="studio-button" data-choice onClick={() => resolve(row.path, true)}>
                    Use mine
                  </button>
                  <button type="button" className="studio-button" onClick={() => resolve(row.path, false)}>
                    Keep theirs
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <span className="studio-row">
        {base !== conflict.revision && (
          <button type="button" className="studio-button" onClick={rebase}>
            Rebase my edits onto latest
          </button>
        )}
        <button type="button" className="studio-button" onClick={discard}>
          Discard my changes
        </button>
      </span>
    </div>
  )
}

/* ── the editor ── */

export interface StudioEditorProps {
  id?: string
  mode: 'create' | 'import' | 'edit'
}

const editorSections = [
  ['studio-identity', 'Identity'],
  ['studio-moods', 'Moods'],
  ['studio-lines', 'Fixed Lines'],
  ['studio-expressions', 'Expressions'],
  ['studio-footer', 'Tool Footer'],
  ['studio-preview', 'Prompt Preview'],
  ['studio-review', 'Review']
] as const
export default function StudioEditor({ id, mode }: StudioEditorProps) {
  const section = useSection(editorSections)
  const [packId, setPackId] = useState(id ?? '')
  const [pristine, setPristine] = useState<StudioDoc | null>(null)
  const [draft, setDraft] = useState<StudioDraft>(blankDraft)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(mode === 'edit')
  const [errors, setErrors] = useState<string[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [copyId, setCopyId] = useState('')
  const [sourceOptions, setSourceOptions] = useState<{ id: string; displayName: string }[]>([])
  const [sourceId, setSourceId] = useState('')
  const [simError, setSimError] = useState<string | null>(null)
  const [readbackStale, setReadbackStale] = useState(false)
  const draftRef = useRef(draft)
  draftRef.current = draft

  useEffect(() => {
    if (mode !== 'edit' || !id) return
    let live = true
    setLoading(true)
    getStudio(id).then(
      (doc) => {
        if (!live) return
        setPristine(doc)
        setDraft({ card: doc.card, moods: doc.moods, lines: doc.lines })
        setPackId(doc.id)
        setSelectedMood(doc.moods.default)
        setRenameKey(doc.moods.default)
        setLoading(false)
      },
      (e) => {
        if (!live) return
        setLoadError(e instanceof StudioError ? `Could not load this pack (${e.code}).` : 'Could not load this pack.')
        setLoading(false)
      }
    )
    return () => {
      live = false
    }
  }, [mode, id])

  useEffect(() => {
    if (mode !== 'import') return
    let live = true
    core
      .characters()
      .then((data) => {
        if (live) setSourceOptions(data.characters.map((c) => ({ id: c.id, displayName: c.displayName })))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [mode])

  const pristineDocs: StudioDraft | null = pristine
    ? { card: pristine.card, moods: pristine.moods, lines: pristine.lines }
    : null
  const dirty = pristineDocs !== null && JSON.stringify(pristineDocs) !== JSON.stringify(draft)
  useUnsavedWarning(dirty)

  const moodState = useMoodState(draft)
  const { moodKeys, activeMood, setSelectedMood, setRenameKey } = moodState
  const conflicts = useConflict<StudioDoc>({
    draft,
    setDraft,
    pristine,
    setPristine,
    setStatus,
    onRebased: () => setReadbackStale(false),
    onDiscarded: () => setErrors([])
  })

  async function saveEdit() {
    if (!id || !pristine || saving) return
    const base = pristine
    const sent = draft
    const faults = validateDraft(id, sent)
    setErrors(faults)
    if (faults.length) return
    const { patch, changed } = diffDocs({ card: base.card, moods: base.moods, lines: base.lines }, sent)
    if (!changed.length) {
      setStatus('No changes to save.')
      return
    }
    setSaving(true)
    try {
      const answer = await putStudio(id, base.revision, patch)
      // Read back the authoritative pack. Edits typed while saving are kept by
      // replaying only their own leaves over what the server stored.
      let fresh: StudioDoc | null = null
      try {
        fresh = await getStudio(id)
      } catch {
        fresh = null
      }
      const ongoing = diffDocs(sent, draftRef.current)
      if (fresh) {
        const authoritative: StudioDraft = { card: fresh.card, moods: fresh.moods, lines: fresh.lines }
        setPristine(fresh)
        setDraft(ongoing.changed.length ? applyStudioPatch(authoritative, ongoing.patch) : authoritative)
        setReadbackStale(false)
        conflicts.clear()
        setStatus(
          ongoing.changed.length
            ? `Saved ${changed.join(', ')}. Revision ${fresh.revision}. Your newer edits are kept above.`
            : `Saved ${changed.join(', ')}. Revision ${fresh.revision}.`
        )
      } else {
        const saved: StudioDoc = { ...base, ...sent, revision: answer.revision }
        const savedDocs: StudioDraft = { card: saved.card, moods: saved.moods, lines: saved.lines }
        setPristine(saved)
        setDraft(ongoing.changed.length ? applyStudioPatch(savedDocs, ongoing.patch) : savedDocs)
        setReadbackStale(true)
        conflicts.clear()
        setStatus(
          `Saved revision ${answer.revision}, but the fresh pack could not be read back. ` +
            'What you see is your saved text — reload this page before editing further.'
        )
      }
    } catch (e) {
      if (e instanceof StudioError && (e.status === 409 || e.code === 'stale_revision')) {
        try {
          conflicts.raise(await getStudio(id))
        } catch {
          conflicts.raise(base)
        }
        setStatus('Someone else saved first. Your draft is kept — compare below.')
      } else {
        setStatus(e instanceof StudioError ? `Save failed (${e.code}). Your draft is kept.` : 'Save failed.')
      }
    } finally {
      setSaving(false)
    }
  }

  async function saveNew(uploaded?: StudioDraft) {
    const body = uploaded ?? draft
    const faults = [
      ...validateId(packId),
      ...validateCard({ ...body.card, id: packId }),
      ...validateMoods(body.moods),
      ...validateLines(body.lines)
    ]
    setErrors(faults)
    if (faults.length || !packId) return
    setSaving(true)
    try {
      const answer = await postStudio({
        id: packId,
        card: { ...body.card, id: packId },
        moods: body.moods,
        lines: body.lines
      })
      setStatus(`Created ${answer.id}.`)
      location.assign(studioHref(studioPaths.edit(answer.id)))
    } catch (e) {
      setStatus(e instanceof StudioError ? `Create failed (${e.code}).` : 'Create failed.')
    } finally {
      setSaving(false)
    }
  }

  async function saveCopy(fromId: string, newId: string) {
    const faults = validateId(newId)
    setErrors(faults)
    if (faults.length || !fromId || !newId) {
      if (!fromId) setStatus('Pick a pack to copy from.')
      return
    }
    setSaving(true)
    try {
      const answer = await postStudio({ id: newId, sourceId: fromId })
      setStatus(`Copied as ${answer.id}.`)
      location.assign(studioHref(studioPaths.edit(answer.id)))
    } catch (e) {
      setStatus(e instanceof StudioError ? `Copy failed (${e.code}).` : 'Copy failed.')
    } finally {
      setSaving(false)
    }
  }

  function onUploadFile(file: File) {
    setStatus('')
    // Uploads are parsed as JSON text and shape-checked. They are never evaluated.
    if (file.size > 262144) {
      setErrors(['That file is over 256 KB. Export a single pack document instead.'])
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      let raw: unknown
      try {
        raw = JSON.parse(String(reader.result ?? ''))
      } catch {
        setErrors(['That file is not valid JSON.'])
        return
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setErrors(['That file does not hold a pack document.'])
        return
      }
      const doc = raw as Record<string, unknown>
      const candidate = (doc.card && doc.moods && doc.lines ? doc : doc.pack) as Record<string, unknown> | undefined
      if (
        !candidate ||
        typeof candidate.card !== 'object' ||
        typeof candidate.moods !== 'object' ||
        typeof candidate.lines !== 'object'
      ) {
        setErrors(['That file must hold typed card, moods and lines documents.'])
        return
      }
      const next = candidate as unknown as StudioDraft
      const fileId =
        (typeof doc.id === 'string' && doc.id) ||
        (typeof next.card?.id === 'string' && next.card.id) ||
        file.name.replace(/\.[^.]*$/, '')
      let faults: string[]
      try {
        faults = validateDraft(fileId, next)
      } catch {
        faults = ['Check the fields and value types in card, moods and lines.']
      }
      setErrors(faults)
      if (faults.length) {
        setStatus('That file failed validation. Nothing was loaded.')
        return
      }
      setDraft(next)
      setPackId(fileId)
      setSelectedMood(next.moods.default)
      setStatus(`Loaded ${file.name} into the form. Review, then create.`)
    }
    reader.readAsText(file)
  }

  if (mode === 'edit' && !id) return <p role="alert">No character id in the route.</p>
  if (loading) return <Loading>Loading…</Loading>
  if (loadError) return <p role="alert">{loadError}</p>

  const title =
    mode === 'edit' ? draft.card.displayName || packId : mode === 'create' ? 'New character' : 'Import character'
  const readOnly = mode === 'edit' && pristine !== null && !pristine.writable

  return (
    <div className="studio-editor">
      <nav className="studio-crumb" aria-label="Breadcrumb">
        <a href={studioHref(studioPaths.catalogue)}>Character Studio</a>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{title}</span>
      </nav>
      <div className="studio-head">
        <h1 className="studio-title">{title}</h1>
        <div className="studio-actions">
          <button
            type="button"
            className="studio-button"
            onClick={() => {
              setSimError(null)
              openStudioSimulator({ ...draft, moodKey: activeMood }, setSimError)
            }}
          >
            Preview Conversation
          </button>
          {!readOnly && (
            <a className="studio-button studio-primary" href="#studio-review">
              Review Changes
            </a>
          )}
        </div>
      </div>
      {simError && (
        <p className="studio-banner" role="alert">
          {simError}
        </p>
      )}
      {readOnly && (
        <p className="studio-banner" role="note">
          This is a built-in repository pack and cannot be edited here. Make an editable copy with a distinct id, then
          edit the copy.
        </p>
      )}
      {readOnly ? (
        <section className="studio-section" aria-label="Copy this pack">
          {id && <PortraitUpload kind="characters" id={id} />}
          <Field label="New id for the editable copy" hint="Lowercase letters, digits, - or _, up to 64 characters.">
            <input value={copyId} placeholder="my-character" onChange={(e) => setCopyId(e.target.value)} />
          </Field>
          <button
            type="button"
            className="studio-button studio-primary"
            disabled={saving || !copyId}
            onClick={() => {
              if (id) void saveCopy(id, copyId)
            }}
          >
            Copy to editable pack
          </button>
          {status && <p role="status">{status}</p>}
        </section>
      ) : (
        <div className="studio-body">
          <div className="studio-sections">
            <WorkspaceTabs
              label="Editor sections"
              entries={editorSections.map(([key, label]) => ({ href: '#' + key, label, active: section === key }))}
            />
          </div>
          <div className="studio-form">
            {section === 'studio-identity' && mode !== 'edit' && (
              <section className="studio-section" aria-label="Pack id">
                <Field label="Pack id" hint="Folder name and card id. Lowercase, up to 64 characters.">
                  <input value={packId} placeholder="my-character" onChange={(e) => setPackId(e.target.value)} />
                </Field>
              </section>
            )}
            {section === 'studio-identity' && mode === 'import' && (
              <section className="studio-section" aria-label="Import source">
                <h3>Copy from an existing pack</h3>
                <div className="studio-field">
                  <label className="studio-label" htmlFor="studio-source-pack">
                    Source pack
                  </label>
                  <FormSelect
                    id="studio-source-pack"
                    label="Source pack"
                    value={sourceId}
                    onChange={setSourceId}
                    options={[
                      { value: '', label: 'Pick a pack…' },
                      ...sourceOptions.map((c) => ({ value: c.id, label: c.displayName + ' (' + c.id + ')' }))
                    ]}
                  />
                </div>
                <Field label="New id for the copy">
                  <input value={copyId} placeholder="my-character" onChange={(e) => setCopyId(e.target.value)} />
                </Field>
                <button
                  type="button"
                  className="studio-button"
                  disabled={saving}
                  onClick={() => void saveCopy(sourceId, copyId || packId)}
                >
                  Copy pack
                </button>
                <h3>Or upload a typed pack document</h3>
                <p className="studio-hint">
                  JSON only, up to 256 KB. The file is parsed as data and validated — never run.
                </p>
                <FileInput
                  aria-label="Upload a typed pack document"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) onUploadFile(file)
                    e.target.value = ''
                  }}
                />
                {!!errors.length && (
                  <ul className="studio-error" role="alert">
                    {errors.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                )}
                {status && <p role="status">{status}</p>}
              </section>
            )}

            {section === 'studio-identity' && (
              <IdentitySection draft={draft} setDraft={setDraft} id={mode === 'edit' ? id : undefined} />
            )}

            {section === 'studio-moods' && <MoodsSection draft={draft} setDraft={setDraft} state={moodState} />}

            {section === 'studio-lines' && (
              <section className="studio-section" data-section="studio-lines" aria-label="Fixed lines">
                <h3>Fixed Lines</h3>
                <div className="studio-paired-fields">
                  {LINE_KINDS.map((kind) => (
                    <Field key={kind} label={kind}>
                      <input
                        value={draft.lines[kind] ?? ''}
                        maxLength={300}
                        onChange={(e) => setDraft((d) => ({ ...d, lines: { ...d.lines, [kind]: e.target.value } }))}
                      />
                    </Field>
                  ))}
                </div>
                <details className="studio-options">
                  <summary>Optional Lines</summary>
                  <div className="studio-paired-fields">
                    {OPTIONAL_LINES.map((kind) => (
                      <Field key={kind} label={kind}>
                        <input
                          value={draft.lines[kind] ?? ''}
                          maxLength={300}
                          placeholder="Leave blank to use the neutral fallback"
                          onChange={(e) =>
                            setDraft((d) => {
                              const lines = { ...d.lines }
                              if (e.target.value) lines[kind] = e.target.value
                              else delete lines[kind]
                              return { ...d, lines }
                            })
                          }
                        />
                      </Field>
                    ))}
                  </div>
                </details>
              </section>
            )}

            {section === 'studio-expressions' && (
              <section className="studio-section" data-section="studio-expressions" aria-label="Expressions">
                <h3>Expressions</h3>
                {id && pristine ? (
                  <ExpressionGallery id={id} writable={pristine.writable} />
                ) : (
                  <p>Save this pack to add expressions.</p>
                )}
                {moodKeys.map((key) => (
                  <p key={key}>
                    <strong>{key}:</strong> {draft.moods.moods[key]!.stickers.filter(Boolean).join(', ') || 'text only'}
                  </p>
                ))}
                <p>
                  <a href={studioHref(studioPaths.simulator)} target="_blank" rel="noreferrer">
                    Open the simulator
                  </a>{' '}
                  to preview replies with their expressions.
                </p>
              </section>
            )}

            {section === 'studio-footer' && (
              <section className="studio-section" data-section="studio-footer" aria-label="Tool footer">
                <h3>Tool Footer</h3>
                <p className="studio-hint">
                  Tool wording is owned by the footer editor so two writers never fight over one file. This section
                  shows what the draft carries.
                </p>
                <p>
                  Icon: {draft.card.toolFooter?.icon ?? '(code default)'} · Labels:{' '}
                  {Object.keys(draft.card.toolFooter?.labels ?? {}).length || 'none set'}
                </p>
                {mode === 'edit' && id && (
                  <p>
                    <a href={studioHref(studioPaths.footer(id))}>Edit tool wording</a>
                  </p>
                )}
              </section>
            )}

            {section === 'studio-preview' && <PreviewSection draft={draft} state={moodState} />}

            {section === 'studio-review' && (
              <section className="studio-section" data-section="studio-review" aria-label="Review and save">
                <h3>Review Changes</h3>
                {mode === 'edit' ? (
                  <>
                    <p>
                      {dirty
                        ? `Changed: ${diffDocs({ card: pristine!.card, moods: pristine!.moods, lines: pristine!.lines }, draft).changed.join(', ') || 'formatting only'}.`
                        : 'No unsaved changes.'}
                    </p>
                    <ConflictPanel base={pristine!.revision} state={conflicts} />
                  </>
                ) : (
                  <p>Creating a new pack runs the full start-up validator on the server before anything is written.</p>
                )}
                <ValidationErrors errors={errors} />
                {readbackStale && (
                  <p className="studio-banner" role="status">
                    Saved, but the fresh pack could not be read back. What you see is your saved text — reload this page
                    before editing further.
                  </p>
                )}
                {mode === 'edit' ? (
                  <button
                    type="button"
                    className="studio-button studio-primary"
                    disabled={saving || !dirty}
                    onClick={saveEdit}
                  >
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="studio-button studio-primary"
                    disabled={saving}
                    onClick={() => saveNew()}
                  >
                    {saving ? 'Creating…' : 'Create character'}
                  </button>
                )}
                {pristine && (
                  <p className="studio-hint">
                    Revision {pristine.revision} · {pristine.source === 'data' ? 'Editable pack' : 'Built-in pack'}.
                    {mode === 'edit' && id && (
                      <>
                        {' '}
                        <a href={studioHref(studioPaths.footer(id))}>Tool wording</a>
                      </>
                    )}
                  </p>
                )}
                {status && <p role="status">{status}</p>}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function BeatAdder({
  onAdd,
  check
}: {
  onAdd: (name: string, line: string) => void
  check?: ((name: string, line: string) => string) | undefined
}) {
  const [fault, setFault] = useState('')
  const [name, setName] = useState('')
  const [line, setLine] = useState('')
  return (
    <span className="studio-row">
      <input
        aria-label="New beat name"
        value={name}
        placeholder="beat name"
        onChange={(e) => {
          setName(e.target.value)
          setFault('')
        }}
      />
      <input
        aria-label="New beat line"
        value={line}
        placeholder="one line of guidance"
        onChange={(e) => {
          setLine(e.target.value)
          setFault('')
        }}
      />
      <button
        type="button"
        className="studio-button"
        onClick={() => {
          const why = check?.(name.trim(), line.trim()) ?? ''
          setFault(why)
          if (why || !name.trim() || !line.trim()) return
          onAdd(name.trim(), line.trim())
          setName('')
          setLine('')
        }}
      >
        Add beat
      </button>
      <Fault text={fault} />
    </span>
  )
}

/* ── WhatsApp simulator: same-origin tab, draft arrives only via opener handshake ── */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
      return <code key={keyPrefix + i}>{part.slice(1, -1)}</code>
    const bolded = part.split(/(\*\*[^*]+\*\*|__[^_]+__)/g).map((chunk, j) => {
      const bold = /^(\*\*|__)(.+)\1$/.exec(chunk)
      if (bold) return <strong key={keyPrefix + i + 'b' + j}>{bold[2]}</strong>
      const italic = /^(_[^_]+_|~[^~]+~|\*[^*]+\*)$/.exec(chunk)
      if (italic) {
        const inner = italic[1]!.slice(1, -1)
        return chunk.startsWith('~') ? (
          <del key={keyPrefix + i + 'i' + j}>{inner}</del>
        ) : (
          <em key={keyPrefix + i + 'i' + j}>{inner}</em>
        )
      }
      return <span key={keyPrefix + i + 't' + j}>{chunk}</span>
    })
    return <span key={keyPrefix + i}>{bolded}</span>
  })
}

function scoreMood(moods: StudioDraft['moods'], text: string): { key: string; offline: boolean } {
  for (const [key, entry] of Object.entries(moods.moods)) {
    for (const pattern of entry.patterns) {
      if (!pattern.trim()) continue
      try {
        if (new RegExp(pattern, 'iu').test(text)) return { key, offline: true }
      } catch {
        continue
      }
    }
  }
  return { key: moods.default, offline: true }
}

export function StudioSimulator() {
  const [draft, setDraft] = useState<(StudioDraft & { moodKey?: string }) | null>(null)
  const [probe, setProbe] = useState('')
  const [turns, setTurns] = useState<{ member: string; reply: string; mood: string; time: string }[]>([])
  const [details, setDetails] = useState(false)
  const [packs, setPacks] = useState<{ id: string; displayName: string; hasPortrait?: boolean }[]>([])
  const [fault, setFault] = useState('')
  const [selectedPack, setSelectedPack] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const [waiting, setWaiting] = useState(true)
  const [fromEditor, setFromEditor] = useState(false)
  useEffect(() => {
    if (waiting || fromEditor) return
    let live = true
    core.characters().then(
      ({ characters }) => {
        if (!live) return
        setPacks(characters)
        setSelectedPack((characters.find((p) => p.id === 'example') ?? characters[0])?.id ?? '')
      },
      () => {
        if (live) setFault('Persona catalogue unavailable.')
      }
    )
    return () => {
      live = false
    }
  }, [waiting, fromEditor])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns])
  useEffect(() => {
    if (!selectedPack) return
    let live = true
    setFault('')
    getStudio(selectedPack).then(
      (doc) => {
        if (live) {
          setDraft(doc)
          setTurns([])
          setProbe('')
        }
      },
      () => {
        if (live) setFault('Persona could not be loaded.')
      }
    )
    return () => {
      live = false
    }
  }, [selectedPack])
  useEffect(() => {
    // Explicit opener handshake: announce readiness, accept the draft only from
    // the same-origin opener. A tab opened directly keeps its empty state.
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin) return
      if (event.source !== window.opener) return
      const data = event.data as { type?: string; draft?: StudioDraft & { moodKey?: string } } | null
      if (data?.type !== SIMULATOR_DRAFT || !data.draft) return
      window.removeEventListener('message', onMessage)
      window.clearTimeout(timer)
      setFromEditor(true)
      setDraft(data.draft)
      setWaiting(false)
    }
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      setWaiting(false)
    }, 15000)
    window.addEventListener('message', onMessage)
    try {
      if (window.opener && window.opener !== window)
        window.opener.postMessage({ type: SIMULATOR_READY }, location.origin)
      else {
        window.clearTimeout(timer)
        setWaiting(false)
      }
    } catch {
      window.clearTimeout(timer)
      setWaiting(false)
    }
    return () => {
      window.removeEventListener('message', onMessage)
      window.clearTimeout(timer)
    }
  }, [])

  const packOptions = packs.map((p) => ({ value: p.id, label: p.displayName + ' (' + p.id + ')' }))
  if (waiting) return <p role="status">Waiting for the editor tab…</p>
  if (!draft && selectedPack && !fault) return <Loading />
  if (!draft)
    return (
      <section className="dashboard-pane studio-sim">
        <h2>WhatsApp Simulator</h2>
        <p>Open Preview Conversation in the editor to test an unsaved draft, or select a saved persona.</p>
        <div className="studio-field">
          <label htmlFor="saved-persona">Saved persona</label>
          <FormSelect
            id="saved-persona"
            label="Saved persona"
            value={selectedPack}
            options={[{ value: '', label: 'Choose a persona' }, ...packOptions]}
            onChange={setSelectedPack}
          />
        </div>
        {fault && <p role="alert">{fault}</p>}
      </section>
    )
  const match = probe.trim() ? scoreMood(draft.moods, probe.trim()) : null
  const shown = match ? draft.moods.moods[match.key] : draft.moods.moods[draft.moodKey ?? draft.moods.default]
  const tokens = estimateTokens(buildPromptPreview(draft, match?.key ?? draft.moodKey ?? draft.moods.default).text)

  const title = draft.card.displayName || 'Untitled character'
  const portrait = (
    <ProfileImage
      kind="characters"
      id={draft.card.id}
      configured={packs.find((p) => p.id === draft.card.id)?.hasPortrait}
      fallback={<img src={motif(draft.card.id)} alt="" />}
    />
  )
  const mood = match?.key ?? draft.moodKey ?? draft.moods.default
  function submit() {
    if (!probe.trim() || !draft) return
    const reply = shown?.openers.find((line) => line.trim()) ?? draft.lines.fallback ?? 'No opener configured.'
    setTurns((previous) => [
      ...previous,
      {
        member: probe.trim(),
        reply,
        mood,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ])
    setProbe('')
  }
  return (
    <section className="wa-sim" aria-label="WhatsApp simulator">
      <aside className="wa-list">
        <h2>
          <MessagesSquare size={18} /> Chats
        </h2>
        <div className="wa-chat-item">
          {portrait}
          <div>
            <strong>{title}</strong>
            <small>Persona preview</small>
          </div>
        </div>
        <p>Messages stay in this preview.</p>
      </aside>
      <section className="wa-convo" aria-label="Conversation">
        <div className="wa-head">
          {portrait}
          <div>
            {fromEditor ? (
              <strong>{title}</strong>
            ) : (
              <FormSelect
                label="Saved persona"
                value={selectedPack}
                options={packOptions}
                onChange={(value) => {
                  setDraft(null)
                  setSelectedPack(value)
                }}
              />
            )}
            <small>WhatsApp simulator</small>
          </div>
          <button
            type="button"
            aria-label="Reset chat"
            disabled={!turns.length}
            onClick={() => {
              setTurns([])
              setProbe('')
            }}
          >
            <ListRestart size={20} />
          </button>
          <button type="button" aria-label="Turn details" aria-expanded={details} onClick={() => setDetails(!details)}>
            <Info size={19} />
          </button>
        </div>
        <div className="wa-log" ref={log} role="log" aria-label="Messages">
          <small className="wa-date">Today</small>
          {!turns.length && (
            <div className="wa-row aira">
              <div className="wa-bubble">
                {renderInline(shown?.openers.find(Boolean) || 'Type a message to test this persona.', 'greeting')}
              </div>
            </div>
          )}
          {turns.map((turn, i) => (
            <div key={i} className="wa-turn">
              <div className="wa-row">
                <div className="wa-bubble">
                  {turn.member}
                  <time>{turn.time}</time>
                </div>
              </div>
              <div className="wa-row aira">
                <div className="wa-bubble">
                  {renderInline(turn.reply, String(i))}
                  <time>{turn.time} · ✓✓</time>
                </div>
              </div>
            </div>
          ))}
        </div>
        <form
          className="wa-composer"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <UserRound aria-hidden="true" size={19} />
          <input
            aria-label="Try a message"
            placeholder="Type a message"
            value={probe}
            onChange={(e) => setProbe(e.target.value)}
          />
          <button type="submit" aria-label="Send preview message" disabled={!probe.trim()}>
            <Send size={19} />
          </button>
        </form>
      </section>
      {details && (
        <aside className="wa-details">
          <h3>Turn Details</h3>
          <p>Synthetic preview. Mood rules run locally.</p>
          <dl>
            <dt>Mood</dt>
            <dd>{match?.key ?? turns.at(-1)?.mood ?? mood}</dd>
            <dt>Reply limit</dt>
            <dd>{REPLY_LENGTHS[draft.card.defaultReplyLength]} characters</dd>
            <dt>Estimated prompt</dt>
            <dd>{tokens} tokens</dd>
          </dl>
          <details>
            <summary>Fixed lines</summary>
            {Object.entries(draft.lines)
              .filter(([, v]) => v)
              .map(([key, line]) => (
                <p key={key}>
                  <b>{key}</b>
                  <br />
                  {renderInline(line, key)}
                </p>
              ))}
          </details>
        </aside>
      )}
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Button, ConfirmAction } from '@/components/ui'
import { ApiError, call, STALE_MESSAGE } from './agent'
import { Loading } from './loading'
import {
  blankDraft,
  compareDrafts,
  diffDocs,
  isFace,
  MOOD_KEY,
  rebaseLeaves,
  validateCard,
  validateMoods,
  type StudioCard,
  type StudioDraft,
  type StudioMoodsDoc,
  type StudioPatch
} from './studio-client'
import {
  ConflictPanel,
  IdentitySection,
  MoodsSection,
  PreviewSection,
  useConflict,
  useMoodState,
  useSection,
  useUnsavedWarning,
  ValidationErrors
} from './studio-editor'
import { WorkspaceTabs } from './workspace-tools'

// The one voice card both Mortar groups share, in the studio's own editor (docs/trd/agent.md#card).

interface CardAnswer {
  inUse: 'default' | 'edited'
  revision: string
  defaultChanged: boolean
  broken: boolean
  unknown: boolean
  stuck: boolean
  same: boolean
  /** The staff group's card is an edited one. */
  otherEdited?: boolean
  card: StudioCard
  moods: StudioMoodsDoc
  rules: { external: string; internal: string }
}
/** The answer as the studio's documents. A Mortar card has no fixed lines to edit. */
type CardView = CardAnswer & { lines: Record<string, string> }

const sections = [
  ['studio-identity', 'Identity'],
  ['studio-moods', 'Moods'],
  ['studio-preview', 'Assembled Prompt'],
  ['studio-review', 'Review']
] as const

const SAVED = 'Saved. Both groups use it from the next message.'
const BACK = 'Back to the default. Both groups use it from the next message.'
const FAILED = 'Not saved. Try again.'
/** What a write answered: `same` is null when the two cards could not be read back. */
type Written = { revision: string; same?: boolean | null }
const outcome = (same: boolean | null | undefined, done: string) =>
  same === false
    ? 'Saved, but the two groups use different cards.'
    : same === null
      ? 'Saved. Could not check that both groups use it.'
      : done

const load = () => call<CardAnswer>('card').then((answer): CardView => ({ ...answer, lines: {} }))
const documents = ({ card, moods, lines }: StudioDraft): StudioDraft => ({ card, moods, lines })

/** A mood's stickers are not the owner's to send, and the server refuses a patch that names them. */
function withoutStickers(patch: StudioPatch): StudioPatch {
  const moods = patch.moods?.moods
  if (!moods) return patch
  const each = Object.entries(moods).map(([key, mood]) => {
    if (!mood) return [key, mood]
    const { stickers: _stickers, ...voice } = mood
    return [key, voice]
  })
  return { ...patch, moods: { ...patch.moods, moods: Object.fromEntries(each) } as StudioPatch['moods'] }
}

/** The draft as it is saved: a one-per-line field's blank lines are left out. What is on the page stays as typed. */
function tidy({ card, moods, lines }: StudioDraft): StudioDraft {
  const written = (values: string[]) => values.filter((value) => value.trim())
  const each = Object.entries(moods.moods).map(([key, mood]) => {
    const { patterns, openers, endings, faces } = mood
    const kept = { patterns: written(patterns), openers: written(openers), endings: written(endings) }
    return [key, { ...mood, ...kept, faces: written(faces) }]
  })
  const groups = moods.faceGroups && Object.entries(moods.faceGroups).map(([name, faces]) => [name, written(faces)])
  return {
    card: { ...card, speechRules: written(card.speechRules) },
    moods: { ...moods, ...(groups ? { faceGroups: Object.fromEntries(groups) } : {}), moods: Object.fromEntries(each) },
    lines
  }
}

/** The studio's checks, and those the server makes beyond them. */
function cardFaults({ card, moods }: StudioDraft): string[] {
  const faults = [...validateCard(card), ...validateMoods(moods)]
  const reserved = (name: string) => name === 'constructor' || name === 'prototype'
  for (const [group, faces] of Object.entries(moods.faceGroups ?? {})) {
    if (!MOOD_KEY.test(group) || reserved(group)) faults.push(`moods.faceGroups: "${group}" is not a valid group name.`)
    if (!faces.length) faults.push(`moods.faceGroups.${group}: add a face, or remove the group.`)
    for (const face of faces)
      if (!isFace(face)) faults.push(`moods.faceGroups.${group}: "${face}" is not one kaomoji in round brackets.`)
  }
  const names = (moods.beats ?? []).map((beat) => beat.name)
  for (const name of new Set(names.filter((name, index) => names.indexOf(name) !== index)))
    faults.push(`moods.beats: two beats are named "${name}". Remove one.`)
  for (const name of [...names, ...Object.keys(moods.moods)])
    if (reserved(name)) faults.push(`moods: "${name}" is a reserved name.`)
  return [...new Set(faults)]
}

/** Why a save was refused, when trying again would not help. */
function refusal(error: unknown): string {
  if (!(error instanceof ApiError) || (error.status >= 500 && !error.reason)) return FAILED
  if (error.reason) return `Not saved: ${error.reason}`
  if (error.code === 'field_locked') return 'Not saved: part of this change is locked.'
  if (error.code === 'invalid_body') return 'Not saved: the server does not accept this card.'
  return FAILED
}

export default function AgentCard() {
  const section = useSection(sections)
  /** The card as last read, for what the page says about it. */
  const [latest, setLatest] = useState<CardView | null>(null)
  /** The card the draft was made from. */
  const [pristine, setPristine] = useState<CardView | null>(null)
  const [draft, setDraft] = useState<StudioDraft>(blankDraft)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [focusState, setFocusState] = useState(0)
  const stateLine = useRef<HTMLParagraphElement>(null)
  const review = useRef<HTMLElement>(null)
  /** Set by a choice in the conflict panel, whose button is gone once made: which choice to go to next. */
  const [next, setNext] = useState<{ index: number } | null>(null)
  useEffect(() => {
    if (!next) return
    const choices = review.current?.querySelectorAll<HTMLButtonElement>('[data-choice]')
    const target = choices?.[Math.min(next.index, choices.length - 1)]
    ;(target ?? review.current?.querySelector<HTMLButtonElement>('[data-save]'))?.focus()
  }, [next])

  const moods = useMoodState(draft)
  const conflicts = useConflict<CardView>({
    // What a save would send: a blank line is no change, and no clash.
    draft: tidy(draft),
    setDraft,
    pristine,
    setPristine,
    setStatus,
    onDiscarded: () => setErrors([]),
    dash: ':'
  })
  const dirty = pristine !== null && JSON.stringify(documents(pristine)) !== JSON.stringify(draft)
  // An edit left to choose between is in neither the draft nor the card, and is still unsaved.
  const unresolved = conflicts.overlap.length > 0
  const unsaved = dirty || unresolved
  useUnsavedWarning(unsaved)

  /** Takes a freshly read card as both the draft and what it is compared with. */
  function adopt(card: CardView) {
    setLatest(card)
    setPristine(card)
    setDraft(documents(card))
    setErrors([])
    conflicts.clear()
  }

  function read() {
    load().then(
      (card) => {
        // Only now: until then the page would show the card it had before.
        setFailed(false)
        adopt(card)
        moods.setSelectedMood(card.moods.default)
        moods.setRenameKey(card.moods.default)
      },
      () => setFailed(true)
    )
  }
  useEffect(read, [])

  // The button that opened the dialog, or was pressed, may be gone: the line that says which card is in use is not.
  useEffect(() => {
    if (!focusState) return
    const timer = setTimeout(() => stateLine.current?.focus())
    return () => clearTimeout(timer)
  }, [focusState])

  /** Someone saved first: the new card is read, and an unsaved draft stays to be compared. */
  async function clash(message: string) {
    const card = await load()
    if (unsaved) {
      setLatest(card)
      conflicts.raise(card)
      location.hash = 'studio-review'
    } else adopt(card)
    setStatus(message)
  }

  async function refused(error: unknown) {
    const code = error instanceof ApiError ? error.code : ''
    try {
      if (code === 'stale_revision') {
        await clash(unsaved ? 'Someone else saved first. Your draft is kept: compare below.' : STALE_MESSAGE)
        return
      }
      if (code === 'unknown_files' || code === 'needs_repair') {
        setLatest({ ...latest!, ...(code === 'needs_repair' ? { stuck: true } : { unknown: true }) })
        setStatus('Not saved.')
        return
      }
      if (code === 'cards_differ') {
        const card = await load().catch(() => latest!)
        const sent = tidy(draft)
        const found = compareDrafts(documents(pristine!), sent, documents(card))
        setLatest({ ...card, same: false })
        // The buyer's card holds this save already, so the two sides agree. Anything else is a choice to make.
        if (found.clashes.every((clash) => JSON.stringify(clash.mine) === JSON.stringify(clash.theirs))) {
          setPristine(card)
          setDraft(rebaseLeaves(documents(card), found.localOnly))
        } else conflicts.raise(card)
      }
    } catch {
      /* The card could not be read again: the draft stays, and the save is reported as failed. */
    }
    setStatus(refusal(error))
  }

  async function save() {
    if (!pristine || busy || !dirty || unresolved) return
    const tidied = tidy(draft)
    const faults = cardFaults(tidied)
    const patch = withoutStickers(diffDocs(documents(pristine), tidied).patch)
    const body = { expectedRevision: pristine.revision, patch }
    if (new Blob([JSON.stringify(body)]).size > 64 * 1024) faults.push('card: this change is over 64 KB. Shorten it.')
    setErrors(faults)
    setStatus('')
    if (faults.length) return
    // Only blank lines: nothing to send, and an empty save would repair the two groups' cards unasked.
    if (!Object.keys(patch).length) {
      setDraft(documents(pristine))
      setStatus('No changes to save.')
      return
    }
    setBusy(true)
    try {
      const answer = await call<Written>('card', body, 'PUT')
      // What was sent stands in when the card cannot be read back.
      const sent: CardView = { ...pristine, ...tidied, revision: answer.revision, inUse: 'edited', same: true }
      const card = await load().catch(() => sent)
      const same = answer.same === false || !card.same ? false : answer.same
      adopt({ ...card, same: same !== false })
      setStatus(outcome(same, SAVED))
    } catch (error) {
      await refused(error)
    } finally {
      setBusy(false)
    }
  }

  /**
   * Makes both children hold one card. A removal goes back to the default. For an edited card on the page, a save of
   * nothing does it, as the gateway then gives the second child the first one's whole voice.
   */
  async function replace(method: 'PUT' | 'DELETE', done: string) {
    if (!latest || busy) return
    setBusy(true)
    setStatus('')
    try {
      const body = { expectedRevision: latest.revision, ...(method === 'PUT' ? { patch: {} } : {}) }
      const answer = await call<Written>('card', body, method)
      // The write was good. A card that cannot be read back is not a failed save.
      const card = await load().catch(() => null)
      const same = answer.same === false || card?.same === false ? false : card ? answer.same : null
      // Without it, what the page shows is the card that was just replaced.
      if (card) adopt({ ...card, same: same !== false })
      else setFailed(true)
      setStatus(outcome(same, done))
    } catch (error) {
      await refused(error)
    } finally {
      setBusy(false)
      setFocusState((n) => n + 1)
    }
  }

  if (failed)
    return (
      <div className="agent-inline-alert" role="alert">
        <p ref={stateLine} tabIndex={-1}>
          {status && status + ' '}The card is unavailable.
        </p>
        <Button size="sm" onClick={read}>
          Try Again
        </Button>
      </div>
    )
  if (!latest || !pristine) return <Loading>Loading…</Loading>

  const changed = diffDocs(documents(pristine), draft).changed
  const removable = latest.inUse === 'edited' || latest.broken || !latest.same

  return (
    <div className="studio-editor agent-card">
      <div className="studio-head">
        <h2 className="studio-title">{draft.card.displayName || 'Untitled Card'}</h2>
        <div className="studio-actions">
          <a className="studio-button studio-primary" href="#studio-review">
            Review Changes
          </a>
        </div>
      </div>
      <div className="studio-banner agent-card-state" role="region" aria-label="Card in use">
        <p ref={stateLine} tabIndex={-1}>
          <strong>{latest.inUse === 'edited' ? 'Edited here' : 'Default, from GitHub'}</strong>
        </p>
        {latest.inUse === 'edited' && latest.defaultChanged && <p>The default has changed since.</p>}
        {latest.broken && <p>The edited card does not load, so the default is in use.</p>}
        {latest.unknown && <p>The edited card holds files this page does not know.</p>}
        {latest.stuck && <p>An interrupted change needs a repair on the server. Nothing can be saved until then.</p>}
        {latest.inUse === 'default' && latest.otherEdited && <p>One group uses an edited card.</p>}
        {!latest.same && <p>The two groups use different cards.</p>}
        {removable && (
          <div className="studio-row">
            {!latest.same && latest.inUse === 'edited' && (
              <button
                type="button"
                className="studio-button"
                // A draft's own save makes the two the same, so this one is for the card as it stands.
                disabled={busy || unsaved}
                onClick={() => void replace('PUT', SAVED)}
              >
                Save Again
              </button>
            )}
            <ConfirmAction
              label="Back To Default"
              question="Back To Default?"
              warning={'The edited card will be removed.' + (unsaved ? ' Unsaved changes will be lost.' : '')}
              size="md"
              className="studio-button"
              disabled={busy || unresolved}
              onConfirm={() => replace('DELETE', BACK)}
            />
          </div>
        )}
      </div>
      {status && (
        <p className="studio-banner" role="status">
          {status}
        </p>
      )}
      <div className="studio-body">
        <div className="studio-sections">
          <WorkspaceTabs
            label="Editor sections"
            entries={sections.map(([key, label]) => ({ href: '#' + key, label, active: section === key }))}
          />
        </div>
        <div className="studio-form">
          {/* A choice sets a whole value, so an edit made before it could be lost under it. */}
          {unresolved && (section === 'studio-identity' || section === 'studio-moods') && (
            <p className="studio-banner">Choose between the edits on Review first.</p>
          )}
          <fieldset className="agent-card-fields" disabled={busy || unresolved}>
            {section === 'studio-identity' && <IdentitySection draft={draft} setDraft={setDraft} voiceOnly />}
            {section === 'studio-moods' && <MoodsSection draft={draft} setDraft={setDraft} state={moods} voiceOnly />}
          </fieldset>
          {section === 'studio-preview' && (
            <PreviewSection draft={draft} state={moods} title="Assembled Prompt" dash=":">
              <h4>What Each Group May Do</h4>
              <p>These change only in the repository.</p>
              {(['external', 'internal'] as const).map((scope) => (
                <details key={scope} className="studio-options">
                  <summary>{scope === 'external' ? 'External' : 'Internal'}</summary>
                  <pre className="studio-pre">{latest.rules[scope]}</pre>
                </details>
              ))}
            </PreviewSection>
          )}
          {section === 'studio-review' && (
            <section ref={review} className="studio-section" data-section="studio-review" aria-label="Review and save">
              <h3>Review Changes</h3>
              <p>
                {dirty
                  ? `Changed: ${changed.join(', ') || 'formatting only'}.`
                  : unresolved
                    ? 'Choose between the edits below before saving.'
                    : 'No unsaved changes.'}
              </p>
              {!latest.same && <p>Saving replaces the card of both groups.</p>}
              <fieldset className="agent-card-fields" disabled={busy}>
                <ConflictPanel
                  base={pristine.revision}
                  revisionLength={12}
                  whole
                  state={{
                    ...conflicts,
                    rebase: () => {
                      conflicts.rebase()
                      setNext({ index: 0 })
                    },
                    resolve: (path, keepMine) => {
                      const index = conflicts.overlap.findIndex((row) => row.path === path)
                      conflicts.resolve(path, keepMine)
                      setNext({ index })
                    },
                    discard: () => {
                      conflicts.discard()
                      setNext({ index: 0 })
                    }
                  }}
                />
              </fieldset>
              <ValidationErrors errors={errors} />
              {/* Not `disabled`: that would drop keyboard focus from the button on every save. */}
              <button
                type="button"
                className="studio-button studio-primary"
                data-save
                aria-disabled={busy || !dirty || unresolved}
                onClick={() => void save()}
              >
                {busy ? 'Saving…' : 'Save Changes'}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

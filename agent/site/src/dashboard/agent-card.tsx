import { useEffect, useRef, useState } from 'react'
import { Button, ConfirmAction } from '@/components/ui'
import { ApiError, call, STALE_MESSAGE } from './agent'
import { Loading } from './loading'
import {
  blankDraft,
  diffDocs,
  applyStudioPatch,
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

  const moods = useMoodState(draft)
  const conflicts = useConflict<CardView>({
    draft,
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
        const mine = diffDocs(documents(pristine!), draft).patch
        setLatest({ ...card, same: false })
        setPristine(card)
        setDraft(applyStudioPatch(documents(card), mine))
      }
    } catch {
      /* The card could not be read again: the draft stays, and the save is reported as failed. */
    }
    setStatus(FAILED)
  }

  async function save() {
    if (!pristine || busy || !dirty || unresolved) return
    const faults = [...validateCard(draft.card), ...validateMoods(draft.moods)]
    setErrors(faults)
    setStatus('')
    if (faults.length) return
    setBusy(true)
    try {
      const patch = withoutStickers(diffDocs(documents(pristine), draft).patch)
      const answer = await call<Written>('card', { expectedRevision: pristine.revision, patch }, 'PUT')
      // What was sent stands in when the card cannot be read back.
      const sent: CardView = { ...pristine, ...draft, revision: answer.revision, inUse: 'edited', same: true }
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
   * Makes both children hold one card. A removal does that for the default; for an edited card, a save of nothing
   * does, as the gateway then gives the second child the first one's whole voice.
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
        {!latest.same && <p>The two groups use different cards.</p>}
        {removable && (
          <div className="studio-row">
            {!latest.same && (
              <button
                type="button"
                className="studio-button"
                // A draft's own save makes the two the same, so this one is for the card as it stands.
                disabled={busy || unsaved}
                onClick={() => void replace(latest.inUse === 'edited' ? 'PUT' : 'DELETE', SAVED)}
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
              disabled={busy}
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
          <fieldset className="agent-card-fields" disabled={busy}>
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
            <section className="studio-section" data-section="studio-review" aria-label="Review and save">
              <h3>Review Changes</h3>
              <p>
                {dirty
                  ? `Changed: ${changed.join(', ') || 'formatting only'}.`
                  : unresolved
                    ? 'Choose between the edits below before saving.'
                    : 'No unsaved changes.'}
              </p>
              <fieldset className="agent-card-fields" disabled={busy}>
                <ConflictPanel base={pristine.revision} state={conflicts} revisionLength={12} />
              </fieldset>
              <ValidationErrors errors={errors} />
              {/* Not `disabled`: that would drop keyboard focus from the button on every save. */}
              <button
                type="button"
                className="studio-button studio-primary"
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

import { isDeepStrictEqual } from 'node:util'
import type { Storage } from '../storage/database.js'
import {
  type PackTree,
  packCopy,
  patchPackFiles,
  publishPackCopy,
  readPackTree,
  removePackCopy,
  StudioPackError,
  settlePack,
  updateStudioPack
} from './studio-packs.js'

// The voice card of a Mortar child (docs/trd/agent.md#card): the shipped default, or one edited copy of it.

export const CARD_ID = 'mortar'
export const CARD_FIELDS = ['displayName', 'languages', 'coreIdentity', 'speechRules', 'defaultReplyLength']
const MOODS_FIELDS = ['default', 'faceGroups', 'beats', 'moods']
const MOOD_FIELDS = ['patterns', 'tone', 'openers', 'endings', 'faces', 'faceGroups', 'beats']

type Doc = Record<string, unknown>
export type CardDeps = Parameters<typeof updateStudioPack>[0] & { defaultDir: string }
export type CardChange =
  | { expectedRevision: string; patch: Doc }
  | { expectedRevision: string; voice: { card: Doc; moods: Doc } }
  | { expectedRevision: string; undo: true }

/** What the last write of this process replaced, so the gateway can put it back byte for byte. */
const replaced = new WeakMap<Storage, { after: string; copy: { tree: PackTree; base: string | null } | null }>()

const isDoc = (value: unknown): value is Doc => typeof value === 'object' && value !== null && !Array.isArray(value)

export const voiceOf = (card: Doc): Doc =>
  Object.fromEntries(CARD_FIELDS.filter((key) => Object.hasOwn(card, key)).map((key) => [key, card[key]]))

function state(deps: CardDeps) {
  settlePack(deps, CARD_ID)
  const shipped = readPackTree(deps.defaultDir, CARD_ID, true)
  const copy = packCopy(deps.paths, CARD_ID)
  let edited: PackTree | undefined
  if (copy.exists && deps.packs().packs.get(CARD_ID)?.source === 'data') {
    try {
      edited = readPackTree(copy.dir, CARD_ID)
    } catch (error) {
      if (!(error instanceof StudioPackError)) throw error
    }
  }
  return { shipped, copy, edited, current: edited ?? shipped }
}

export function getCard(deps: CardDeps) {
  const { shipped, copy, edited, current } = state(deps)
  const { privateInstructions: _private, ...card } = current.card
  const basedOn = edited ? copy.base : null
  return {
    id: CARD_ID,
    source: edited ? 'data' : 'repository',
    writable: edited !== undefined,
    revision: current.revision,
    card,
    moods: current.moods,
    // Fixed lines are not the owner's to read or change here: one card serves the buyer's group too.
    lines: {},
    inUse: edited ? 'edited' : 'default',
    defaultRevision: shipped.revision,
    basedOn,
    defaultChanged: edited !== undefined && basedOn !== shipped.revision,
    broken: copy.exists && !edited
  }
}

const only = (value: unknown, allowed: string[]) =>
  !isDoc(value) || Object.keys(value).every((k) => allowed.includes(k))

function assertVoiceOnly(patch: Doc): void {
  const moods = patch['moods']
  const each = isDoc(moods) && isDoc(moods['moods']) ? Object.values(moods['moods']) : []
  if (
    !only(patch, ['card', 'moods']) ||
    !only(patch['card'], CARD_FIELDS) ||
    !only(moods, MOODS_FIELDS) ||
    !each.every((mood) => only(mood, MOOD_FIELDS))
  )
    throw new StudioPackError('field_locked', 'only the voice of the card can change', 403)
  for (const value of [patch['card'], moods]) {
    if (value !== undefined && !isDoc(value)) throw new StudioPackError('invalid_body', 'a patch is an object', 400)
  }
}

/** A mood the card does not have yet needs a sticker list, which the owner cannot send. */
function withStickerLists(patch: Doc, known: Doc): { card?: Doc; moods?: Doc } {
  const moods = patch['moods'] as Doc | undefined
  if (!moods || !isDoc(moods['moods'])) return patch
  const each = Object.entries(moods['moods']).map(([key, mood]) => [
    key,
    isDoc(mood) && !Object.hasOwn(known, key) ? { ...mood, stickers: [] } : mood
  ])
  return { ...patch, moods: { ...moods, moods: Object.fromEntries(each) } }
}

/** The merge patch that turns one document into another. */
function difference(from: Doc, to: Doc): Doc {
  const patch: Doc = {}
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    const next = to[key]
    if (!Object.hasOwn(to, key)) patch[key] = null
    else if (isDeepStrictEqual(from[key], next)) continue
    else patch[key] = isDoc(from[key]) && isDoc(next) ? difference(from[key], next) : next
  }
  return patch
}

/** The patch that gives the default another card's whole voice. */
function voicePatch(shipped: PackTree, voice: { card: Doc; moods: Doc }): Doc {
  const moods = difference(shipped.moods, voice.moods)
  if (isDoc(moods['moods'])) {
    for (const [key, mood] of Object.entries(moods['moods'])) {
      if (Object.hasOwn(shipped.moods.moods, key) || !isDoc(mood)) continue
      const { stickers, ...rest } = mood
      if (Array.isArray(stickers) && stickers.length === 0) (moods['moods'] as Doc)[key] = rest
    }
  }
  return { card: difference(voiceOf(shipped.card), voiceOf(voice.card)), moods }
}

export function putCard(deps: CardDeps, change: CardChange) {
  const { shipped, copy, edited, current } = state(deps)
  if (change.expectedRevision !== current.revision)
    throw new StudioPackError('stale_revision', 'the card changed since it was read', 409)
  if ('undo' in change) return undo(deps, current.revision)
  const patch = 'voice' in change ? voicePatch(shipped, change.voice) : change.patch
  assertVoiceOnly(patch)
  const whole = 'voice' in change || !edited
  const changes = withStickerLists(patch, (whole ? shipped : current).moods.moods)
  const saved = whole
    ? publishPackCopy(
        deps,
        CARD_ID,
        { files: patchPackFiles(shipped.files, changes), stickers: shipped.stickers },
        shipped.revision
      )
    : updateStudioPack(deps, CARD_ID, { expectedRevision: current.revision, ...changes })
  if (saved.changed) {
    const before = edited ? { tree: edited, base: copy.base } : null
    replaced.set(deps.storage, { after: saved.revision, copy: before })
  }
  return { id: CARD_ID, revision: saved.revision, changed: saved.changed }
}

export function deleteCard(deps: CardDeps, expectedRevision: string) {
  const { shipped, copy, edited, current } = state(deps)
  if (expectedRevision !== current.revision)
    throw new StudioPackError('stale_revision', 'the card changed since it was read', 409)
  if (!copy.exists) return { id: CARD_ID, revision: shipped.revision, changed: false }
  removePackCopy(deps, CARD_ID)
  const before = edited ? { tree: edited, base: copy.base } : null
  replaced.set(deps.storage, { after: shipped.revision, copy: before })
  return { id: CARD_ID, revision: shipped.revision, changed: true }
}

function undo(deps: CardDeps, revision: string) {
  const last = replaced.get(deps.storage)
  if (last?.after !== revision) throw new StudioPackError('conflict', 'nothing to put back', 409)
  replaced.delete(deps.storage)
  if (last.copy) {
    const saved = publishPackCopy(deps, CARD_ID, last.copy.tree, last.copy.base)
    return { id: CARD_ID, ...saved }
  }
  if (packCopy(deps.paths, CARD_ID).exists) removePackCopy(deps, CARD_ID)
  return { id: CARD_ID, revision: readPackTree(deps.defaultDir, CARD_ID, true).revision, changed: true }
}

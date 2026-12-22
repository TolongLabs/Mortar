import { isDeepStrictEqual } from 'node:util'
import type { Storage } from '../storage/database.js'
import {
  finishPack,
  holdsUnknownFiles,
  type PackTree,
  packCopy,
  patchPackFiles,
  publishPackCopy,
  readPackDocuments,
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

export const voiceOf = (card: Doc): Doc => pick(card, CARD_FIELDS)

function state(deps: CardDeps) {
  const stuck = !settlePack(deps, CARD_ID)
  const shipped = readPackTree(deps.defaultDir, CARD_ID, true)
  const copy = packCopy(deps.paths, CARD_ID)
  let edited: PackTree | undefined
  let unknown = copy.exists && holdsUnknownFiles(copy.dir)
  if (copy.exists && deps.packs().packs.get(CARD_ID)?.source === 'data') {
    try {
      edited = readPackTree(copy.dir, CARD_ID)
    } catch (error) {
      if (!(error instanceof StudioPackError)) throw error
      // The child runs this copy, so it is what is shown, whatever else it holds.
      edited = readPackDocuments(copy.dir, CARD_ID)
      unknown = true
    }
  }
  return { shipped, copy, edited, current: edited ?? shipped, unknown, stuck }
}

/** The state to write over: nothing pending, and no file a save or a removal would lose. */
function writable(deps: CardDeps) {
  finishPack(deps, CARD_ID)
  const found = state(deps)
  if (found.unknown) throw new StudioPackError('unknown_files', 'the copy holds files the studio does not know', 409)
  return found
}

export function getCard(deps: CardDeps) {
  const { shipped, copy, edited, current, unknown, stuck } = state(deps)
  const { privateInstructions: _private, ...card } = current.card
  const basedOn = edited ? copy.base : null
  return {
    id: CARD_ID,
    source: edited ? 'data' : 'repository',
    writable: edited !== undefined && !unknown,
    unknown,
    // An interrupted change that only a person can finish, on the volume. Every write is refused until then.
    stuck,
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

/** Names no document may use, at any depth. */
export function holdsReservedKey(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return Object.entries(value).some(
    ([key, inner]) => ['__proto__', 'constructor', 'prototype'].includes(key) || holdsReservedKey(inner)
  )
}

/** A value with no key in it anywhere: any key there is one the card does not have. */
const keyless = (value: unknown): boolean =>
  Array.isArray(value) ? value.every(keyless) : !isDoc(value) || Object.keys(value).length === 0
const valuesKeyless = (value: unknown) => (isDoc(value) ? Object.values(value).every(keyless) : keyless(value))

function voiceMood(mood: unknown): boolean {
  if (!isDoc(mood)) return keyless(mood)
  return only(mood, MOOD_FIELDS) && Object.entries(mood).every(([k, v]) => (k === 'beats' ? valuesKeyless : keyless)(v))
}

function voiceMoods(moods: unknown): boolean {
  if (!isDoc(moods)) return true
  const { default: fallback, faceGroups, beats, moods: each } = moods
  return (
    only(moods, MOODS_FIELDS) &&
    keyless(fallback) &&
    valuesKeyless(faceGroups) &&
    (Array.isArray(beats)
      ? beats.every((beat) => only(beat, ['name', 'line']) && valuesKeyless(beat))
      : keyless(beats)) &&
    (isDoc(each) ? Object.values(each).every(voiceMood) : keyless(each))
  )
}

function assertVoiceOnly(patch: Doc): void {
  const moods = patch['moods']
  const card = patch['card']
  if (
    holdsReservedKey(patch) ||
    !only(patch, ['card', 'moods']) ||
    !only(card, CARD_FIELDS) ||
    !(isDoc(card) ? valuesKeyless(card) : keyless(card)) ||
    !voiceMoods(moods)
  )
    throw new StudioPackError('field_locked', 'only the voice of the card can change', 403)
  for (const value of [card, moods]) {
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

const pick = (doc: Doc, keys: string[]): Doc =>
  Object.fromEntries(keys.filter((key) => Object.hasOwn(doc, key)).map((key) => [key, doc[key]]))

/** The moods without their locked fields. */
export function moodsVoiceOf(moods: Doc): Doc {
  const voice = pick(moods, MOODS_FIELDS)
  if (!isDoc(voice['moods'])) return voice
  const each = Object.entries(voice['moods']).map(([key, mood]) => [key, isDoc(mood) ? pick(mood, MOOD_FIELDS) : mood])
  return { ...voice, moods: Object.fromEntries(each) }
}

/** The patch that gives a card another card's whole voice and leaves its locked fields. */
function voicePatch(target: PackTree, voice: { card: Doc; moods: Doc }): Doc {
  return {
    card: difference(voiceOf(target.card), voiceOf(voice.card)),
    moods: difference(moodsVoiceOf(target.moods), moodsVoiceOf(voice.moods))
  }
}

export function putCard(deps: CardDeps, change: CardChange) {
  const { shipped, copy, edited, current } = writable(deps)
  if (change.expectedRevision !== current.revision)
    throw new StudioPackError('stale_revision', 'the card changed since it was read', 409)
  if ('undo' in change) return undo(deps, current.revision)
  // A voice is checked as sent: taking its voice fields alone would drop a locked one in silence.
  assertVoiceOnly('voice' in change ? change.voice : change.patch)
  const patch = 'voice' in change ? voicePatch(current, change.voice) : change.patch
  const whole = !edited
  const changes = withStickerLists(patch, current.moods.moods)
  const files = whole ? patchPackFiles(shipped.files, changes) : shipped.files
  // A patch that changes nothing on the default makes no copy. A voice does: it makes a second child an edited one.
  const nothing =
    whole && 'patch' in change && Object.entries(files).every(([name, bytes]) => bytes === shipped.files[name as never])
  if (nothing) return { id: CARD_ID, revision: shipped.revision, changed: false }
  const saved = whole
    ? publishPackCopy(deps, CARD_ID, { files, stickers: shipped.stickers }, shipped.revision)
    : updateStudioPack(deps, CARD_ID, { expectedRevision: current.revision, ...changes })
  if (saved.changed) {
    const before = edited ? { tree: edited, base: copy.base } : null
    replaced.set(deps.storage, { after: saved.revision, copy: before })
  }
  return { id: CARD_ID, revision: saved.revision, changed: saved.changed }
}

export function deleteCard(deps: CardDeps, expectedRevision: string) {
  const { shipped, copy, edited, current } = writable(deps)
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

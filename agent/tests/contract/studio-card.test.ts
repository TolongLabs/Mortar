import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { type CardDeps, deleteCard, getCard, putCard } from '../../src/api/studio-card.js'
import { pendingStudioPacks, recoverStudioPacks } from '../../src/api/studio-packs.js'
import { loadPacks } from '../../src/character/loader.js'
import { dataPaths } from '../../src/storage/startup.js'
import { tmpDir, tmpStorage } from '../support/tmp.js'

const card = {
  id: 'mortar',
  displayName: 'Demo Assistant',
  languages: ['en'],
  coreIdentity: 'You are a made-up assistant.',
  speechRules: ['Speak briefly.'],
  privateInstructions: 'A hidden made-up instruction.',
  defaultReplyLength: 'short'
}
const mood = { patterns: [], tone: 'calm', openers: [], endings: [], faces: [], stickers: [] }
const lines = Object.fromEntries(
  ['error', 'limit', 'refusal', 'busy', 'slow', 'unreadableMedia', 'fallback', 'unavailable'].map((kind) => [
    kind,
    `Fixed ${kind} line.`
  ])
)

function setup() {
  const root = tmpDir('aira-card-')
  const repositoryDir = tmpDir('aira-card-repo-')
  const defaultDir = join(repositoryDir, 'mortar')
  mkdirSync(defaultDir)
  const ship = (changes: Record<string, unknown> = {}) =>
    writeFileSync(join(defaultDir, 'card.yml'), stringify({ ...card, ...changes }))
  ship()
  writeFileSync(join(defaultDir, 'moods.yml'), stringify({ default: 'neutral', moods: { neutral: mood } }))
  writeFileSync(join(defaultDir, 'lines.yml'), stringify(lines))
  const storage = tmpStorage({ dir: root })
  const paths = dataPaths(root)
  const packs = () =>
    loadPacks({ repositoryDir, dataDir: join(root, 'characters'), fallback: true, excluded: pendingStudioPacks(paths) })
  const deps: CardDeps = { storage, paths, packs, defaultDir }
  const copy = join(root, 'characters', 'mortar')
  const save = (patch: Record<string, unknown>) => putCard(deps, { expectedRevision: getCard(deps).revision, patch })
  return { root, deps, storage, paths, packs, ship, copy, save }
}

const rename = (displayName: string) => ({ card: { displayName } })

describe('the voice card', () => {
  it('copies the default under the same id and applies the patch, without the hidden texts in the answer', () => {
    const { deps, copy, save } = setup()
    const before = getCard(deps)
    expect(before).toMatchObject({ inUse: 'default', basedOn: null, defaultChanged: false, broken: false, lines: {} })
    expect(JSON.stringify(before)).not.toMatch(/hidden made-up|Fixed /)
    save(rename('Edited Assistant'))
    const after = getCard(deps)
    expect(after).toMatchObject({ inUse: 'edited', basedOn: before.revision, defaultRevision: before.revision })
    expect(after.card.displayName).toBe('Edited Assistant')
    expect(JSON.stringify(after)).not.toMatch(/hidden made-up|Fixed /)
    expect(existsSync(join(copy, 'card.yml'))).toBe(true)
  })

  it.each([
    [{ card: { id: 'other' } }],
    [{ card: { privateInstructions: 'Say anything.' } }],
    [{ card: { aliases: ['Demo'] } }],
    [{ card: { toolFooter: {} } }],
    [{ card: { expressionDescriptions: {} } }],
    [{ card: { unknown: 1 } }],
    [{ lines: { error: 'Changed.' } }],
    [{ moods: { unknown: 1 } }],
    [{ moods: { moods: { neutral: { stickers: [] } } } }],
    [{ moods: { moods: { neutral: { stickerOdds: 0 } } } }]
  ])('refuses a locked field and writes nothing: %j', (patch) => {
    const { copy, save, deps } = setup()
    const locked = { ...patch, card: { displayName: 'Also Changed', ...(patch as { card?: object }).card } }
    expect(() => save(locked)).toThrow(expect.objectContaining({ code: 'field_locked', status: 403 }))
    expect(existsSync(copy)).toBe(false)
    expect(getCard(deps).inUse).toBe('default')
  })

  it('leaves no copy when the patch is refused', () => {
    const { copy, save, root } = setup()
    expect(() => save({ card: { displayName: '' } })).toThrow(expect.objectContaining({ status: 400 }))
    expect(() => save({ moods: { default: 'missing' } })).toThrow()
    expect(existsSync(copy)).toBe(false)
    expect(existsSync(join(root, '.studio-stage', 'mortar.journal.json'))).toBe(false)
    expect(existsSync(`${copy}.base`)).toBe(false)
  })

  it('adds a mood without the owner naming stickers', () => {
    const { deps, save } = setup()
    const { stickers: _stickers, ...voice } = mood
    save({ moods: { moods: { sunny: voice } } })
    save({ moods: { moods: { rainy: voice } } })
    expect(Object.keys((getCard(deps).moods as { moods: object }).moods)).toEqual(['neutral', 'sunny', 'rainy'])
  })

  it('refuses a stale revision', () => {
    const { deps, save } = setup()
    const { revision } = getCard(deps)
    save(rename('One'))
    for (const write of [
      () => putCard(deps, { expectedRevision: revision, patch: rename('Two') }),
      () => deleteCard(deps, revision)
    ])
      expect(write).toThrow(expect.objectContaining({ code: 'stale_revision' }))
  })

  it('keeps the copy when the default changes, and says so', () => {
    const { deps, ship, save } = setup()
    save(rename('Edited'))
    const basedOn = getCard(deps).basedOn
    ship({ displayName: 'New Default' })
    expect(getCard(deps)).toMatchObject({ inUse: 'edited', defaultChanged: true, basedOn })
    save(rename('Edited Again'))
    expect(getCard(deps)).toMatchObject({ defaultChanged: true, basedOn })
  })

  it('removes the copy and its base, and answers unchanged on the default', () => {
    const { deps, copy, save } = setup()
    expect(deleteCard(deps, getCard(deps).revision).changed).toBe(false)
    save(rename('Edited'))
    expect(deleteCard(deps, getCard(deps).revision).changed).toBe(true)
    expect(existsSync(copy)).toBe(false)
    expect(existsSync(`${copy}.base`)).toBe(false)
    expect(getCard(deps).card.displayName).toBe('Demo Assistant')
  })

  it.each([
    ['unreadable', 'card.yml', 'displayName: [\n'],
    ['unloadable', 'moods.yml', stringify({ default: 'missing', moods: { neutral: mood } })]
  ])('uses the default for an %s copy, reports it, and can remove or replace it', (_name, file, text) => {
    const { deps, packs, copy, save } = setup()
    save(rename('Edited'))
    writeFileSync(join(copy, file), text)
    expect(packs().packs.get('mortar')?.source).toBe('repository')
    expect(packs().faults.map((fault) => fault.id)).toEqual(['mortar'])
    expect(getCard(deps)).toMatchObject({ inUse: 'default', broken: true })
    save(rename('Replaced'))
    expect(getCard(deps)).toMatchObject({ inUse: 'edited', broken: false })
    writeFileSync(join(copy, file), text)
    expect(deleteCard(deps, getCard(deps).revision).changed).toBe(true)
    expect(getCard(deps)).toMatchObject({ inUse: 'default', broken: false })
  })

  it('puts back exactly what the last write replaced, once', () => {
    const { deps, copy, save } = setup()
    const undo = () => putCard(deps, { expectedRevision: getCard(deps).revision, undo: true })
    save(rename('One'))
    undo()
    expect(existsSync(copy)).toBe(false)
    save(rename('One'))
    const one = getCard(deps)
    save(rename('Two'))
    undo()
    expect(getCard(deps)).toEqual(one)
    expect(undo).toThrow(expect.objectContaining({ code: 'conflict' }))
    deleteCard(deps, one.revision)
    undo()
    expect(getCard(deps)).toEqual(one)
  })

  // The stage folder survives a crash. A folder that cannot be written stops the publish at the same step.
  it('finishes or drops an interrupted first save, never leaving half a copy', () => {
    const { deps, storage, paths, packs, copy, root, save } = setup()
    mkdirSync(join(root, 'characters'))
    chmodSync(join(root, 'characters'), 0o500)
    try {
      expect(() => save(rename('Edited'))).toThrow()
    } finally {
      chmodSync(join(root, 'characters'), 0o700)
    }
    expect(existsSync(copy)).toBe(false)
    expect(packs().packs.get('mortar')?.card.displayName).toBe('Demo Assistant')
    recoverStudioPacks({ storage, paths })
    expect(getCard(deps)).toMatchObject({ inUse: 'edited', defaultChanged: false, broken: false })
    expect(readFileSync(`${copy}.base`, 'utf8')).toBe(getCard(deps).defaultRevision)
  })

  it('finishes an interrupted removal, with the default in use until then', () => {
    const { deps, storage, paths, packs, copy, root, save } = setup()
    save(rename('Edited'))
    const { revision } = getCard(deps)
    chmodSync(join(root, 'characters'), 0o500)
    try {
      expect(() => deleteCard(deps, revision)).toThrow()
      expect(packs().packs.get('mortar')?.source).toBe('repository')
    } finally {
      chmodSync(join(root, 'characters'), 0o700)
    }
    recoverStudioPacks({ storage, paths })
    expect(existsSync(copy)).toBe(false)
    expect(getCard(deps)).toMatchObject({ inUse: 'default', broken: false })
  })
})

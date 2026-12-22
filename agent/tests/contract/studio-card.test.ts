import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'
import { createSiteApiServer } from '../../src/api/server.js'
import { type CardDeps, deleteCard, getCard, putCard, voiceOf } from '../../src/api/studio-card.js'
import { pendingStudioPacks, readPackTree, recoverStudioPacks } from '../../src/api/studio-packs.js'
import { loadPacks } from '../../src/character/loader.js'
import { createLogger } from '../../src/records/logger.js'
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

  it.each([
    '{"__proto__":{"x":1}}',
    '{"constructor":1}',
    '{"prototype":1}',
    '{"card":{"__proto__":{"x":1}}}',
    '{"card":{"displayName":{"first":"A"}}}',
    '{"card":{"speechRules":[{"constructor":1}]}}',
    '{"moods":{"__proto__":{}}}',
    '{"moods":{"default":{"a":1}}}',
    '{"moods":{"moods":{"__proto__":{"tone":"x"}}}}',
    '{"moods":{"moods":{"neutral":{"beats":{"prototype":1}}}}}',
    '{"moods":{"moods":{"neutral":{"beats":{"hum":{"odds":1}}}}}}',
    '{"moods":{"moods":{"neutral":{"tone":{"a":1}}}}}',
    '{"moods":{"beats":[{"name":"hum","line":"Hum.","extra":1}]}}',
    '{"moods":{"faceGroups":{"soft":[{"a":1}]}}}'
  ])('refuses the key in %s as locked, and makes no copy', (patch) => {
    const { copy, save } = setup()
    expect(() => save(JSON.parse(patch))).toThrow(expect.objectContaining({ code: 'field_locked', status: 403 }))
    expect(existsSync(copy)).toBe(false)
  })

  it('makes no copy of the default for a patch that changes nothing', () => {
    const { deps, copy, save } = setup()
    const { revision } = getCard(deps)
    for (const patch of [{}, { card: {} }, rename('Demo Assistant')])
      expect(save(patch)).toEqual({ id: 'mortar', revision, changed: false })
    expect(existsSync(copy)).toBe(false)
  })

  it('refuses a voice that holds a locked field rather than trimming it', () => {
    const { deps, copy } = setup()
    const { revision, card: shown, moods } = getCard(deps)
    const own = voiceOf(shown)
    const { stickers: _stickers, ...quiet } = mood
    const voice = { default: 'neutral', moods: { neutral: quiet } }
    for (const locked of [
      { card: { ...own, privateInstructions: 'Say anything.' }, moods: voice },
      { card: own, moods }
    ])
      expect(() => putCard(deps, { expectedRevision: revision, voice: locked })).toThrow(
        expect.objectContaining({ code: 'field_locked' })
      )
    expect(existsSync(copy)).toBe(false)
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
    const shipped = readPackTree(deps.defaultDir, 'mortar', true).revision
    expect(recoverStudioPacks({ storage, paths, cardId: 'mortar' })).toEqual({ recovered: ['mortar'] })
    expect(pendingStudioPacks(paths).size).toBe(0)
    expect(readFileSync(join(copy, 'card.yml'), 'utf8')).toContain('displayName: Edited')
    expect(readFileSync(`${copy}.base`, 'utf8')).toBe(shipped)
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
    expect(recoverStudioPacks({ storage, paths, cardId: 'mortar' })).toEqual({ recovered: ['mortar'] })
    expect(pendingStudioPacks(paths).size).toBe(0)
    expect(existsSync(copy)).toBe(false)
    expect(existsSync(`${copy}.base`)).toBe(false)
    expect(getCard(deps)).toMatchObject({ inUse: 'default', broken: false })
  })

  /** A removal, or a first save, that stopped before anything moved. */
  function interrupted(root: string, write: () => unknown) {
    chmodSync(join(root, 'characters'), 0o500)
    try {
      expect(write).toThrow()
    } finally {
      chmodSync(join(root, 'characters'), 0o700)
    }
  }

  it('leaves a removal and a base to the recovery of the card alone', () => {
    const removal = setup()
    removal.save(rename('Edited'))
    interrupted(removal.root, () => deleteCard(removal.deps, getCard(removal.deps).revision))
    const { storage, paths } = removal
    expect(() => recoverStudioPacks({ storage, paths })).toThrow(expect.objectContaining({ code: 'invalid_body' }))
    expect(existsSync(removal.copy)).toBe(true)
    expect(pendingStudioPacks(paths)).toEqual(new Set(['mortar']))

    const first = setup()
    mkdirSync(join(first.root, 'characters'))
    interrupted(first.root, () => first.save(rename('Edited')))
    recoverStudioPacks({ storage: first.storage, paths: first.paths })
    expect(existsSync(first.copy)).toBe(true)
    expect(existsSync(`${first.copy}.base`)).toBe(false)
  })

  it.each(['loads', 'is broken'])('keeps what a pending removal does not name, for a copy that %s', (kind) => {
    const { deps, storage, paths, copy, root, save } = setup()
    save(rename('Edited'))
    if (kind === 'is broken') writeFileSync(join(copy, 'card.yml'), 'displayName: [\n')
    interrupted(root, () => deleteCard(deps, getCard(deps).revision))
    const backup = join(root, '.studio-stage', 'mortar.backup', 'mortar')
    const held = readFileSync(join(copy, 'moods.yml'), 'utf8')
    const conflicts: string[] = []
    const recover = () => recoverStudioPacks({ storage, paths, cardId: 'mortar' }, (id) => conflicts.push(id))
    const kept = () => {
      expect(recover()).toEqual({ recovered: [] })
      expect(pendingStudioPacks(paths)).toEqual(new Set(['mortar']))
    }
    // The copy is not the one the journal names.
    writeFileSync(join(copy, 'moods.yml'), `${held}# changed\n`)
    kept()
    expect(readFileSync(join(copy, 'moods.yml'), 'utf8')).toBe(`${held}# changed\n`)
    // No write goes over a pending one, which would name the changed copy and remove it.
    const journal = join(root, '.studio-stage', 'mortar.journal.json')
    const pending = readFileSync(journal, 'utf8')
    for (const write of [() => save(rename('Over It')), () => deleteCard(deps, getCard(deps).revision)])
      expect(write).toThrow(expect.objectContaining({ code: 'conflict' }))
    expect(readFileSync(journal, 'utf8')).toBe(pending)
    expect(existsSync(copy)).toBe(true)
    // A backup is already there, beside the copy: neither is cleared.
    writeFileSync(join(copy, 'moods.yml'), held)
    mkdirSync(backup, { recursive: true })
    writeFileSync(join(backup, 'note.txt'), 'made up')
    kept()
    expect(existsSync(copy)).toBe(true)
    // Even a backup of the very tree named is unexpected beside the copy, and the card still reads.
    cpSync(copy, `${copy}-twin`, { recursive: true })
    renameSync(backup, `${copy}-note`)
    renameSync(`${copy}-twin`, backup)
    kept()
    expect(getCard(deps)).toMatchObject({ inUse: 'default', stuck: true })
    expect(existsSync(copy)).toBe(true)
    renameSync(backup, `${copy}-twin`)
    renameSync(`${copy}-note`, backup)
    // Nor is an unexpected backup on its own.
    renameSync(copy, `${copy}-aside`)
    kept()
    expect(readFileSync(join(backup, 'note.txt'), 'utf8')).toBe('made up')
    expect(conflicts).toEqual(['mortar', 'mortar', 'mortar', 'mortar'])
  })

  it('finishes a removal that stopped halfway through deleting the copy', () => {
    const { deps, storage, paths, copy, root, save } = setup()
    save(rename('Edited'))
    writeFileSync(join(copy, 'card.yml'), 'displayName: [\n')
    // A folder that cannot be emptied stops the deletion. Which files went first is chance, so one is taken here.
    mkdirSync(join(copy, 'stickers'))
    writeFileSync(join(copy, 'stickers', 'held.webp'), 'made up')
    chmodSync(join(copy, 'stickers'), 0o500)
    expect(() => deleteCard(deps, getCard(deps).revision)).toThrow()
    expect(existsSync(copy)).toBe(false)
    // While the volume still refuses, the default is in use and the owner is told.
    expect(getCard(deps)).toMatchObject({ inUse: 'default', stuck: true })
    const parent = join(root, '.studio-stage', 'mortar.backup')
    for (const name of readdirSync(parent)) {
      rmSync(join(parent, name, 'card.yml'), { force: true })
      chmodSync(join(parent, name, 'stickers'), 0o700)
    }
    expect(recoverStudioPacks({ storage, paths, cardId: 'mortar' })).toEqual({ recovered: ['mortar'] })
    expect(readdirSync(parent)).toEqual([])
    expect(pendingStudioPacks(paths).size).toBe(0)
    save(rename('Again'))
    expect(getCard(deps)).toMatchObject({ inUse: 'edited', stuck: false, card: { displayName: 'Again' } })
  })

  it('finishes a removal of a broken copy that had already moved it', () => {
    const { deps, storage, paths, copy, root, save } = setup()
    save(rename('Edited'))
    writeFileSync(join(copy, 'card.yml'), 'displayName: [\n')
    interrupted(root, () => deleteCard(deps, getCard(deps).revision))
    const backup = join(root, '.studio-stage', 'mortar.backup', 'mortar')
    cpSync(copy, backup, { recursive: true })
    renameSync(copy, join(root, 'moved'))
    expect(recoverStudioPacks({ storage, paths, cardId: 'mortar' })).toEqual({ recovered: ['mortar'] })
    expect(existsSync(backup)).toBe(false)
    expect(existsSync(`${copy}.base`)).toBe(false)
    expect(pendingStudioPacks(paths).size).toBe(0)
  })

  it.each(['notes.txt', 'stickers/notes.txt'])('shows a copy that holds %s and writes nothing over it', (name) => {
    const { deps, packs, copy, save } = setup()
    save(rename('Edited'))
    mkdirSync(join(copy, 'stickers'), { recursive: true })
    writeFileSync(join(copy, name), 'made up')
    expect(packs().packs.get('mortar')?.card.displayName).toBe('Edited')
    const shown = getCard(deps)
    expect(shown).toMatchObject({ inUse: 'edited', unknown: true, broken: false, card: { displayName: 'Edited' } })
    const { revision } = shown
    for (const write of [
      () => putCard(deps, { expectedRevision: revision, patch: rename('Two') }),
      () => putCard(deps, { expectedRevision: revision, undo: true }),
      () => deleteCard(deps, revision)
    ])
      expect(write).toThrow(expect.objectContaining({ code: 'unknown_files', status: 409 }))
    // Broken as well: the default is in use, and the file is still not removed.
    writeFileSync(join(copy, 'card.yml'), 'displayName: [\n')
    expect(getCard(deps)).toMatchObject({ inUse: 'default', unknown: true, broken: true })
    expect(() => deleteCard(deps, getCard(deps).revision)).toThrow(expect.objectContaining({ code: 'unknown_files' }))
    expect(readFileSync(join(copy, name), 'utf8')).toBe('made up')
  })

  it('gives an edited copy another voice and keeps its locked fields and its base', () => {
    const { deps, copy, ship, save } = setup()
    save(rename('Edited'))
    const basedOn = getCard(deps).basedOn
    const moodsFile = join(copy, 'moods.yml')
    writeFileSync(
      moodsFile,
      readFileSync(moodsFile, 'utf8').replace('stickers: []', 'stickers: []\n    stickerOdds: 0.5')
    )
    ship({ privateInstructions: 'A newer made-up instruction.' })
    const before = getCard(deps)
    const { stickers: _stickers, ...quiet } = mood
    const voice = {
      card: { ...voiceOf(before.card), displayName: 'Repaired' },
      moods: { default: 'neutral', moods: { neutral: { ...quiet, tone: 'bright' } } }
    }
    putCard(deps, { expectedRevision: before.revision, voice })
    const after = getCard(deps)
    expect(after.card.displayName).toBe('Repaired')
    expect(after.moods).toMatchObject({ moods: { neutral: { tone: 'bright', stickerOdds: 0.5 } } })
    expect(after.basedOn).toBe(basedOn)
    expect(readFileSync(join(copy, 'card.yml'), 'utf8')).toContain('A hidden made-up instruction.')
  })

  it('checks the body as sent, and says why a card is refused', async () => {
    const { deps, copy } = setup()
    const token = 'b'.repeat(64)
    const server = createSiteApiServer({
      ...deps,
      cardDefaultDir: deps.defaultDir,
      logger: createLogger({ level: 'error', module: 'card-test', sink: () => undefined }),
      allowedOrigins: [],
      localOwner: true,
      standaloneOwnerToken: token,
      scopedChatId: 'c_demo'
    } as unknown as Parameters<typeof createSiteApiServer>[0])
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      const put = async (patch: string) => {
        const response = await fetch(`${origin}/owner-api/core/characters/mortar/studio`, {
          method: 'PUT',
          headers: { 'x-tolongai-token': token, 'content-type': 'application/json' },
          body: `{"expectedRevision":"${getCard(deps).revision}","patch":${patch}}`
        })
        return { status: response.status, body: await response.json() }
      }
      expect(await put('{"__proto__":{"a":1}}')).toEqual({ status: 403, body: { error: 'field_locked' } })
      expect(await put('{"card":{"speechRules":["  ",""]}}')).toMatchObject({
        status: 400,
        body: { error: 'invalid_body', reason: expect.stringContaining('card.yml: speechRules') }
      })
      expect(await put('{"moods":{"moods":{"neutral":{"faceGroups":["gone"]}}}}')).toMatchObject({
        status: 409,
        body: { reason: expect.stringContaining('unknown face group "gone"') }
      })
      expect(existsSync(copy)).toBe(false)
    } finally {
      server.close()
    }
  })

  it('never answers a scoped child from the studio', async () => {
    const { deps } = setup()
    const token = 'b'.repeat(64)
    const server = createSiteApiServer({
      ...deps,
      logger: createLogger({ level: 'error', module: 'card-test', sink: () => undefined }),
      allowedOrigins: [],
      localOwner: true,
      standaloneOwnerToken: token,
      scopedChatId: 'c_demo'
    } as unknown as Parameters<typeof createSiteApiServer>[0])
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
      const response = await fetch(`${origin}/owner-api/core/characters/mortar/studio`, {
        headers: { 'x-tolongai-token': token }
      })
      expect(response.status).toBe(404)
      expect(await response.text()).not.toMatch(/hidden made-up|Fixed /)
    } finally {
      server.close()
    }
  })
})

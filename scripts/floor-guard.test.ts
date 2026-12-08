import { describe, expect, it } from 'vitest'
import { type Change, findViolations, isAllowed, parseDiff } from './floor-guard'

const change = (path: string, added: string[], removed: string[] = []): Change => ({
  path,
  from: path,
  added: added.map((text, i) => ({ line: i + 1, text })),
  removed,
  deleted: false
})

const rules = (...changes: Change[]) => findViolations(changes).map((v) => v.rule)

describe('findViolations', () => {
  it('passes a change that lowers nothing', () => {
    expect(rules(change('server/src/util.ts', ['const answer = 1']))).toEqual([])
  })

  it('flags a new suppression comment, at its line', () => {
    const found = findViolations([change('server/src/app.ts', ['const a = 1', '// @ts-expect-error'])])
    expect(found).toEqual([{ rule: 'a check silenced', path: 'server/src/app.ts', line: 2 }])
    expect(rules(change('eslint.config.mjs', ['/* eslint-disable no-console */']))).toEqual(['a check silenced'])
    expect(rules(change('frontend/src/App.tsx', ['// @ts-ignore']))).toEqual(['a check silenced'])
    expect(rules(change('packages/core/src/sim.ts', ['// @ts-nocheck']))).toEqual(['a check silenced'])
    expect(rules(change('scripts/audit.ts', ['/* v8 ignore next */']))).toEqual(['a check silenced'])
  })

  it('passes a suppression that only moved', () => {
    expect(rules(change('server/src/app.ts', ['  // @ts-ignore'], ['// @ts-ignore']))).toEqual([])
  })

  it('flags a skipped or focused test, in test files only', () => {
    expect(rules(change('server/src/__tests__/app.test.ts', ["it.skip('refuses', () => {})"]))).toEqual([
      'a test skipped or focused'
    ])
    expect(rules(change('packages/core/src/profiles.test.ts', ["describe.only('x', () => {})"]))).toEqual([
      'a test skipped or focused'
    ])
    expect(rules(change('frontend/src/pages/__tests__/ChasePage.test.tsx', ["test.todo('later')"]))).toEqual([
      'a test skipped or focused'
    ])
    expect(rules(change('server/db/__tests__/integration.test.ts', ["it.skip.each([1])('x', () => {})"]))).toEqual([
      'a test skipped or focused'
    ])
    expect(rules(change('packages/core/src/units.ts', ['reader.skip(4)']))).toEqual([])
  })

  it('flags a deleted test file', () => {
    const deleted = {
      ...change('server/src/__tests__/util.test.ts', [], ['expect(1).toBe(1)']),
      deleted: true
    }
    expect(rules(deleted)).toEqual(['a test file deleted'])
    expect(rules({ ...change('server/src/old.ts', []), deleted: true })).toEqual([])
  })

  it('flags a test file renamed to a non-test or skipped path', () => {
    const nonTest = { ...change('server/src/__tests__/app.ts', []), from: 'server/src/__tests__/app.test.ts' }
    const skipped = { ...change('.agents/skills/app.test.ts', []), from: 'server/src/__tests__/app.test.ts' }
    expect(findViolations([nonTest])).toEqual([
      { rule: 'a test file deleted', path: 'server/src/__tests__/app.test.ts' }
    ])
    expect(rules(skipped)).toEqual(['a test file deleted'])
  })

  it('flags fewer assertions in a test that stayed', () => {
    const removed = ['expect(a).toBe(1)', 'expect(b).toBe(2)']
    expect(rules(change('frontend/src/lib/__tests__/api.test.ts', ['expect(a).toBe(1)'], removed))).toEqual([
      'an assertion removed'
    ])
    expect(rules(change('packages/core/src/ball.test.ts', ['expect(a).toEqual(1)'], ['expect(a).toBe(1)']))).toEqual([])
  })

  it('flags an empty catch and unfinished work', () => {
    expect(rules(change('server/db/index.ts', ['} catch {}']))).toEqual(['an empty catch'])
    expect(rules(change('server/db/index.ts', ['} catch (error) { }']))).toEqual(['an empty catch'])
    expect(rules(change('frontend/src/lib/api.ts', ['// TODO wire endpoint']))).toEqual(['unfinished work'])
    expect(rules(change('scripts/audit.ts', ['// FIXME handle timeout']))).toEqual(['unfinished work'])
    expect(rules(change('server/db/index.ts', ['} catch {', '  // a documented reason', '}']))).toEqual([])
  })

  it('ignores prose, vendored skills and its own files', () => {
    expect(rules(change('docs/TRD.md', ['TODO: // @ts-ignore']))).toEqual([])
    expect(rules(change('.agents/skills/tdd/helper.ts', ['// @ts-ignore']))).toEqual([])
    expect(rules(change('scripts/floor-guard.test.ts', ["it.only('x', () => {})"]))).toEqual([])
  })
})

describe('parseDiff', () => {
  it('reads added lines with their new line numbers, removed lines, and deletions', () => {
    const diff = [
      'diff --git a/server/src/x.ts b/server/src/x.ts',
      'index 1111111..2222222 100644',
      '--- a/server/src/x.ts',
      '+++ b/server/src/x.ts',
      '@@ -3 +3,2 @@',
      '-const old = 1',
      '+const fresh = 1',
      '++counter',
      '@@ -10,0 +12 @@',
      '+// TODO',
      'diff --git a/server/src/__tests__/x.test.ts b/server/src/__tests__/x.test.ts',
      'deleted file mode 100644',
      'index 3333333..0000000',
      '--- a/server/src/__tests__/x.test.ts',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-expect(1).toBe(1)'
    ].join('\r\n')
    expect(parseDiff(diff)).toEqual([
      {
        path: 'server/src/x.ts',
        from: 'server/src/x.ts',
        added: [
          { line: 3, text: 'const fresh = 1' },
          { line: 4, text: '+counter' },
          { line: 12, text: '// TODO' }
        ],
        removed: ['const old = 1'],
        deleted: false
      },
      {
        path: 'server/src/__tests__/x.test.ts',
        from: 'server/src/__tests__/x.test.ts',
        added: [],
        removed: ['expect(1).toBe(1)'],
        deleted: true
      }
    ])
  })

  it('keeps the old path of a renamed file', () => {
    const diff = [
      'diff --git a/packages/core/src/old.ts b/packages/core/src/new.ts',
      'similarity index 90%',
      'rename from packages/core/src/old.ts',
      'rename to packages/core/src/new.ts',
      '@@ -1 +1 @@',
      '-const a = 1',
      '+const a = 2'
    ].join('\n')
    expect(parseDiff(diff).map((c) => [c.from, c.path])).toEqual([
      ['packages/core/src/old.ts', 'packages/core/src/new.ts']
    ])
  })
})

describe('isAllowed', () => {
  it('needs a Floor-Guard-Allow trailer with a reason', () => {
    expect(isAllowed('chore: drop the dead parser\n\nFloor-Guard-Allow: its tests go with it\n')).toBe(true)
    expect(isAllowed('chore: drop the dead parser\n\nFloor-Guard-Allow:\n')).toBe(false)
    expect(isAllowed('chore: mention Floor-Guard-Allow: in passing')).toBe(false)
  })
})

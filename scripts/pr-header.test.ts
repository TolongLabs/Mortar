import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { changedSince, checkPrHeader, pathsFromApi, riskOf, tierOf, type PullRequest } from './pr-header'

const fields = (risk = 'High') => `| Field | Answer |
| --- | --- |
| **Risk** | ${risk}. |
| **Review** | Read. It touches the database. |
| **Action needed** | None. |
| **Not tested** | production migration. |
| **Door** | Two-way. |
| **Blast radius** | every query. |
| **How to revert** | Revert the squash commit. |
| **Start at** | \`server/db/index.ts\`. |`
const FIELDS = fields()
const OLD_FIELDS = `**Review:** Read. It touches the database.
**Action needed:** None.
**Not tested:** production migration.
**Door:** Two-way. **Blast radius:** every query.
**Start at:** \`server/db/index.ts\`.`
const NO_REVERT = 'fill in the `How to revert` row: a Medium or High change says how to undo it'
const NO_FIELDS = 'add the `| Field | Answer |` table under `## Summary`'
const DIAGRAM = '![The flow](https://github.com/user-attachments/assets/1a45)'
const WHAT_CHANGED = `## What Changed

The schema helper is updated.

\`\`\`diff
+const lock = acquireLock()
\`\`\`

Closes #195`

const bodyWith = (summary: string, whatChanged = WHAT_CHANGED) =>
  `## Summary\n\n${summary}\n\n${whatChanged}\n\n## Verification\n\nDone.\n`
const complete = bodyWith(`The database lock prevents duplicate imports.\n\n${FIELDS}\n\n${DIAGRAM}`)
const LOGIC = ['server/db/index.ts']
const UI = ['frontend/src/pages/ChasePage.tsx']

const check = (over: Partial<PullRequest>) =>
  checkPrHeader({
    title: 'feat(server): lock concurrent imports',
    author: 'developer',
    body: complete,
    files: LOGIC,
    posted: true,
    ...over
  })

describe('checkPrHeader', () => {
  it('passes a complete header', () => {
    expect(check({})).toEqual([])
  })

  it('wants Summary first and What Changed next', () => {
    expect(check({ body: `${WHAT_CHANGED}\n\n## Summary\n\nLate.` })).toContain('start the body with `## Summary`')
    expect(check({ body: `## Summary\n\nA sentence.\n\n${FIELDS}\n\n${DIAGRAM}\n\n## Why\n\nBecause.` })).toContain(
      'follow `## Summary` with `## What Changed`'
    )
  })

  it('wants each row once', () => {
    const twice = bodyWith(`A sentence.\n\n${FIELDS}\n| **Risk** | Low. |\n\n${DIAGRAM}`)
    expect(check({ body: twice })).toEqual(['write the `Risk` row once'])
  })

  it('says so when the name of a row is not in bold', () => {
    const plain = bodyWith(`A sentence.\n\n${FIELDS.replace('| **Start at** |', '| Start at |')}\n\n${DIAGRAM}`)
    expect(check({ body: plain })).toEqual([
      'bold the name of the `Start at` row, as `**Start at**`: the table stops at a plain name',
      'fill in the `Start at` row under `## Summary`'
    ])
    const underscored = bodyWith(`A sentence.\n\n${FIELDS.replace('| **Risk** |', '| __Risk__ |')}\n\n${DIAGRAM}`)
    expect(check({ body: underscored })).toContain(
      'bold the name of the `Risk` row, as `**Risk**`: the table stops at a plain name'
    )
  })

  it('wants a plain sentence before the fields', () => {
    expect(check({ body: bodyWith(`${FIELDS}\n\n${DIAGRAM}`) })).toEqual([
      'write one plain sentence under `## Summary`'
    ])
  })

  it('names each empty field', () => {
    const blank = FIELDS.replace('| **Action needed** | None. |', '| **Action needed** | |').replace(
      '\n| **Start at** | `server/db/index.ts`. |',
      ''
    )
    expect(check({ body: bodyWith(`A sentence.\n\n${blank}\n\n${DIAGRAM}`) })).toEqual([
      'fill in the `Action needed` row under `## Summary`',
      'fill in the `Start at` row under `## Summary`'
    ])
  })

  it('names Door and Blast radius separately', () => {
    const blank = FIELDS.replace('| **Door** | Two-way. |', '| **Door** | |')
    expect(check({ body: bodyWith(`A sentence.\n\n${blank}\n\n${DIAGRAM}`) })).toEqual([
      'fill in the `Door` row under `## Summary`'
    ])
  })

  it('wants the table, and refuses the old bold-label lines', () => {
    expect(check({ body: bodyWith(`A sentence.\n\n${OLD_FIELDS}\n\n${DIAGRAM}`) })).toEqual([NO_FIELDS])
    expect(check({ body: bodyWith(`A sentence.\n\n${DIAGRAM}`) })).toEqual([NO_FIELDS])
  })

  it('does not take the fields table for the visual', () => {
    expect(check({ body: bodyWith(`A sentence.\n\n${FIELDS}`) })).toEqual([
      'add an image, a table or a recording under `## Summary`, or write `Visual: none, <reason>`. A code fence does not count'
    ])
  })

  describe('Review', () => {
    const withReview = (value: string) =>
      bodyWith(`A sentence.\n\n${FIELDS.replace('| Read. It touches the database. |', `| ${value} |`)}\n\n${DIAGRAM}`)
    const skim = (files: string[] | null) =>
      check({ body: withReview('Skim.'), files }).filter((problem) => problem.startsWith('`Review`'))
    const mustRead = (touches: string) => [`\`Review\` must be Read: this touches ${touches}`]

    it('accepts only Read or Skim', () => {
      expect(check({ body: withReview('Maybe') })).toEqual(['`Review` must start with Read or Skim'])
      expect(check({ body: withReview('Read.') })).toEqual([])
    })

    it('rejects punctuation and accepts a bolded answer', () => {
      expect(check({ body: withReview('-') })).toEqual(['`Review` must start with Read or Skim'])
      expect(check({ body: withReview('**Read**') })).toEqual([])
    })

    it('wants Read on every High path', () => {
      expect(skim(['server/db/index.ts'])).toEqual(mustRead('the database (server/db/index.ts)'))
      expect(skim(['server/src/session.ts'])).toEqual(mustRead('session or server entry (server/src/session.ts)'))
      expect(skim(['server/src/app.ts'])).toEqual(mustRead('session or server entry (server/src/app.ts)'))
      expect(skim(['packages/core/src/profiles.ts'])).toEqual(
        mustRead('access profiles (packages/core/src/profiles.ts)')
      )
      expect(skim(['.github/workflows/ci.yml'])).toEqual(mustRead('CI (.github/workflows/ci.yml)'))
      expect(skim(['.husky/pre-commit'])).toEqual(mustRead('a gate (.husky/pre-commit)'))
      expect(skim(['Dockerfile'])).toEqual(mustRead('container build (Dockerfile)'))
    })

    it('names each reason once, with its first file', () => {
      expect(
        skim([
          'scripts/house-style.ts',
          '.husky/pre-commit',
          'server/db/index.ts',
          'server/db/schema.sql',
          'Dockerfile'
        ])
      ).toEqual(
        mustRead('the database (server/db/index.ts), a gate (.husky/pre-commit) and container build (Dockerfile)')
      )
    })

    it('lets a Skim through elsewhere, or when the files are unknown', () => {
      expect(skim(['scripts/house-style.ts', 'frontend/src/lib/api.ts'])).toEqual([])
      expect(skim(['AGENTS.md', 'docs/agents/notes.md'])).toEqual([])
      expect(skim(null)).toEqual([])
    })
  })

  describe('Risk', () => {
    const LOW = ['frontend/src/pages/__tests__/ChasePage.test.tsx', 'docs/PRD.md']
    const MEDIUM = ['docs/PRD.md', 'scripts/house-style.ts']
    const HIGH_FILES = ['scripts/house-style.ts', 'server/src/app.ts']
    const withRisk = (value: string) =>
      bodyWith(`A sentence.\n\n${FIELDS.replace('| High. |', `| ${value} |`)}\n\n${DIAGRAM}`)
    const risk = (value: string, files: string[] | null) =>
      checkPrHeader({ title: 'feat: a', author: 'a', body: withRisk(value), files, posted: true })

    it('passes the tier the files set', () => {
      expect(risk('Low', LOW)).toEqual([])
      expect(risk('Medium', MEDIUM)).toEqual([])
      expect(risk('High: server entry', HIGH_FILES)).toEqual([])
      expect(risk('**medium**', MEDIUM)).toEqual([])
    })

    it('fails any other tier, naming the files that set it', () => {
      const low = '`Risk` must be Low: every file is docs, copy or a test'
      const medium = '`Risk` must be Medium: scripts/house-style.ts is not docs, copy or a test'
      const high = '`Risk` must be High: this touches session or server entry (server/src/app.ts)'
      expect(risk('Medium', LOW)).toEqual([low])
      expect(risk('High', LOW)).toEqual([low])
      expect(risk('Low', MEDIUM)).toEqual([medium])
      expect(risk('High', MEDIUM)).toEqual([medium])
      expect(risk('Low', HIGH_FILES)).toEqual([high])
      expect(risk('Medium', HIGH_FILES)).toEqual([high])
    })

    it('wants the row, and one of the three words', () => {
      expect(risk('', MEDIUM)).toEqual(['fill in the `Risk` row under `## Summary`'])
      expect(risk('Moderate', MEDIUM)).toEqual(['`Risk` must start with Low, Medium or High'])
      expect(risk('Lowish', null)).toEqual(['`Risk` must start with Low, Medium or High'])
    })

    it('takes any of the three words when the files are unknown', () => {
      for (const value of ['Low', 'Medium', 'High']) expect(risk(value, null)).toEqual([])
    })
  })

  describe('How to revert', () => {
    const withRevert = (risk: string, value: string) =>
      bodyWith(`A sentence.\n\n${fields(risk).replace('| Revert the squash commit. |', `| ${value} |`)}\n\n${DIAGRAM}`)
    const revert = (risk: string, value: string, files: string[] | null) =>
      checkPrHeader({
        title: 'feat: a',
        author: 'a',
        body: withRevert(risk, value),
        files,
        posted: true
      })

    it('is wanted on a Medium or High change', () => {
      for (const value of ['', ' ', '-', '.', 'N/A', 'n/a.', 'None.', 'TBD', '<!-- how -->']) {
        expect(revert('High', value, LOGIC)).toEqual([NO_REVERT])
        expect(revert('Medium', value, ['scripts/house-style.ts'])).toEqual([NO_REVERT])
      }
      expect(revert('High', 'Revert the squash commit, then redeploy.', LOGIC)).toEqual([])
    })

    it('judges a cell on its words, not its marks', () => {
      for (const value of ['**N/A**', '`n/a`', 'N / A', 'n.a.', 'TBD!', '&nbsp;', '<br>', '_None_']) {
        expect(revert('Medium', value, ['scripts/house-style.ts'])).toEqual([NO_REVERT])
      }
      for (const value of ['Not applicable.', 'todo', 'Todo.', 'TBC', 'nil', 'n/a, n/a', 'None, none']) {
        expect(revert('Medium', value, ['scripts/house-style.ts'])).toEqual([NO_REVERT])
      }
      for (const value of [
        'Revert the commit',
        '**Revert** it',
        'N/A: revert the squash commit',
        'Revert.',
        '`git revert abc123`'
      ]) {
        expect(revert('Medium', value, ['scripts/house-style.ts'])).toEqual([])
      }
    })

    it('is not wanted on a Low change', () => {
      expect(revert('Low', '', ['docs/PRD.md', 'frontend/src/copy/home.ts'])).toEqual([])
    })

    it('follows the stated tier when the files are unknown', () => {
      expect(revert('High', '', null)).toEqual([NO_REVERT])
      expect(revert('Low', '', null)).toEqual([])
    })

    it('is wanted when the row is missing', () => {
      const body = bodyWith(
        `A sentence.\n\n${FIELDS.replace('| **How to revert** | Revert the squash commit. |\n', '')}\n\n${DIAGRAM}`
      )
      expect(check({ body })).toEqual([NO_REVERT])
    })
  })

  describe('the visual', () => {
    const withVisual = (visual: string) =>
      bodyWith(`A sentence.\n\n${fields('Medium')}${visual ? `\n\n${visual}` : ''}`)
    const NO_VISUAL =
      'add an image, a table or a recording under `## Summary`, or write `Visual: none, <reason>`. A code fence does not count'
    const NO_TABLE =
      'this changes UI: add a `| Before | After |` table of images or a recording under `## Summary`, or write `Visual: none, <reason>`'
    const IMAGES = `| Before | After&nbsp;&nbsp;&nbsp; |
| --- | --- |
| ![Old](https://github.com/user-attachments/assets/a) | ![New](https://github.com/user-attachments/assets/b) |`
    const RECORDING = 'https://github.com/user-attachments/assets/9c62c1bb-d77b-4b11-b69f-5e7babcf1b36'
    const MEDIUM = ['scripts/house-style.ts']

    it('is required', () => {
      expect(check({ body: withVisual(''), files: MEDIUM })).toEqual([NO_VISUAL])
    })

    it('is not a code fence', () => {
      expect(check({ body: withVisual('```text\nsubmitForm\n  createSession\n```'), files: MEDIUM })).toEqual([
        NO_VISUAL
      ])
      expect(check({ body: withVisual('```mermaid\nflowchart TD\n  A --> B\n```'), files: MEDIUM })).toEqual([
        NO_VISUAL
      ])
    })

    it('can be a results table', () => {
      expect(check({ body: withVisual('| Model | Error |\n| --- | --- |\n| v6 | 13% |'), files: MEDIUM })).toEqual([])
    })

    it('is a Before and After table of images on a UI change', () => {
      expect(check({ body: withVisual(IMAGES), files: UI })).toEqual([])
      expect(check({ body: withVisual(DIAGRAM), files: UI })).toEqual([NO_TABLE])
      expect(check({ body: withVisual('| Before | After |\n| --- | --- |\n| old | new |'), files: UI })).toEqual([
        NO_TABLE
      ])
    })

    it('can be a recording on a UI change, in place of the images or beside them', () => {
      expect(check({ body: withVisual(RECORDING), files: UI })).toEqual([])
      expect(check({ body: withVisual(`${IMAGES}\n\n${RECORDING}`), files: UI })).toEqual([])
      expect(check({ body: withVisual(`${RECORDING}  `), files: UI })).toEqual([])
      expect(check({ body: withVisual('![The flow](./flow.webm)'), files: UI, posted: false })).toEqual([])
    })

    it('can be a recording on any other change', () => {
      expect(check({ body: withVisual(RECORDING), files: MEDIUM })).toEqual([])
    })

    it('does not count a test file as a UI change', () => {
      const body = bodyWith(`A sentence.\n\n${fields('Low')}\n\n${DIAGRAM}`)
      expect(check({ body, files: ['frontend/src/pages/__tests__/ChasePage.test.tsx'] })).toEqual([])
    })

    it('can be declined with a reason, on any change', () => {
      expect(check({ body: withVisual('Visual: none, a one-line fix.'), files: UI })).toEqual([])
      expect(check({ body: withVisual('Visual: none'), files: MEDIUM })).toEqual(['write `Visual: none, <reason>`'])
    })
  })

  it('wants the issue link and a sentence under What Changed', () => {
    const summary = `A sentence.\n\n${FIELDS}\n\n${DIAGRAM}`
    expect(check({ body: bodyWith(summary, '## What Changed\n\nA sentence.') })).toEqual([
      'link the issue under `## What Changed`'
    ])
    expect(check({ body: bodyWith(summary, '## What Changed\n\nCloses #12') })).toEqual([
      'write what changed under `## What Changed`'
    ])
    expect(check({ body: bodyWith(summary, '## What Changed\n\nA sentence.\n\nRefs org/repo#12') })).toEqual([])
  })

  it('refuses a collapsible section', () => {
    expect(check({ body: `${complete}\n<details><summary>More</summary>Hidden.</details>\n` })).toEqual([
      'remove the `<details>` block: nothing collapses'
    ])
  })

  it('refuses a local image or recording path only once the body is posted', () => {
    for (const visual of [
      '![The flow](./diagram.svg)',
      '![The flow](./flow.webm)',
      '<img src="./after.png">',
      "<img src='../after.png'>",
      'See ![The flow](./flow.webm) here.'
    ]) {
      const local = bodyWith(`A sentence.\n\n${FIELDS}\n\n${visual}`)
      expect(check({ body: local, posted: false })).toEqual([])
      expect(check({ body: local, posted: true })).toEqual([
        'an image or recording path is still local: upload it with `gh pr edit --attach`'
      ])
    }
  })

  it('lets a local path inside a comment and a plain local link through once posted', () => {
    const body = bodyWith(
      `A sentence on [the TRD](/docs/TRD.md).\n\n${FIELDS}\n\n${DIAGRAM}\n\n<!-- ![The flow](./flow.webm) -->`
    )
    expect(check({ body, posted: true })).toEqual([])
  })

  it('accepts CRLF and lone CR line endings', () => {
    expect(check({ body: complete.replace(/\n/g, '\r\n') })).toEqual([])
    expect(check({ body: complete.replace(/\n/g, '\r') })).toEqual([])
  })

  it('ignores details and local image paths inside code blocks or inline code', () => {
    const code = '```diff\n+<img src="/logo.svg" />\n+<details>\n```\n\nMention `<details>` and `![a](./b.png)`.'
    const body = bodyWith(`A sentence.\n\n${FIELDS}\n\n${DIAGRAM}`, `${WHAT_CHANGED}\n\n${code}`)
    expect(check({ body, posted: true })).toEqual([])
  })

  it('lets a release, a bot and a docs-only change through with no header', () => {
    expect(check({ body: '', title: 'chore(main): release 0.1.0' })).toEqual([])
    expect(check({ body: '', author: 'dependabot[bot]' })).toEqual([])
    expect(check({ body: '', author: 'github-actions[bot]' })).toEqual([])
    expect(
      check({
        body: '',
        files: ['docs/PRD.md', 'README.md', 'frontend/README.md', 'graphify-out/graph.json']
      })
    ).toEqual([])
  })

  it("lets a change to the WhatsApp agent's wording through, and its revert, but nothing beside it", () => {
    const wording = ['agent/prompts/mortar.md', 'agent/characters/mortar/card.yml']
    expect(check({ body: '', files: wording })).toEqual([])
    expect(check({ title: 'Revert "Update mortar.md"', body: '', files: wording })).toEqual([])
    expect(check({ body: '', files: [...wording, 'agent/src/agent/guard.ts'] })).not.toEqual([])
    // A rename lists both names.
    expect(check({ body: '', files: ['agent/prompts/mortar.md', 'agent/prompts/harness.md'] })).not.toEqual([])
  })

  it('holds a change to docs/agents/ or agent files to the header', () => {
    for (const file of [
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      'REVIEW.md',
      'docs/CLAUDE.md',
      'docs/agents/notes.md',
      'DOCS/agents/notes.md',
      '.claude/agents/impeccable-documenter.md',
      '.github/CONTRIBUTING.md',
      'Docs/PRD.md'
    ]) {
      expect(check({ body: '', files: [file] })).not.toEqual([])
    }
  })

  it('holds a change of unknown or only generated files to the header', () => {
    expect(check({ body: '', files: null })).not.toEqual([])
    expect(check({ body: '', files: [] })).not.toEqual([])
    expect(check({ body: '', files: ['graphify-out/graph.json'] })).not.toEqual([])
  })

  describe('Introduced by', () => {
    const NO_CAUSE =
      'fill in the `Introduced by` row: `#<pull request>`, `older than tracking`, `outside cause` or `not a bug`'
    const withCause = (answer: string) =>
      bodyWith(`A sentence.\n\n${FIELDS}\n| **Introduced by** | ${answer} |\n\n${DIAGRAM}`)
    const fix = (body: string, title = 'fix(server): keep lock') => check({ title, body })

    it('is wanted on a fix', () => {
      expect(fix(complete)).toEqual([NO_CAUSE])
      expect(fix(complete, 'fix: keep lock')).toEqual([NO_CAUSE])
      expect(fix(complete, 'fix(db)!: keep lock')).toEqual([NO_CAUSE])
    })

    it('takes the four answers', () => {
      expect(fix(withCause('#180'))).toEqual([])
      expect(fix(withCause('#120, #125'))).toEqual([])
      expect(fix(withCause('older than tracking'))).toEqual([])
      expect(fix(withCause('outside cause'))).toEqual([])
      expect(fix(withCause('not a bug'))).toEqual([])
    })

    it('refuses a mix of answers, extra words, or empty answers', () => {
      expect(fix(withCause('#12, older than tracking'))).toEqual([NO_CAUSE])
      expect(fix(withCause('outside cause: a dependency advisory'))).toEqual([NO_CAUSE])
      expect(fix(withCause(''))).toEqual([NO_CAUSE])
      expect(fix(withCause('<!-- #123, or older than tracking -->'))).toEqual([NO_CAUSE])
    })

    it('is not wanted on anything but a fix, and leaves docs-only fixes exempt', () => {
      for (const title of ['feat(server): a', 'chore(deps): b', 'Revert "fix: c"', 'fixes it']) {
        expect(fix(complete, title)).toEqual([])
      }
      expect(check({ title: 'fix(docs): a link', body: '', files: ['docs/PRD.md'] })).toEqual([])
    })

    it('reads only the Summary fields table, ignoring fences and comments', () => {
      const fenced = bodyWith(
        `A sentence.\n\n${FIELDS}\n\n${DIAGRAM}`,
        `${WHAT_CHANGED}\n\n\`\`\`md\n| **Introduced by** | #180 |\n\`\`\``
      )
      expect(fix(fenced)).toEqual([NO_CAUSE])
      const commented = bodyWith(
        `A sentence.\n\n<!--\n| **Introduced by** | old |\n-->\n\n${FIELDS}\n| **Introduced by** | #180 |\n\n${DIAGRAM}`
      )
      expect(fix(commented)).toEqual([])
    })
  })
})

describe('tierOf', () => {
  it('is High on every listed Mortar path, in any case', () => {
    for (const file of [
      'server/db/index.ts',
      'server/db/__tests__/integration.test.ts',
      'SERVER/DB/schema.sql',
      'server/src/session.ts',
      'server/src/app.ts',
      'packages/core/src/profiles.ts',
      '.github/workflows/ci.yml',
      '.husky/pre-commit',
      'Dockerfile',
      'dockerfile'
    ]) {
      expect(tierOf(file)).toBe('high')
    }
  })

  it('is Low on docs, copy and non-db tests', () => {
    for (const file of [
      'docs/PRD.md',
      'docs/DESIGN.md',
      'README.md',
      'frontend/README.md',
      'frontend/src/home-copy.ts',
      'frontend/src/copy/home.ts',
      'frontend/src/pages/__tests__/ChasePage.test.tsx',
      'frontend/src/lib/__tests__/api.test.ts',
      'packages/core/src/profiles.test.ts',
      'packages/jev/src/service.test.ts',
      'server/src/__tests__/app.test.ts'
    ]) {
      expect(tierOf(file)).toBe('low')
    }
  })

  it('is Medium on unlisted files, agent files, and generated output', () => {
    for (const file of [
      'frontend/src/App.tsx',
      'server/src/index.ts',
      'scripts/house-style.ts',
      'package.json',
      'bun.lock',
      'graphify-out/graph.json',
      '.gitignore',
      '.github/CONTRIBUTING.md',
      '.claude/agents/impeccable-documenter.md',
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      'REVIEW.md',
      'docs/agents/notes.md',
      'Docs/PRD.md'
    ]) {
      expect(tierOf(file)).toBe('medium')
    }
  })
})

describe('riskOf', () => {
  it('is unknown with no files', () => {
    expect(riskOf([])).toBeNull()
  })

  it('takes the highest file across a change', () => {
    expect(riskOf(['docs/PRD.md', 'server/src/app.ts'])).toEqual({
      tier: 'high',
      why: 'this touches session or server entry (server/src/app.ts)'
    })
    expect(riskOf(['frontend/src/pages/__tests__/ChasePage.test.tsx', 'frontend/src/copy/home.ts'])).toEqual({
      tier: 'low',
      why: 'every file is docs, copy or a test'
    })
    expect(riskOf(['server/src/__tests__/app.test.ts', 'server/src/index.ts', 'docs/TRD.md'])).toEqual({
      tier: 'medium',
      why: 'server/src/index.ts is not docs, copy or a test'
    })
  })
})

describe('pathsFromApi', () => {
  it('reads each file and the old name of a renamed one', () => {
    const output = ['["frontend/src/a.ts",null]', '["docs/a.md","server/db/a.ts"]', '', '[".husky/pre-commit"]'].join(
      '\n'
    )
    expect(pathsFromApi(output)).toEqual(['frontend/src/a.ts', 'docs/a.md', 'server/db/a.ts', '.husky/pre-commit'])
  })
})

describe('changedSince', () => {
  it('lists a renamed file by both paths, a deleted file, a mode change and an unusual name', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pr-header-'))
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...args], {
        cwd: dir,
        encoding: 'utf8'
      }).trim()
    const write = (path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
    try {
      git('init', '-q')
      write('server/db/a.ts', 'export const a = 1\n'.repeat(20))
      write('server/db/b.ts', 'export const b = 1\n')
      write('.husky/pre-commit', 'exit 0\n')
      write('docs/c.md', 'C.\n')
      git('add', '.')
      git('commit', '-q', '-m', 'base')
      const base = git('rev-parse', 'HEAD')
      git('mv', 'server/db/a.ts', 'docs/a.md')
      git('rm', '-q', 'server/db/b.ts')
      chmodSync(join(dir, '.husky/pre-commit'), 0o755)
      write('server/db/café.ts', 'export const c = 1\n')
      git('add', '.')
      git('commit', '-q', '-m', 'change')
      expect(changedSince(base, dir).sort()).toEqual(
        ['.husky/pre-commit', 'docs/a.md', 'server/db/a.ts', 'server/db/b.ts', 'server/db/café.ts'].sort()
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

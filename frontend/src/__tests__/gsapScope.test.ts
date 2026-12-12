import { readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const MOTION = 'components/landing/motion/'

function sourceFiles(dir: string): string[] {
  return readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.[cm]?[jt]sx?$/.test(path) ? [path] : []
  })
}

function references(file: string) {
  const source = ts.createSourceFile(file, readFileSync(join(SRC, file), 'utf8'), ts.ScriptTarget.Latest, true)
  const matches: { path: string; dynamic: boolean }[] = []

  function visit(node: ts.Node) {
    if (ts.isStringLiteralLike(node)) {
      const path = node.text.startsWith('.') ? posix.join(posix.dirname(file), node.text) : node.text
      const dynamic = ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword
      matches.push({ path, dynamic })
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return matches
}

describe('GSAP scope', () => {
  // This file names the packages it guards, so it scans every file but itself.
  const sources = sourceFiles('')
    .filter((file) => file !== '__tests__/gsapScope.test.ts')
    .map((file) => ({ file, refs: references(file) }))

  it('restricts GSAP and its subpaths to the motion directory', () => {
    const offenders = sources.filter(
      ({ file, refs }) => !file.startsWith(MOTION) && refs.some(({ path }) => /^gsap(?:\/|$)/.test(path))
    )
    expect(offenders.map(({ file }) => file)).toEqual([])
  })

  it('restricts Lenis to the motion directory', () => {
    const offenders = sources.filter(
      ({ file, refs }) =>
        !file.startsWith(MOTION) && refs.some(({ path }) => path === 'lenis' || path.startsWith('lenis/'))
    )
    expect(offenders.map(({ file }) => file)).toEqual([])
  })

  it('requires a dynamic import of the motion entry from outside its directory', () => {
    const offenders = sources.filter(
      ({ file, refs }) =>
        !file.startsWith(MOTION) &&
        refs.some(
          ({ path, dynamic }) => /(?:^|\/)landing\/motion\/landingMotion(?:\.[cm]?[jt]sx?)?$/.test(path) && !dynamic
        )
    )
    expect(offenders.map(({ file }) => file)).toEqual([])
  })

  it('allows only the landing page to reference landing motion', () => {
    const offenders = sources.filter(
      ({ file, refs }) =>
        file.startsWith('pages/') &&
        file !== 'pages/LandingPage.tsx' &&
        refs.some(({ path }) => /(?:^|\/)landing\/motion(?:\/|$)/.test(path))
    )
    expect(offenders.map(({ file }) => file)).toEqual([])
  })
})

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

  // The lazy modules: motion files other than the gate, which every page may load statically.
  const GATE = `${MOTION}useLandingMotion.ts`
  const lazy = (file: string) => file.startsWith(MOTION) && file !== GATE && !file.includes('__tests__/')
  const importsAny = (refs: { path: string }[], pattern: RegExp) => refs.some(({ path }) => pattern.test(path))

  it('restricts GSAP and its subpaths to the lazy motion modules', () => {
    const offenders = sources.filter(({ file, refs }) => !lazy(file) && importsAny(refs, /^gsap(?:\/|$)/))
    expect(offenders.map(({ file }) => file)).toEqual([])
  })

  it('restricts Lenis to the lazy motion modules', () => {
    const offenders = sources.filter(({ file, refs }) => !lazy(file) && importsAny(refs, /^lenis(?:\/|$)/))
    expect(offenders.map(({ file }) => file)).toEqual([])
  })

  it('reaches the lazy motion modules only through a dynamic import', () => {
    const offenders = sources.filter(
      ({ file, refs }) =>
        !lazy(file) &&
        !file.includes('__tests__/') &&
        refs.some(
          ({ path, dynamic }) =>
            /(?:^|\/)landing\/motion\/(?!useLandingMotion(?:\.[cm]?[jt]sx?)?$)/.test(path) && !dynamic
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
